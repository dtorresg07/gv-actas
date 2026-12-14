"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CuentaRef, TicketSoporte } from "@/lib/soporte";

type CuentaB = CuentaRef & { nit: string; emails: string[]; gvIds: string[] };
type Ctx = { yo: { nombre: string; email: string }; css: string[]; desk: boolean; zoho: boolean };
type Cache = { at: string; tickets: TicketSoporte[]; cuentas: number };

const ORG = "685875245";
const PERIODOS = [[30, "Últimos 30 días"], [90, "Últimos 3 meses"], [180, "Últimos 6 meses"], [365, "Último año"]] as const;
const key = (css: string, dias: number) => `gv-soporte-${css}-${dias}`;
const leer = (k: string): Cache | null => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } };
const guardar = (k: string, v: Cache) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio: se queda en memoria */ } };
const fecha = (s: string) => (s ? new Date(s).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : "");
const dias = (s: string) => Math.max(0, Math.floor((Date.now() - Date.parse(s)) / 864e5));
const sinT = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const sinKam = (c: CuentaRef | null) => !!c && !c.kam;

export function SoporteTickets() {
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [css, setCss] = useState("");
  const [periodo, setPeriodo] = useState(90);
  const [data, setData] = useState<Cache | null>(null);
  const [prog, setProg] = useState<{ hecho: number; total: number; fase: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [origen, setOrigen] = useState<"todos" | "css" | "cliente" | "mios">("todos");
  const [estado, setEstado] = useState<"abiertos" | "cerrados" | "todos">("abiertos");
  const [kam, setKam] = useState("");
  const [q, setQ] = useState("");
  const [max, setMax] = useState(150);
  const [soloVenc, setSoloVenc] = useState(false);
  const auto = useRef(false);

  useEffect(() => {
    fetch("/api/soporte/contexto", { cache: "no-store" }).then((r) => r.json()).then((c: Ctx) => {
      setCtx(c);
      const yo = c.css.find((x) => sinT(x) === sinT(c.yo.nombre)) ?? c.css[0] ?? "";
      setCss(yo);
    }).catch(() => setErr("No pudimos cargar la información inicial."));
  }, []);

  useEffect(() => {
    if (!css) return;
    const c = leer(key(css, periodo)); setData(c);
    // Se actualiza sola si no hay datos o tienen más de 2 horas.
    if (ctx?.desk && (!c || Date.now() - Date.parse(c.at) > 2 * 3600e3) && !auto.current) { auto.current = true; actualizar(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [css, periodo, ctx]);

  async function actualizar() {
    if (!css || prog) return;
    setErr(null); setProg({ hecho: 0, total: 0, fase: "Buscando las cuentas en Zoho CRM…" });
    try {
      const r = await fetch(`/api/soporte/cuentas?css=${encodeURIComponent(css)}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "No pudimos leer las cuentas en Zoho CRM.");
      const cuentas: CuentaB[] = d.cuentas ?? [];
      const porGv: Record<string, CuentaRef> = {};
      cuentas.forEach((c) => c.gvIds.forEach((g) => { porGv[g] = { crmId: c.crmId, name: c.name, kam: c.kam, css: c.css, segment: c.segment }; }));
      const lotes: CuentaB[][] = []; for (let i = 0; i < cuentas.length; i += 3) lotes.push(cuentas.slice(i, i + 3));
      const out = new Map<string, TicketSoporte>(); let hecho = 0, i = 0, fallos = 0;
      setProg({ hecho: 0, total: cuentas.length, fase: "Buscando tickets en Zoho Desk" });
      const post = async (body: unknown) => {
        const res = await fetch("/api/soporte/tickets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const j = await res.json().catch(() => ({}));
        if (res.status === 409 && j.code === "desk_not_connected") throw Object.assign(new Error(j.error), { desk: true });
        if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
        return (j.tickets ?? []) as TicketSoporte[];
      };
      // Primero los que creaste tú (CSS), luego los de cada cuenta.
      try { for (const t of await post({ modo: "mios", dias: periodo, porGv })) out.set(t.deskId, t); } catch (e) { if ((e as { desk?: boolean }).desk) throw e; fallos++; }
      await Promise.all(Array.from({ length: 3 }, async () => {
        while (i < lotes.length) {
          const l = lotes[i++];
          try { for (const t of await post({ modo: "cuentas", dias: periodo, cuentas: l })) { const p = out.get(t.deskId); if (!p || (!p.cuenta && t.cuenta)) out.set(t.deskId, p ? { ...p, cuenta: t.cuenta, via: t.via } : t); } }
          catch (e) { if ((e as { desk?: boolean }).desk) throw e; fallos++; }
          hecho += l.length; setProg({ hecho, total: cuentas.length, fase: "Buscando tickets en Zoho Desk" });
        }
      }));
      const v: Cache = { at: new Date().toISOString(), tickets: [...out.values()].sort((a, b) => b.creado.localeCompare(a.creado)), cuentas: cuentas.length };
      setData(v); guardar(key(css, periodo), v);
      if (fallos) setErr(`Algunas búsquedas fallaron (${fallos}). Vuelve a pulsar Actualizar para completar.`);
    } catch (e) {
      setErr((e as { desk?: boolean }).desk ? "desk" : (e as Error).message);
    } finally { setProg(null); }
  }

  const tks = data?.tickets ?? [];
  const yoMail = ctx?.yo.email.split("@")[0].toLowerCase() ?? "";
  const esMio = (t: TicketSoporte) => t.origen === "css" && t.correo.split("@")[0] === yoMail;
  const kams = useMemo(() => [...new Set(tks.map((t) => t.cuenta?.kam).filter((x): x is string => !!x))].sort(), [tks]);
  const filtrados = useMemo(() => {
    const qq = sinT(q.trim());
    return tks.filter((t) => (!soloVenc || t.vencido) && (origen === "todos" || (origen === "mios" ? esMio(t) : t.origen === origen))
      && (estado === "todos" || (estado === "abiertos" ? t.abierto : !t.abierto))
      && (!kam || (kam === "__sin" ? sinKam(t.cuenta) : t.cuenta?.kam === kam))
      && (!qq || sinT([t.id, t.asunto, t.cuenta?.name, t.correo, t.contacto, t.categoria, t.sub, t.nit, t.asignado].join(" ")).includes(qq)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tks, origen, estado, kam, q, yoMail, soloVenc]);
  useEffect(() => setMax(150), [origen, estado, kam, q]);
  useEffect(() => { if (estado !== "abiertos") setSoloVenc(false); }, [estado]);

  const k = {
    abiertos: tks.filter((t) => t.abierto).length, vencidos: tks.filter((t) => t.vencido).length,
    mios: tks.filter(esMio).length, css: tks.filter((t) => t.origen === "css").length, cliente: tks.filter((t) => t.origen === "cliente").length,
    sinKam: tks.filter((t) => t.abierto && sinKam(t.cuenta)).length, sinCuenta: tks.filter((t) => !t.cuenta).length,
  };

  function exportar() {
    const qv = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const filas = [["Ticket", "Asunto", "Estado", "Cuenta", "KAM", "CSS", "Tipo de cliente", "Origen", "Correo", "Creado", "Cerrado", "Asignado", "Categoría", "Asociado por", "Enlace"],
      ...filtrados.map((t) => [t.id, t.asunto, t.estado, t.cuenta?.name, t.cuenta?.kam || "Sin KAM", t.cuenta?.css, t.cuenta?.segment, t.origen === "css" ? `Creado por ${t.creadoPor}` : "Enviado por el cliente", t.correo, fecha(t.creado), fecha(t.cerrado), t.asignado, [t.categoria, t.sub].filter(Boolean).join(" · "), t.via, t.url])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + filas.map((f) => f.map(qv).join(";")).join("\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `tickets-soporte-${css}.csv`; a.click();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Zoho Desk</div>
          <h1>Tickets de soporte</h1>
          <p>Los tickets que creaste como CSS y los que tus clientes enviaron a soporte, asociados a su cuenta en Zoho CRM por el correo del contacto o por el NIT, con su KAM y CSS a cargo.</p>
        </div>
      </div>

      {ctx && !ctx.desk && (
        <div className="notice ud-notice"><span>Zoho Desk todavía no está conectado a la app. Alguien del grupo piloto debe autorizarlo una vez.</span><a className="btn btn-blue btn-sm" href="/api/cartera/activar-desk" target="_blank" rel="noopener">Conectar Zoho Desk</a></div>
      )}
      {err === "desk" && <div className="notice err" style={{ marginBottom: 14 }}>Zoho Desk no está conectado. Pulsa <a href="/api/cartera/activar-desk" target="_blank" rel="noopener">Conectar Zoho Desk</a> y vuelve a intentarlo.</div>}
      {err && err !== "desk" && <div className="notice err" style={{ marginBottom: 14 }}>{err}</div>}

      <section className="card sp-bar">
        <label className="am-f">Cartera de<select value={css} onChange={(e) => { auto.current = false; setCss(e.target.value); }}>{(ctx?.css ?? []).map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="am-f">Periodo<select value={periodo} onChange={(e) => { auto.current = false; setPeriodo(+e.target.value); }}>{PERIODOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <div className="sp-upd">
          <button type="button" className="btn btn-primary" onClick={actualizar} disabled={!!prog || !css || !ctx?.desk}>{prog ? "Actualizando…" : "Actualizar desde Zoho Desk"}</button>
          <span className="muted">{data ? `Actualizado ${new Date(data.at).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · ${data.cuentas} cuentas` : "Sin datos todavía"}</span>
        </div>
        {prog && <div className="sp-prog"><span>{prog.fase}{prog.total ? `… ${prog.hecho} de ${prog.total} cuentas` : ""}</span><div className="ud-bar"><i style={{ width: `${prog.total ? Math.round((prog.hecho / prog.total) * 100) : 4}%` }} /></div></div>}
      </section>

      {data && (
        <>
          <div className="sp-kpis">
            <button type="button" className={estado === "abiertos" && origen === "todos" && !kam && !soloVenc ? "on" : ""} onClick={() => { setSoloVenc(false); setEstado("abiertos"); setOrigen("todos"); setKam(""); }}><b>{k.abiertos}</b><span>Abiertos</span></button>
            <button type="button" className={`warn ${soloVenc ? "on" : ""}`} onClick={() => { setSoloVenc(true); setEstado("abiertos"); setOrigen("todos"); setKam(""); }}><b>{k.vencidos}</b><span>Vencidos</span></button>
            <button type="button" className={origen === "mios" ? "on" : ""} onClick={() => { setOrigen("mios"); setEstado("todos"); setKam(""); }}><b>{k.mios}</b><span>Creados por mí</span></button>
            <button type="button" className={origen === "cliente" ? "on" : ""} onClick={() => { setOrigen("cliente"); setEstado("todos"); setKam(""); }}><b>{k.cliente}</b><span>Enviados por clientes</span></button>
            <button type="button" className={kam === "__sin" ? "on" : ""} onClick={() => { setSoloVenc(false); setKam("__sin"); setEstado("abiertos"); setOrigen("todos"); }}><b>{k.sinKam}</b><span>Abiertos sin KAM (SMB)</span></button>
          </div>

          <section className="card ud-card">
            <div className="dir-tools">
              <input className="dir-search" type="search" placeholder="Buscar por ticket, asunto, empresa, correo o NIT" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar ticket" />
              <div className="ud-filtros" style={{ margin: 0 }} role="tablist" aria-label="Origen">
                {([["todos", "Todos"], ["mios", "Creados por mí"], ["css", "Creados por CSS"], ["cliente", "Enviados por clientes"]] as const).map(([v, l]) => <button key={v} type="button" className={origen === v ? "on" : ""} onClick={() => setOrigen(v)}>{l}</button>)}
              </div>
              <div className="ud-filtros" style={{ margin: 0 }} role="tablist" aria-label="Estado">
                {([["abiertos", "Abiertos"], ["cerrados", "Cerrados"], ["todos", "Todos"]] as const).map(([v, l]) => <button key={v} type="button" className={estado === v ? "on" : ""} onClick={() => setEstado(v)}>{l}</button>)}
              </div>
              <select className="sp-sel" value={kam} onChange={(e) => setKam(e.target.value)} aria-label="KAM a cargo"><option value="">Todos los KAM</option><option value="__sin">Sin KAM (SMB)</option>{kams.map((x) => <option key={x}>{x}</option>)}</select>
              <button type="button" className="btn btn-secondary btn-sm" onClick={exportar} disabled={!filtrados.length}>Descargar</button>
            </div>
            <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>{filtrados.length} ticket{filtrados.length === 1 ? "" : "s"}{k.sinCuenta ? ` · ${k.sinCuenta} sin cuenta asociada (sin correo de contacto ni NIT que coincida)` : ""}</div>
            {filtrados.length ? (
              <div className="ud-table-wrap"><table className="ud-table sp-table">
                <thead><tr><th>Ticket</th><th>Cuenta · KAM · CSS</th><th>Origen</th><th>Estado</th><th>Fechas</th></tr></thead>
                <tbody>{filtrados.slice(0, max).map((t) => (
                  <tr key={t.deskId}>
                    <td><a className="ud-acc" href={t.url} target="_blank" rel="noreferrer">#{t.id}</a><div className="sp-asunto">{t.asunto || "(sin asunto)"}</div><div className="ud-sub">{[t.categoria, t.sub, t.departamento].filter(Boolean).join(" · ")}</div></td>
                    <td>{t.cuenta ? <><a className="ud-acc" href={`https://crm.zoho.com/crm/org${ORG}/tab/Accounts/${t.cuenta.crmId}`} target="_blank" rel="noreferrer">{t.cuenta.name}</a>
                      <div className="ud-sub">{t.cuenta.kam ? `KAM ${t.cuenta.kam}` : <span className="dir-badge igual">Sin KAM{/smb/i.test(t.cuenta.segment) ? " · SMB" : ""}</span>}{t.cuenta.css ? ` · CSS ${t.cuenta.css}` : ""}</div>
                      <div className="ud-sub">por {t.via}{t.nit ? ` · NIT ${t.nit}` : ""}</div></>
                      : <span className="ud-miss">Sin cuenta asociada</span>}</td>
                    <td>{t.origen === "css" ? <span className="dir-badge act">Creado por {t.creadoPor || "CSS"}</span> : <span className="dir-badge nuevo">Enviado por el cliente</span>}<div className="ud-sub">{t.contacto && t.origen === "cliente" ? `${t.contacto} · ` : ""}{t.correo}</div><div className="ud-sub">{t.canal}</div></td>
                    <td><span className={`dir-badge ${t.abierto ? (t.vencido ? "nov" : "act") : "igual"}`}>{t.vencido ? "Vencido · " : ""}{t.estado}</span>{t.asignado && <div className="ud-sub">Asignado a {t.asignado}</div>}{t.prioridad && <div className="ud-sub">{t.prioridad}</div>}</td>
                    <td><div>{fecha(t.creado)}</div><div className="ud-sub">{t.abierto ? `${dias(t.creado)} días abierto` : `Cerrado ${fecha(t.cerrado)}`}</div></td>
                  </tr>
                ))}</tbody>
              </table>
              {filtrados.length > max && <div style={{ textAlign: "center", padding: 12 }}><button type="button" className="btn btn-secondary btn-sm" onClick={() => setMax(max + 200)}>Ver más ({filtrados.length - max} restantes)</button></div>}
              </div>
            ) : <div className="ud-empty">No hay tickets con estos filtros.</div>}
          </section>
        </>
      )}
      {!data && !prog && ctx?.desk && <div className="card ud-card"><div className="ud-empty">Pulsa <b>Actualizar desde Zoho Desk</b> para traer los tickets de esta cartera.</div></div>}
    </>
  );
}
