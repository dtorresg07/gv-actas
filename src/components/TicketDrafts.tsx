"use client";
import { useEffect, useMemo, useState } from "react";
import type { TicketGuardado, TicketResumen } from "@/lib/ticketsStore";
import { TicketTabs } from "./TicketTabs";

const fmt = (iso: string) => new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const corto = (a: string) => a.replace(/^Ticket \| /, "");

/** Respaldo de tickets: lista con asunto, fecha de creación y quién lo creó, y el detalle de cada uno. */
export function TicketDrafts({ user }: { user: { name: string; email: string } }) {
  const [rows, setRows] = useState<TicketResumen[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [mios, setMios] = useState(false);
  const [estado, setEstado] = useState<"" | "Borrador" | "Enviado">("");
  const [sel, setSel] = useState<TicketGuardado | null>(null);
  const [loadingSel, setLoadingSel] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const me = user.email.toLowerCase();

  function load() {
    fetch("/api/tickets", { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "No pudimos cargar los borradores.");
      if (d.store === false) setErr("La base de datos de la app no está conectada: los borradores no se pueden guardar todavía.");
      setRows(d.tickets ?? []);
    }).catch((e) => { setErr((e as Error).message); setRows([]); });
  }
  useEffect(load, []);

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (rows ?? []).filter((r) =>
      (!mios || r.creadoPor.email === me) && (!estado || r.estado === estado) &&
      (!n || `${r.asunto} ${r.empresa} ${r.creadoPor.name} ${r.id}`.toLowerCase().includes(n)));
  }, [rows, q, mios, estado, me]);

  async function open(id: string) {
    setLoadingSel(true);
    try {
      const r = await fetch(`/api/tickets/${id}`, { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setSel(d.ticket);
      if (window.innerWidth < 1000) setTimeout(() => document.querySelector(".td-detail")?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch (e) { setFlash((e as Error).message); } finally { setLoadingSel(false); }
  }

  async function marcar(estadoNuevo: "Borrador" | "Enviado") {
    if (!sel) return;
    const r = await fetch(`/api/tickets/${sel.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ estado: estadoNuevo }) });
    if (r.ok) { await open(sel.id); load(); setFlash(estadoNuevo === "Enviado" ? "Marcado como enviado." : "Volvió a borrador."); setTimeout(() => setFlash(null), 2200); }
  }

  async function copiar() {
    if (!sel) return;
    try {
      await navigator.clipboard.writeText(`Para: ${sel.para}${sel.cc.length ? `\nCC: ${sel.cc.join("; ")}` : ""}\nAsunto: ${sel.asunto}\n\n${sel.cuerpo}`);
      setFlash("Correo copiado."); setTimeout(() => setFlash(null), 2000);
    } catch { setFlash("No se pudo copiar."); }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Soporte</div>
          <h1>Generar tickets</h1>
          <p>Respaldo de los tickets creados por el equipo. Cada uno queda guardado como borrador.</p>
        </div>
      </div>
      <TicketTabs active="borradores" total={rows?.length} />

      {err && <div className="notice warn" style={{ marginBottom: 14 }}>{err}</div>}

      <div className="td-filters">
        <input className="input" type="search" placeholder="Buscar por asunto, empresa o quién lo creó" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar tickets" />
        <select className="input" value={estado} onChange={(e) => setEstado(e.target.value as typeof estado)} aria-label="Estado">
          <option value="">Todos los estados</option><option>Borrador</option><option>Enviado</option>
        </select>
        <label className="check"><input type="checkbox" checked={mios} onChange={(e) => setMios(e.target.checked)} /> Solo los míos</label>
      </div>

      <div className="td-grid">
        <div className="card td-list">
          {rows === null ? <p className="muted">Cargando borradores…</p> : list.length === 0 ? (
            <div className="td-empty"><b>{rows.length ? "No hay tickets con esos filtros." : "Aún no hay tickets guardados."}</b>
              <span className="muted">Cada ticket que generes o guardes en «Nuevo ticket» aparecerá aquí.</span></div>
          ) : (
            <table className="td-table">
              <thead><tr><th>Asunto</th><th>Fecha de creación</th><th>Creado por</th><th>Estado</th></tr></thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id} className={sel?.id === r.id ? "on" : ""} onClick={() => open(r.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && open(r.id)}>
                    <td><b className="td-subject">{corto(r.asunto)}</b><small className="muted">{r.empresa || "Sin empresa"}{r.urgencia ? ` · ${r.urgencia}` : ""}{r.adjuntos ? ` · 📎 ${r.adjuntos}` : ""}</small></td>
                    <td className="td-date">{fmt(r.creadoAt)}</td>
                    <td>{r.creadoPor.name}{r.creadoPor.email === me && <small className="muted"> (tú)</small>}</td>
                    <td><span className={`td-badge ${r.estado === "Enviado" ? "sent" : ""}`}>{r.estado}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <aside className="card td-detail" aria-live="polite">
          {!sel ? <p className="muted">{loadingSel ? "Abriendo…" : "Elige un ticket para ver su contenido."}</p> : (
            <>
              <div className="td-head">
                <span className={`td-badge ${sel.estado === "Enviado" ? "sent" : ""}`}>{sel.estado}</span>
                <small className="muted">{sel.id}</small>
              </div>
              <h3 className="td-title">{corto(sel.asunto)}</h3>
              <dl className="td-meta">
                <dt>Creado</dt><dd>{fmt(sel.creadoAt)} · {sel.creadoPor.name}</dd>
                {sel.actualizadoAt !== sel.creadoAt && <><dt>Última actualización</dt><dd>{fmt(sel.actualizadoAt)} · {sel.actualizadoPor}</dd></>}
                <dt>Para</dt><dd>{sel.para}</dd>
                {sel.cc.length > 0 && <><dt>CC</dt><dd>{sel.cc.join("; ")}</dd></>}
                {sel.adjuntos.length > 0 && <><dt>Adjuntos</dt><dd>{sel.adjuntos.map((a) => a.name).join(", ")} <small className="muted">(los archivos no se guardan; adjúntalos de nuevo al enviar)</small></dd></>}
              </dl>
              <pre className="tk-body td-body">{sel.cuerpo}</pre>
              <div className="td-actions">
                <a className="btn btn-primary btn-sm" href={`/tickets?id=${sel.id}`}>{sel.creadoPor.email === me ? "Abrir y editar" : "Usar como base"}</a>
                <button className="btn btn-secondary btn-sm" onClick={copiar}>Copiar correo</button>
                {sel.creadoPor.email === me && (sel.estado === "Borrador"
                  ? <button className="btn btn-secondary btn-sm" onClick={() => marcar("Enviado")}>Marcar como enviado</button>
                  : <button className="btn btn-ghost btn-sm" onClick={() => marcar("Borrador")}>Volver a borrador</button>)}
              </div>
              {flash && <div className="notice ok" role="status">{flash}</div>}
              <details className="td-hist"><summary className="muted">Historial ({sel.historial.length})</summary>
                <ul>{[...sel.historial].reverse().map((h, i) => <li key={i}><b>{h.accion}</b><small className="muted"> · {fmt(h.at)} · {h.por}</small></li>)}</ul>
              </details>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
