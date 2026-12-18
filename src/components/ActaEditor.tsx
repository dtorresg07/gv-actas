"use client";
import { TIPOS_ACTA, tipoTareaCrm, tipoContactoCrm, urlTareaCss } from "@/lib/crmTipos";
import { AccountPicker, type Account } from "./AccountPicker";
import { MessagesPanel } from "./MessagesPanel";
import { TranscripcionPanel } from "./TranscripcionPanel";
import { avisosChanged } from "./useAvisos";
import { readLocal, writeLocal } from "./localActas";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ESTADOS, type Acta, type Acuerdo, type Asistente, type Estado, type MeetingSummary } from "@/lib/types";
import type { Seguimiento } from "@/lib/seguimiento";
import { esTituloPorDefecto, tituloActa } from "@/lib/acta/titulo";
import { Alert, Download, Send, X } from "./Icons";

type CrmResult = { externalId: string; status: string; id?: string; detalle?: string };

const TIPOS: string[] = [...TIPOS_ACTA];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const longDate = (dmy: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy);
  return m ? `${Number(m[1])} de ${MESES[Number(m[2]) - 1]} de ${m[3]}` : dmy;
};
const STEPS = ["Leyendo la transcripción de Samu.ai", "Identificando temas y acuerdos", "Verificando cada dato contra la reunión"];

/** Quita filas vacías antes de exportar o enviar al CRM. */
const clean = (a: Acta): Acta => ({
  ...a,
  asistentesCliente: a.asistentesCliente.filter((p) => p.nombre.trim()),
  asistentesGV: a.asistentesGV.filter((p) => p.nombre.trim()),
  temas: a.temas.filter((t) => t.texto.trim()),
  decisiones: (a.decisiones ?? []).filter((t) => t.texto.trim()),
  acuerdos: a.acuerdos.filter((t) => t.compromiso.trim()),
});

type Guardada = { local?: true; generadaPor: string; generadaAt: string; actualizadaPor: string; actualizadaAt: string; gestion?: { id: string; empresa: { id: string; name: string }; por: string; at: string } };
const fmtWhen = (iso: string) => new Date(iso).toLocaleString("es", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export function ActaEditor({ meetingId, user, nueva = false }: { meetingId: string; user: { name: string; email: string }; nueva?: boolean }) {
  const [acta, setActa] = useState<Acta | null>(null);
  const [meeting, setMeeting] = useState<MeetingSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  // 0 = abrir la guardada si existe; >0 = generar de nuevo (botón o ?nueva=1).
  const [nonce, setNonce] = useState(nueva ? 1 : 0);
  const [guardada, setGuardada] = useState<Guardada | null>(null);
  const [vista, setVista] = useState<"guardada" | "nueva" | null>(null);
  const [checking, setChecking] = useState(!nueva);

  useEffect(() => {
    let alive = true;
    setActa(null); setError(null); setStep(0);
    let timer: ReturnType<typeof setInterval> | undefined;
    const generate = () => {
      setChecking(false);
      timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 3000);
      return fetch("/api/actas/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ meetingId }) })
        .then(async (r) => {
          if (r.status === 401) { window.location.href = "/login"; return; }
          const data = await r.json();
          if (r.status === 409 && data.code === "samu_not_connected") { window.location.href = "/"; return; }
          if (!r.ok) throw new Error(data.error ?? "No pudimos generar el acta.");
          if (alive) {
            const local = writeLocal(data.acta, data.meeting, user, true);
            setActa(data.acta); setMeeting(data.meeting); setGuardada(data.guardada ?? local); setVista("nueva");
            if (window.location.search.includes("nueva=1")) window.history.replaceState(null, "", `/acta/${meetingId}`); // recargar no la genera otra vez
          }
        });
    };
    const run = nonce > 0 ? generate() : fetch(`/api/actas/${meetingId}`, { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) { window.location.href = "/login"; return; }
        const d = await r.json().catch(() => ({}));
        // Primero la guardada en la app (compartida); si no hay base de datos, la de este navegador.
        const g = r.ok && d.guardada ? d.guardada : readLocal(meetingId);
        if (g && alive) {
          setActa(g.acta); setMeeting(g.meeting); setGuardada(g); setVista("guardada"); setChecking(false);
          return;
        }
        return generate();
      });
    run.catch((e) => alive && setError(e.message)).finally(() => clearInterval(timer));
    return () => { alive = false; clearInterval(timer); };
  }, [meetingId, nonce]);

  if (error) {
    return (
      <div className="card center">
        <h3>No pudimos generar el acta</h3>
        <p className="muted">{error}</p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button className="btn btn-primary" onClick={() => setNonce((n) => n + 1)}>Reintentar</button>
          <Link className="btn btn-secondary" href="/">Volver a mis reuniones</Link>
        </div>
      </div>
    );
  }

  if (!acta || !meeting) {
    return (
      <div className="card center" aria-live="polite">
        <div className="spinner" />
        <h3>{checking ? "Buscando si esta reunión ya tiene acta" : "Generando tu acta"}</h3>
        <ul className="steps">
          {STEPS.map((s, i) => <li key={s} className={i < step ? "done" : i === step ? "on" : ""}>{i < step ? "✓" : i === step ? "•" : "○"} {s}</li>)}
        </ul>
      </div>
    );
  }

  return <Editor key={`${meetingId}:${nonce}`} initial={acta} meeting={meeting} user={user} guardada={guardada} vista={vista} onRegenerate={() => setNonce((n) => n + 1)} />;
}

function Editor({ initial, meeting, user, guardada, vista, onRegenerate }: { initial: Acta; meeting: MeetingSummary; user: { name: string; email: string }; guardada: Guardada | null; vista: "guardada" | "nueva" | null; onRegenerate: () => void }) {
  const [a, setA] = useState<Acta>(initial);
  const [saved, setSaved] = useState<{ at: string | null; state: "ok" | "saving" | "off" | "err" }>({ at: guardada?.actualizadaAt ?? null, state: guardada ? "ok" : "off" });
  const firstEdit = useRef(true);

  // Autoguardado: la versión que se ve aquí es la que se abre la próxima vez (si la base de datos está conectada).
  useEffect(() => {
    if (firstEdit.current) { firstEdit.current = false; return; }
    if (!guardada) return;
    setSaved((x) => ({ ...x, state: "saving" }));
    const t = setTimeout(() => {
      if (guardada.local) { const g = writeLocal(clean(a), meeting, user); setSaved(g ? { at: g.actualizadaAt, state: "ok" } : { at: null, state: "err" }); return; }
      writeLocal(clean(a), meeting, user);
      fetch(`/api/actas/${a.meetingId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acta: clean(a) }) })
        .then(async (r) => { const d = await r.json().catch(() => ({})); setSaved(r.ok ? { at: d.actualizadaAt, state: "ok" } : { at: null, state: r.status === 503 ? "off" : "err" }); })
        .catch(() => setSaved((x) => ({ ...x, state: "err" })));
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, guardada]);
  const [showEv, setShowEv] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [tab, setTab] = useState<"acta" | "correo" | "whatsapp" | "teams" | "transcripcion">("acta");
  const [seg, setSeg] = useState<Seguimiento | null>(null);
  const [segState, setSegState] = useState<{ loading: boolean; busy: boolean; err: string | null; off: boolean; flash: string | null }>({ loading: true, busy: false, err: null, off: false, flash: null });
  const [histOpen, setHistOpen] = useState<string | null>(null);

  // Si la reunión ya tiene seguimiento, sus compromisos guardados (con estados) reemplazan al borrador.
  useEffect(() => {
    let alive = true;
    fetch(`/api/seguimiento/${initial.meetingId}`, { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!alive) return;
      if (r.status === 503) return setSegState((x) => ({ ...x, loading: false, off: true }));
      if (d.seguimiento) {
        const sg: Seguimiento = d.seguimiento;
        setSeg(sg);
        setA((x) => ({ ...x, acuerdos: sg.compromisos.map((c) => ({ id: c.id, compromiso: c.compromiso, responsable: c.responsable, responsableEmail: c.responsableEmail, fecha: c.fecha, estado: c.estado, evidencia: x.acuerdos.find((t) => t.id === c.id)?.evidencia ?? "Guardado en el seguimiento", verificada: true, advertencias: [] })) }));
      }
      setSegState((x) => ({ ...x, loading: false }));
    }).catch(() => alive && setSegState((x) => ({ ...x, loading: false })));
    return () => { alive = false; };
  }, [initial.meetingId]);

  const flash = (msg: string) => { setSegState((x) => ({ ...x, flash: msg })); setTimeout(() => setSegState((x) => ({ ...x, flash: null })), 2600); };

  async function saveSeg() {
    setSegState((x) => ({ ...x, busy: true, err: null }));
    try {
      const r = await fetch(`/api/seguimiento/${a.meetingId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acta: clean(a) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "No pudimos guardar el seguimiento.");
      setSeg(d.seguimiento);
      setA((x) => ({ ...x, acuerdos: x.acuerdos.map((t) => ({ ...t, estado: d.seguimiento.compromisos.find((c: { id: string }) => c.id === t.id)?.estado ?? t.estado })) }));
      flash(seg ? "Cambios guardados." : "Seguimiento activado. Cada responsable lo verá al entrar.");
    } catch (e) {
      setSegState((x) => ({ ...x, err: (e as Error).message }));
    } finally {
      setSegState((x) => ({ ...x, busy: false }));
    }
  }

  async function changeEstado(i: number, estado: Estado) {
    const t = a.acuerdos[i];
    setAcuerdo(i, { estado });
    if (!seg || !seg.compromisos.some((c) => c.id === t.id)) return; // se guardará al activar el seguimiento
    try {
      const r = await fetch(`/api/seguimiento/${a.meetingId}/${t.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ estado }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "No pudimos cambiar el estado.");
      setSeg(d.seguimiento); avisosChanged();
      flash(`“${t.compromiso.slice(0, 40)}${t.compromiso.length > 40 ? "…" : ""}” quedó en ${estado}. Avisamos al equipo.`);
    } catch (e) {
      setAcuerdo(i, { estado: t.estado });
      setSegState((x) => ({ ...x, err: (e as Error).message }));
    }
  }

  const segDirty = !!seg && JSON.stringify(a.acuerdos.filter((t) => t.compromiso.trim()).map((t) => [t.id, t.compromiso.trim(), t.responsable, t.fecha]))
    !== JSON.stringify(seg.compromisos.map((c) => [c.id, c.compromiso, c.responsable, c.fecha]));

  const set = <K extends keyof Acta>(k: K, v: Acta[K]) => setA((x) => ({ ...x, [k]: v }));
  /* Cargos del equipo GeoVictoria: se completan solos con el último cargo que alguien escribió para esa persona. */
  const claveN = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 2).join(" ");
  const [cargos, setCargos] = useState<Record<string, { cargo: string }>>({});
  useEffect(() => { fetch("/api/equipo/cargos", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => d?.cargos && setCargos(d.cargos)).catch(() => {}); }, []);
  useEffect(() => {
    if (!Object.keys(cargos).length) return;
    setA((x) => {
      let cambio = false;
      const gv = x.asistentesGV.map((p) => {
        const mail = emailFor(p.nombre);
        const c = (mail ? cargos[`email:${mail.toLowerCase()}`]?.cargo : undefined) ?? cargos[claveN(p.nombre)]?.cargo;
        if (c && c !== p.rol) { cambio = true; return { ...p, rol: c }; }
        return p;
      });
      return cambio ? { ...x, asistentesGV: gv } : x;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargos]);
  const recordarCargo = (nombre: string, cargo: string) => {
    if (nombre.trim().length < 3 || cargo.trim().length < 2 || cargos[claveN(nombre)]?.cargo === cargo.trim()) return;
    setCargos((c) => ({ ...c, [claveN(nombre)]: { cargo: cargo.trim() } }));
    fetch("/api/equipo/cargos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nombre, cargo }) }).catch(() => {});
  };
  const setPerson = (key: "asistentesCliente" | "asistentesGV", i: number, patch: Partial<Asistente>) =>
    setA((x) => ({ ...x, [key]: x[key].map((p, j) => (j === i ? { ...p, ...patch } : p)) }));
  const setAcuerdo = (i: number, patch: Partial<Acuerdo>) =>
    setA((x) => ({ ...x, acuerdos: x.acuerdos.map((t, j) => (j === i ? { ...t, ...patch } : t)) }));

  const emailFor = (name: string) => {
    const p = meeting.people.find((x) => x.name === name || x.name.toLowerCase().startsWith(name.toLowerCase() + " "));
    if (p?.email) return p.email;
    return user.name.toLowerCase().startsWith(name.toLowerCase()) ? user.email : undefined;
  };
  const respOptions = (cur: string) =>
    [...new Set([...a.asistentesCliente, ...a.asistentesGV].map((p) => p.nombre).filter(Boolean)
      .concat([a.cliente, `${a.cliente} + GeoVictoria`, "GeoVictoria", "Por definir", cur]))].filter(Boolean);

  const unT = [...a.temas, ...(a.decisiones ?? [])].filter((t) => !t.verificada).length;
  const unA = a.acuerdos.filter((t) => !t.verificada).length;

  const bulletList = (key: "temas" | "decisiones", placeholder: string, addLabel: string, warnText: string) => {
    const list = a[key] ?? [];
    const update = (i: number, patch: Partial<Acta["temas"][number]>) => set(key, list.map((x, j) => (j === i ? { ...x, ...patch } : x)));
    return (
      <>
        <ul className="a-list">
          {list.map((t, i) => (
            <li key={i} className={t.verificada ? "" : "unverified"}>
              <div className="inline nowrap" style={{ alignItems: "flex-start" }}>
                <textarea className="f" rows={Math.min(4, Math.max(1, Math.ceil(t.texto.length / 90)))} value={t.texto} placeholder={placeholder} onChange={(e) => update(i, { texto: e.target.value })} aria-label={`${key === "temas" ? "Tema" : "Acuerdo"} ${i + 1}`} />
                <button className="x" title="Quitar" onClick={() => set(key, list.filter((_, j) => j !== i))}><X /></button>
              </div>
              {!t.verificada && (
                <div className="warnline"><Alert /><span>{warnText} <button className="link-btn small" onClick={() => update(i, { verificada: true })}>Lo revisé, es correcto</button></span></div>
              )}
              {showEv && t.evidencia && <div className="ev">“{t.evidencia}”</div>}
            </li>
          ))}
        </ul>
        <button className="link-btn small" onClick={() => set(key, [...list, { texto: "", evidencia: `Agregado a mano por ${user.name}`, verificada: true }])}>{addLabel}</button>
      </>
    );
  };

  const people = (key: "asistentesCliente" | "asistentesGV") => (
    <>
      {a[key].map((p, i) => (
        <div key={i} className="inline nowrap">
          <input className="f" style={{ flex: "1 1 45%" }} value={p.nombre} onChange={(e) => setPerson(key, i, { nombre: e.target.value })} aria-label="Nombre" />
          <span>–</span>
          <input className="f" style={{ flex: "1 1 55%" }} value={p.rol} placeholder={key === "asistentesGV" ? "Cargo" : "Rol"} onChange={(e) => setPerson(key, i, { rol: e.target.value })} onBlur={key === "asistentesGV" ? () => recordarCargo(p.nombre, p.rol) : undefined} aria-label={key === "asistentesGV" ? "Cargo" : "Rol"} title={key === "asistentesGV" ? "El cargo se recuerda para las próximas actas de esta persona" : undefined} />
          <button className="x" title="Quitar" onClick={() => set(key, a[key].filter((_, j) => j !== i))}><X /></button>
        </div>
      ))}
      <button className="link-btn small" onClick={() => set(key, [...a[key], { nombre: "", rol: "" }])}>+ Agregar</button>
    </>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <Link href="/" className="muted">← Mis reuniones</Link>
          <h1>{meeting.title}</h1>
          <p>Revisa y ajusta el borrador antes de enviarlo al cliente. Todo se edita con un clic.</p>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          {meeting.link && <a className="btn btn-secondary btn-sm" href={meeting.link} target="_blank" rel="noopener noreferrer">Ver en Samu.ai</a>}
          <label className="check"><input type="checkbox" checked={showEv} onChange={(e) => setShowEv(e.target.checked)} /> Mostrar citas de respaldo</label>
        </div>
      </div>

      {guardada && (
        <div className={`saved-bar ${vista === "guardada" ? "is-saved" : ""}`}>
          <span className="gestion-dot" aria-hidden="true" />
          <span>
            {vista === "guardada"
              ? meeting.platformShort === "Presencial" ? <><b>Acta manual de reunión presencial</b> creada el {fmtWhen(guardada.generadaAt)} ({guardada.generadaPor}). Los cambios se guardan solos.</> : <><b>Estás viendo el acta que ya se generó</b> el {fmtWhen(guardada.generadaAt)} ({guardada.generadaPor}). No se volvió a generar.{guardada.local ? " Guardada en este navegador." : ""}</>
              : <><b>Acta generada y guardada.</b> La próxima vez se abrirá esta versión.</>}
            {guardada.gestion && <> Ya está registrada en CSS Tareas para {guardada.gestion.empresa.name}. <a href={urlTareaCss(guardada.gestion.id)} target="_blank" rel="noopener noreferrer">Ver la tarea ↗</a></>}
            <small className="muted"> {saved.state === "saving" ? "Guardando cambios…" : saved.state === "ok" && saved.at ? `Cambios guardados · ${fmtWhen(saved.at)}` : saved.state === "err" ? "No se pudieron guardar los últimos cambios." : ""}</small>
          </span>
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Vistas del acta">
        {([["acta", "Acta"], ["correo", "Correo Outlook"], ["whatsapp", "WhatsApp"], ["teams", "Teams"], ["transcripcion", "Transcripción real"]] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      <div className="editor">
        <div className="paper-scroll">
          {tab !== "acta" && tab !== "transcripcion" && <MessagesPanel acta={clean(a)} meeting={meeting} user={user} kind={tab} />}
          {tab === "transcripcion" && <TranscripcionPanel meetingId={meeting.id} link={a.link || meeting.link} presencial={meeting.platformShort === "Presencial"} />}
          <section className="acta" aria-label="Acta" hidden={tab !== "acta"}>
            <div className="a-head">
              <img className="a-logo" src="/brand/logo-full-color.svg" alt="GeoVictoria" />
              <div className="a-meta">
                <select className="f a-tipo" value={a.tipo} onChange={(e) => set("tipo", e.target.value)} aria-label="Tipo de acta">
                  {[...new Set([...TIPOS, a.tipo])].map((t) => <option key={t}>{t}</option>)}
                </select>
                <small className="a-tipo-crm no-print" title="Cómo queda registrada la reunión en Zoho CRM">En Zoho CRM: Tipo de tarea «{tipoTareaCrm(a.tipo)}» · {tipoContactoCrm(meeting.platformShort === "Presencial" || !!a.lugar)}</small>
                <input className="f a-title" value={a.titulo} onChange={(e) => set("titulo", e.target.value)} aria-label="Título" />
                {a.lugar !== undefined && (
                  <div className="a-sub"><input className="f" style={{ width: 300, textAlign: "right" }} value={a.lugar} placeholder="Lugar o dirección" onChange={(e) => set("lugar", e.target.value)} aria-label="Lugar o dirección" /></div>
                )}
                <div className="a-sub">
                  <input className="f" style={{ width: 110, textAlign: "right" }} value={a.pais} placeholder="País" onChange={(e) => set("pais", e.target.value)} aria-label="País" /> ·
                  <input className="f" style={{ width: 96 }} value={a.fecha} onChange={(e) => set("fecha", e.target.value)} aria-label="Fecha (DD/MM/AAAA)" />
                  <span>{longDate(a.fecha)}</span>
                </div>
              </div>
            </div>
            <div className="a-line y" /><div className="a-line c" />

            <div className="a-obj-l">Objetivo de la sesión</div>
            <textarea className="f" rows={2} value={a.objetivo} onChange={(e) => set("objetivo", e.target.value)} aria-label="Objetivo" />
            <div className="a-rule" />

            <div className="a-cols">
              <div>
                <div className="a-lbl">Asistentes <input className="f a-lbl-in" value={a.cliente} onChange={(e) => set("cliente", e.target.value)} aria-label="Nombre del cliente" /></div>
                {people("asistentesCliente")}
              </div>
              <div><div className="a-lbl">Asistentes GeoVictoria</div>{people("asistentesGV")}</div>
            </div>
            <div className="a-rule" />

            <div className="a-lbl">Temas tratados</div>
            {bulletList("temas", "Tema: resumen de lo conversado", "+ Agregar tema", "No encontramos este tema en la transcripción.")}
            <textarea className="f" rows={1} value={a.cierre} placeholder="Nota de cierre (opcional)" onChange={(e) => set("cierre", e.target.value)} aria-label="Nota de cierre" />
            <div className="a-rule" />

            <div className="a-lbl">Acuerdos</div>
            {(a.decisiones ?? []).length === 0 && <p className="ev" style={{ margin: "0 0 4px" }}>No se registraron acuerdos. Agrega lo que se decidió en la reunión.</p>}
            {bulletList("decisiones", "Lo que se decidió o quedó resuelto", "+ Agregar acuerdo", "No encontramos este acuerdo en la transcripción.")}
            <div className="a-rule" />

            <div className="a-lbl">Compromisos y próximos pasos</div>
            <table className="a-table">
              <thead><tr><th style={{ width: "44%" }}>Compromiso</th><th style={{ width: "22%" }}>Responsable</th><th style={{ width: "16%" }}>Fecha</th><th>Estado</th></tr></thead>
              <tbody>
                {a.acuerdos.map((t, i) => (
                  <tr key={t.id} className={t.verificada ? "" : "unverified"}>
                    <td>
                      <textarea className="f" rows={1} value={t.compromiso} onChange={(e) => setAcuerdo(i, { compromiso: e.target.value })} aria-label="Compromiso" />
                      {!t.verificada && (
                        <>
                          {t.advertencias.map((w, k) => <div key={k} className="warnline"><Alert /><span>{w}</span></div>)}
                          <button className="link-btn small" onClick={() => setAcuerdo(i, { verificada: true, advertencias: [] })}>Lo revisé, es correcto</button>
                        </>
                      )}
                      {showEv && t.evidencia && <div className="ev">“{t.evidencia}”</div>}
                      {(() => {
                        const h = seg?.compromisos.find((c) => c.id === t.id)?.historial ?? [];
                        if (!h.length) return null;
                        return (
                          <div className="hist">
                            <button className="link-btn small" onClick={() => setHistOpen(histOpen === t.id ? null : t.id)}>{histOpen === t.id ? "Ocultar historial" : `Historial (${h.length})`}</button>
                            {histOpen === t.id && (
                              <ol>
                                {[...h].reverse().map((c, k) => (
                                  <li key={k}><span className={`estado-dot e-${c.estado.replace(/\s/g, "")}`} /> <b>{c.estado}</b> · {c.por} · {new Date(c.at).toLocaleString("es-CO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}{c.nota ? ` · ${c.nota}` : ""}</li>
                                ))}
                              </ol>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      <select className="f" value={t.responsable} onChange={(e) => setAcuerdo(i, { responsable: e.target.value, responsableEmail: emailFor(e.target.value) })} aria-label="Responsable">
                        {respOptions(t.responsable).map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </td>
                    <td>
                      <div className="inline nowrap">
                        <input className="f" value={t.fecha} placeholder="DD/MM/AAAA" onChange={(e) => setAcuerdo(i, { fecha: e.target.value })} aria-label="Fecha" />
                      </div>
                    </td>
                    <td>
                      <div className="inline nowrap">
                        <select className={`f estado e-${(t.estado ?? "Pendiente").replace(/\s/g, "")}`} value={t.estado ?? "Pendiente"} onChange={(e) => changeEstado(i, e.target.value as Estado)} aria-label="Estado del compromiso">
                          {ESTADOS.map((x) => <option key={x}>{x}</option>)}
                        </select>
                        <button className="x" title="Quitar compromiso" onClick={() => set("acuerdos", a.acuerdos.filter((_, j) => j !== i))}><X /></button>
                      </div>
                    </td>
                  </tr>
                ))}
                {a.acuerdos.length === 0 && <tr><td colSpan={4} className="ev">No se registraron compromisos.</td></tr>}
              </tbody>
            </table>
            <button
              className="link-btn small"
              onClick={() => {
                const n = Math.max(0, ...a.acuerdos.map((t) => Number(t.id.slice(1)) || 0)) + 1;
                set("acuerdos", [...a.acuerdos, { id: `A${n}`, compromiso: "", responsable: "Por definir", fecha: "Por definir", evidencia: `Agregado a mano por ${user.name}`, verificada: true, advertencias: [] }]);
              }}
            >+ Agregar compromiso</button>
            <div className="a-foot">GeoVictoria · {a.tipo} · {longDate(a.fecha)}</div>
          </section>
        </div>

        <aside className="side">
          {a.advertencias.length > 0 || unT + unA > 0 ? (
            <div className="notice warn">
              <b>Revisa antes de enviar</b>
              <ul>
                {unT > 0 && <li>{unT} tema(s) o acuerdo(s) sin respaldo.</li>}
                {unA > 0 && <li>{unA} acuerdo(s) con observaciones.</li>}
                {a.advertencias.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            </div>
          ) : <div className="notice ok">{meeting.platformShort === "Presencial" ? "Acta registrada manualmente: revisa que todo esté completo antes de enviarla." : "Todo el contenido tiene respaldo en la transcripción."}</div>}
          <div className="card seg-card">
            <h4>Seguimiento de compromisos</h4>
            {segState.loading ? <p className="muted" style={{ margin: 0 }}>Revisando…</p>
              : segState.off ? <div className="notice">El seguimiento aún no está activado en la app (falta conectar la base de datos).</div>
              : seg ? (
                <>
                  <p className="muted" style={{ margin: 0 }}>Activo · {seg.compromisos.filter((c) => c.estado === "Realizado").length} de {seg.compromisos.length} realizados. Cada cambio de estado se guarda solo y avisa al equipo GeoVictoria de la reunión.</p>
                  {segDirty && <button className="btn btn-blue btn-sm" disabled={segState.busy} onClick={saveSeg}>{segState.busy ? "Guardando…" : "Guardar cambios de compromisos"}</button>}
                </>
              ) : (
                <>
                  <p className="muted" style={{ margin: 0 }}>Guarda los compromisos para que cada responsable de GeoVictoria los vea al entrar y el equipo reciba un aviso con cada cambio de estado.</p>
                  <button className="btn btn-blue" disabled={segState.busy || !a.acuerdos.some((t) => t.compromiso.trim())} onClick={saveSeg}>{segState.busy ? "Activando…" : "Activar seguimiento"}</button>
                </>
              )}
            {segState.flash && <div className="notice ok">{segState.flash}</div>}
            {segState.err && <div className="notice err">{segState.err}</div>}
          </div>
          <div className="card mesa-card">
            <h4>¿El cliente necesita apoyo?</h4>
            <p className="muted" style={{ margin: 0 }}>Abre una solicitud en la Mesa de solicitudes con este cliente ya cargado.</p>
            <a className="btn btn-secondary" href={`/mesa?empresa=${encodeURIComponent(a.cliente)}&asunto=${encodeURIComponent(`Seguimiento: ${a.titulo}`)}`} target="_blank" rel="noopener">Pedir apoyo a la mesa</a>
          </div>
          <ExportCard acta={a} />
          <CrmCard meetingPlatform={meeting.platformShort} acta={a} prev={guardada?.gestion ?? null} onAccount={(acc) => setA((x) => (esTituloPorDefecto(x.titulo) && x.titulo !== tituloActa(acc.name) ? { ...x, titulo: tituloActa(acc.name) } : x))} />
          {meeting.platformShort === "Presencial" ? <div className="notice">Acta manual de una reunión presencial: edítala aquí directamente.</div> : confirmRegen ? (
            <div className="notice warn">
              <b>¿Generar de nuevo?</b> Se reemplaza el acta guardada y perderás los cambios que hiciste.{guardada?.gestion ? " Lo ya registrado en CSS Tareas no se duplica." : ""}
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button className="btn btn-primary btn-sm" onClick={() => { setConfirmRegen(false); onRegenerate(); }}>Sí, generar</button>
                <button className="btn btn-secondary btn-sm" onClick={() => setConfirmRegen(false)}>Cancelar</button>
              </div>
            </div>
          ) : <button className="btn btn-secondary" onClick={() => setConfirmRegen(true)}>Generar de nuevo</button>}
        </aside>
      </div>
    </>
  );
}

function ExportCard({ acta }: { acta: Acta }) {
  const [busy, setBusy] = useState<"docx" | "pdf" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function download(format: "docx" | "pdf") {
    setBusy(format); setErr(null);
    try {
      const res = await fetch("/api/actas/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ format, acta: clean(acta) }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "No pudimos exportar el acta.");
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `acta.${format}`;
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="card">
      <h4>Descargar acta</h4>
      <p className="muted" style={{ margin: 0 }}>Formato GeoVictoria en Nunito, listo para revisión antes de enviarlo al cliente.</p>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn btn-primary" style={{ flex: 1 }} disabled={!!busy} onClick={() => download("docx")}><Download /> {busy === "docx" ? "Generando…" : "Word"}</button>
        <button className="btn btn-secondary" style={{ flex: 1 }} disabled={!!busy} onClick={() => download("pdf")}><Download /> {busy === "pdf" ? "Generando…" : "PDF"}</button>
      </div>
      {err && <div className="notice err">{err}</div>}
    </div>
  );
}

function CrmCard({ acta, prev, onAccount, meetingPlatform }: { acta: Acta; prev: Guardada["gestion"] | null; onAccount: (a: Account) => void; meetingPlatform?: string }) {
  const valid = useMemo(() => acta.acuerdos.filter((t) => t.compromiso.trim()), [acta.acuerdos]);
  const [selected, setSelected] = useState<string[]>(() => acta.acuerdos.map((t) => t.id));
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [results, setResults] = useState<CrmResult[] | null>(null);
  const [matriz, setMatriz] = useState<unknown>(null);
  const [err, setErr] = useState<string | null>(null);
  const [zoho, setZoho] = useState<{ mode: "user" | "team" | "off"; connected: boolean; canWrite?: boolean } | null>(null);
  const [account, setAccount] = useState<Account | null>(prev ? { id: prev.empresa.id, name: prev.empresa.name } : null);
  const [gestion, setGestion] = useState<{ status: string; detalle?: string; empresa: string; id?: string } | null>(prev ? { status: "omitida", empresa: prev.empresa.name, id: prev.id } : null);
  // Si la reunión ya tiene su gestión (guardada en la app), no se vuelve a disparar.
  const gestionSent = useRef<string | null>(prev ? acta.meetingId : null);
  const [checked, setChecked] = useState(false);
  const [ya, setYa] = useState<string[]>([]);
  const canWrite = zoho?.canWrite !== false;
  // El nombre del acta toma la empresa asociada en Zoho (si no se cambió a mano).
  useEffect(() => { if (account) onAccount(account); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [account]);

  /** Gestión de acompañamiento + compromisos como actividades abiertas dentro de ella. */
  async function syncGestion(acc: Account, taskIds?: string[]) {
    const r = await fetch("/api/crm/gestion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acta: clean(acta), account: { id: acc.id, name: acc.name }, ...(taskIds ? { taskIds } : {}) }) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 409) setZoho((z) => (z ? { ...z, connected: false } : z));
    if (!r.ok) throw new Error(d.error ?? "No se pudo registrar.");
    setGestion({ ...d.resultado, empresa: acc.name });
    if (d.actividades?.length) setResults((prev) => { const m = new Map((prev ?? []).map((x) => [x.externalId, x])); (d.actividades as CrmResult[]).forEach((x) => m.set(x.externalId, x)); return [...m.values()]; });
    return d as { resultado: CrmResult; actividades: CrmResult[] };
  }

  // Antes de registrar nada, se pregunta si la reunión ya tiene su gestión en CSS Tareas (por ejemplo, de un acta anterior).
  useEffect(() => {
    if (!zoho || checked) return;
    if (zoho.mode === "off" || !zoho.connected || !canWrite) { setChecked(true); return; }
    fetch(`/api/crm/gestion?meetingId=${acta.meetingId}`, { cache: "no-store" }).then((r) => r.json()).then((d) => {
      const g = d?.gestion as { empresa?: { id: string; name: string }; actividades?: string[] } | null;
      if (g) {
        gestionSent.current = acta.meetingId;
        if (g.empresa?.id) setAccount({ id: g.empresa.id, name: g.empresa.name });
        setGestion({ status: "omitida", empresa: g.empresa?.name ?? prev?.empresa.name ?? "", id: (g as { id?: string }).id ?? prev?.id });
        setYa(g.actividades ?? []);
      }
    }).catch(() => {}).finally(() => setChecked(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoho]);

  // Al tener Zoho conectado y la empresa elegida, se registra sola la gestión de la reunión con sus compromisos revisados.
  useEffect(() => {
    if (!checked || !account || !zoho || zoho.mode === "off" || !zoho.connected || !canWrite) return;
    const key = acta.meetingId; // una sola gestión por reunión, aunque luego se cambie la empresa
    if (gestionSent.current === key) return;
    gestionSent.current = key;
    setGestion({ status: "enviando", empresa: account.name });
    syncGestion(account).catch((e) => { gestionSent.current = null; setGestion({ status: "error", detalle: (e as Error).message, empresa: account.name }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, zoho, checked]);

  useEffect(() => {
    fetch("/api/zoho/status").then((r) => (r.ok ? r.json() : null)).then((d) => d && setZoho(d)).catch(() => {});
    const onMsg = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.data && e.data.gvZoho === true) setZoho((z) => (z ? { ...z, connected: true } : z));
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  function connectZoho() {
    const w = window.open("/api/zoho/connect", "gv-zoho", "width=520,height=720");
    if (!w) window.location.href = "/api/zoho/connect";
  }

  // Acta manual: cada compromiso nuevo o completado después se agrega solo a la gestión en Zoho (a nombre de quien registra).
  const manual = meetingPlatform === "Presencial";
  useEffect(() => {
    if (!manual || !account || !gestion || !["creada", "omitida", "existente"].includes(gestion.status) || gestionSent.current !== acta.meetingId) return;
    const hechos = new Set([...ya, ...(results ?? []).filter((r) => r.status === "creada" || r.status === "omitida").map((r) => r.externalId.split(":")[1])]);
    const nuevos = valid.filter((t) => !hechos.has(t.id) && t.compromiso.trim().length >= 6 && t.responsable.trim()).map((t) => t.id);
    if (!nuevos.length) return;
    const timer = setTimeout(() => { syncGestion(account, nuevos).catch(() => {}); }, 6000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valid, gestion, account, ya, results]);

  const ids = selected.filter((id) => valid.some((t) => t.id === id));
  const blocked = valid.filter((t) => ids.includes(t.id) && !t.verificada);
  const done = new Set([...ya, ...(results ?? []).filter((r) => r.status === "creada" || r.status === "omitida").map((r) => r.externalId.split(":")[1])]);
  const toSend = ids.filter((id) => !done.has(id));

  async function preview() {
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/crm/tasks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acta: clean(acta), taskIds: ids, preview: true, ...(account ? { account: { id: account.id, name: account.name } } : {}) }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setMatriz(data.matriz);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!account) return;
    setBusy(true); setErr(null); setConfirm(false);
    try {
      await syncGestion(account, toSend);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const label = (s: string) => (s === "creada" ? "agregada a Tareas abiertas" : s === "omitida" ? "ya estaba en la gestión" : s === "simulada" ? "simulada (modo prueba)" : "error");
  const name = (id: string) => valid.find((t) => t.id === id)?.compromiso ?? id;

  return (
    <div className="card">
      <h4>Registrar en CSS Tareas</h4>
      <p className="muted" style={{ margin: 0 }}>Al elegir la empresa se registra la <b>Gestión de acompañamiento</b> de esta reunión, y los compromisos y próximos pasos quedan dentro de ella, en <b>Tareas abiertas</b>, con su responsable y fecha.</p>
      {zoho && !canWrite && (
        <div className="notice">Por ahora, el registro en CSS Tareas está habilitado solo para el grupo piloto. Puedes usar el acta, los mensajes y el seguimiento normalmente.</div>
      )}
      {gestion && (
        <div className={`gestion ${gestion.status}`}>
          <span className="gestion-dot" aria-hidden="true" />
          <span><b>{tipoTareaCrm(acta.tipo)} {gestion.empresa}</b>
            <small>{gestion.status === "enviando" ? "Registrando en CSS Tareas…" : gestion.status === "creada" ? "Registrada en CSS Tareas como Realizado." : gestion.status === "omitida" ? "Ya estaba registrada para esta reunión: no se vuelve a crear." : gestion.status === "simulada" ? "Modo prueba: no se creó." : `No se pudo registrar: ${gestion.detalle ?? "error"}`}</small>
          </span>
          {gestion.status === "error" && <button className="link-btn" onClick={() => { gestionSent.current = null; setZoho((z) => (z ? { ...z } : z)); }}>Reintentar</button>}
          {gestion.id && gestion.status !== "error" && <a className="btn btn-secondary btn-sm" href={urlTareaCss(gestion.id)} target="_blank" rel="noopener noreferrer">Ver la tarea en CSS Tareas ↗</a>}
        </div>
      )}
      {valid.length > 0 && <div className="stack">
        {valid.map((t) => (
          <label key={t.id} className="check">
            <input type="checkbox" disabled={done.has(t.id)} checked={done.has(t.id) || selected.includes(t.id)} onChange={(e) => setSelected((s) => (e.target.checked ? [...s, t.id] : s.filter((x) => x !== t.id)))} />
            <span>{t.compromiso} <span className="muted">· {t.responsable}</span>{done.has(t.id) ? <span className="muted"> · en la gestión</span> : !t.verificada && <span style={{ color: "var(--warn-fg)" }}> · por revisar</span>}</span>
          </label>
        ))}
      </div>}
      {canWrite && zoho && zoho.mode !== "off" && zoho.connected && (
        <div className="stack" style={{ gap: 6 }}>
          <span className="acc-label">Empresa en Zoho</span>
          <AccountPicker initial={acta.cliente} value={account} onChange={setAccount} disabled={!!gestion && gestion.status !== "error"} />
          {!account && <small className="muted">Elige la empresa de esta reunión.</small>}
        </div>
      )}
      {canWrite && zoho?.mode === "user" && !zoho.connected && (
        <div className="notice">
          Para registrar con tu usuario, conecta tu cuenta de Zoho una sola vez.
          <div style={{ marginTop: 8 }}><button className="btn btn-blue btn-sm" onClick={connectZoho}>Conectar mi Zoho</button></div>
        </div>
      )}
      {zoho?.mode === "off" && <div className="notice">Zoho aún no está configurado: por ahora el envío es de prueba y no crea nada.</div>}
      {canWrite && blocked.some((t) => !done.has(t.id)) && <div className="notice warn">Los compromisos “por revisar” no se agregan solos: márcalos como revisados y agrégalos con el botón.</div>}
      {canWrite && confirm ? (
        <div className="notice warn">
          <b>¿Agregar {toSend.length} compromiso(s) a la gestión de {account?.name}?</b>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button className="btn btn-primary btn-sm" onClick={send}>Sí, agregar</button>
            <button className="btn btn-secondary btn-sm" onClick={() => setConfirm(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-secondary btn-sm" disabled={busy || !ids.length} onClick={preview}>Ver matriz</button>
          {canWrite && (
            <button className="btn btn-blue btn-sm" style={{ flex: 1 }} disabled={busy || gestion?.status === "enviando" || !toSend.length || blocked.some((t) => toSend.includes(t.id)) || (zoho?.mode === "user" && !zoho.connected) || (zoho?.mode !== "off" && !account)} onClick={() => setConfirm(true)}>
              <Send /> {busy ? "Agregando…" : toSend.length ? `Agregar ${toSend.length} a la gestión` : "Todo agregado"}
            </button>
          )}
        </div>
      )}
      {err && <div className="notice err">{err}</div>}
      {results && (
        <div className={`notice ${results.every((r) => r.status !== "error") ? "ok" : "warn"}`}>
          <ul>{results.map((r) => <li key={r.externalId}><b>{r.externalId.split(":")[1]}</b> {name(r.externalId.split(":")[1]).slice(0, 60)}: {label(r.status)}{r.detalle && r.status === "error" ? ` (${r.detalle})` : ""}</li>)}</ul>
        </div>
      )}
      {matriz !== null && (
        <details>
          <summary className="muted" style={{ cursor: "pointer" }}>Matriz de tareas (JSON para API)</summary>
          <pre className="json">{JSON.stringify(matriz, null, 2)}</pre>
        </details>
      )}
    </div>
  );
}
