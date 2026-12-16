"use client";
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { AccountPicker, type Account } from "./AccountPicker";
import type { DatosInforme, TicketInforme } from "@/lib/informe";
import { outlookWebUrl } from "@/lib/acta/messages";
import { urlTareaCss } from "@/lib/crmTipos";

/* ---------- Formato ---------- */
const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const mesTxt = (m: string) => { const [y, mm] = m.split("-").map(Number); return `${cap(MES[mm - 1])} ${y}`; };
function meses(): string[] { const h = new Date(); return Array.from({ length: 13 }, (_, i) => { const d = new Date(h.getFullYear(), h.getMonth() - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; }); }
const fechaCorta = (s: string) => { const d = new Date(s); return isNaN(+d) ? "" : d.toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Bogota" }); };
/** Horas hábiles: < 1 h en minutos ("25 min"); desde 1 h con un decimal ("2,1 h"). */
const tiempo = (h: number | null) => (h === null ? "—" : h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1).replace(".", ",")} h`);
const mediana = (xs: number[]) => { if (!xs.length) return null; const a = [...xs].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
function conteo(xs: string[]) { const m = new Map<string, number>(); xs.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]); }
const asuntoTk = (t: TicketInforme) => (t.tipologia === "Sin tipología" ? "Sin tipología" : [t.tipologia, t.categoria, t.subcategoria].filter(Boolean).join(" - "));

type Tipo = "portada" | "resumen" | "tipos" | "motivos" | "hallazgos" | "anexo" | "detalle" | "cierre";
type Slide = { key: string; tipo: Tipo; titulo: string; pagina?: number };
type Registro = { empresa: string; status: string; id?: string; detalle?: string };

export function InformeCuentas() {
  const [empresas, setEmpresas] = useState<Account[]>([]);
  const [mes, setMes] = useState(meses()[1]);
  const [conn, setConn] = useState<{ analytics: boolean; puedeActivar: boolean } | null>(null);
  const [datos, setDatos] = useState<DatosInforme | null>(null);
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [cargando, setCargando] = useState(false);
  const [err, setErr] = useState<{ msg: string; activar?: string } | null>(null);
  const [fuera, setFuera] = useState<Set<string>>(new Set());
  const [ocultas, setOcultas] = useState<Set<string>>(new Set());
  const [eliminadas, setEliminadas] = useState<Set<string>>(new Set());
  const [ov, setOv] = useState<Record<string, string>>({}); // textos editados
  const [editar, setEditar] = useState(true);
  const [aviso, setAviso] = useState("");
  const [bajando, setBajando] = useState(false);
  const deck = useRef<HTMLDivElement>(null);

  useEffect(() => { fetch("/api/informe", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => d && setConn(d)).catch(() => {}); }, []);

  async function generar() {
    if (!empresas.length) return;
    setCargando(true); setErr(null); setDatos(null); setRegistros([]); setFuera(new Set()); setOcultas(new Set()); setEliminadas(new Set()); setOv({}); setAviso("");
    try {
      const r = await fetch("/api/informe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empresas: empresas.map((e) => ({ id: e.id, name: e.name })), mes }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr({ msg: j.error ?? "No pudimos traer los datos.", activar: j.activar }); return; }
      setDatos(j as DatosInforme); setRegistros(j.registros ?? []);
    } catch { setErr({ msg: "No pudimos conectarnos. Intenta de nuevo." }); } finally { setCargando(false); }
  }

  const tks = useMemo(() => (datos?.tickets ?? []).filter((t) => !fuera.has(t.id)), [datos, fuera]);
  const cliente = useMemo(() => (datos ? [...new Set(datos.tickets.map((t) => t.empresa))].join(" · ") || empresas.map((e) => e.name).join(" · ") : ""), [datos, empresas]);
  const per = datos ? mesTxt(datos.mes) : "";

  const m = useMemo(() => {
    const conSla = tks.filter((t) => t.slaCumple !== null);
    const cumple = conSla.filter((t) => t.slaCumple).length;
    const cerrados = tks.filter((t) => !t.abierto).length;
    const subs = conteo(tks.map((t) => t.subcategoria || "Sin subcategoría"));
    return {
      total: tks.length, cumple, conSla: conSla.length, cerrados, abiertos: tks.length - cerrados,
      encuestas: tks.filter((t) => t.encuesta).length, positivas: tks.filter((t) => t.csatPos).length, negativas: tks.filter((t) => t.csatNeg).length,
      medPrimera: mediana(tks.map((t) => t.primeraH).filter((x): x is number => x !== null)),
      medResol: mediana(tks.map((t) => t.resolucionH).filter((x): x is number => x !== null)),
      tipos: conteo(tks.map((t) => t.tipologia)),
      motivos: subs.length > 7 ? [...subs.slice(0, 6), ["Otras", subs.slice(6).reduce((a, [, n]) => a + n, 0)] as [string, number]] : subs,
      razones: conteo(tks.map((t) => t.empresa)), escalados: tks.filter((t) => t.escalado), topMotivo: subs[0],
    };
  }, [tks]);

  const paginas = Math.max(1, Math.ceil(tks.length / 13));
  const slides: Slide[] = useMemo(() => {
    if (!datos) return [];
    return ([
      { key: "portada", tipo: "portada", titulo: "Portada" }, { key: "resumen", tipo: "resumen", titulo: "Resumen" },
      { key: "tipos", tipo: "tipos", titulo: "Tipo de incidente" }, { key: "motivos", tipo: "motivos", titulo: "Motivos de contacto" },
      { key: "hallazgos", tipo: "hallazgos", titulo: "Hallazgos" }, { key: "anexo", tipo: "anexo", titulo: "Separador del anexo" },
      ...Array.from({ length: tks.length ? paginas : 0 }, (_, i) => ({ key: `detalle-${i}`, tipo: "detalle" as const, titulo: `Detalle ${i + 1} de ${paginas}`, pagina: i })),
      { key: "cierre", tipo: "cierre", titulo: "Cierre" },
    ] as Slide[]).filter((s) => !eliminadas.has(s.key));
  }, [datos, tks.length, paginas, eliminadas]);
  const visibles = slides.filter((s) => !ocultas.has(s.key));

  /* ---------- Textos (editables; los mismos van al PDF y al PowerPoint) ---------- */
  const escal = m.escalados.length;
  const destinos = conteo(m.escalados.map((t) => t.destinoEscalado || "otra área")).map(([d, n]) => `${d} (${n})`).join(", ");
  const D: Record<string, string> = {
    "portada.eyebrow": "Informe de gestión de soporte", "portada.titulo": `${cliente} · ${per}`,
    "portada.c1": `${m.total} tickets`, "portada.c2": `Período: ${per}`, "portada.c3": "Fuente: Zoho Analytics · Tickets por Cliente (CSS)",
    "resumen.titulo": "Resumen del período", "resumen.sub": `${cliente} · ${per}`,
    "resumen.k1": String(m.total), "resumen.l1": "Tickets atendidos",
    "resumen.k2": `${pct(m.cumple, m.conSla)}%`, "resumen.l2": `SLA de primera respuesta cumplido · ${m.cumple} de ${m.conSla}`,
    "resumen.k3": `${m.cerrados} / ${m.abiertos}`, "resumen.l3": "Cerrados / abiertos",
    "resumen.k4": String(m.encuestas), "resumen.l4": `Encuestas CSAT respondidas${m.encuestas ? ` · ${m.positivas} positivas, ${m.negativas} negativas` : ""}`,
    "resumen.k5": tiempo(m.medPrimera), "resumen.l5": "Mediana de primera respuesta (horas hábiles)",
    "resumen.k6": tiempo(m.medResol), "resumen.l6": "Mediana de resolución (horas hábiles)",
    "resumen.nota": m.razones.length > 1 ? `Empresas: ${m.razones.map(([r, n]) => `${r} (${n})`).join(" · ")}` : "",
    "tipos.titulo": "Tipo de incidente", "tipos.sub": "Tickets por tipología",
    "motivos.titulo": "Motivos de contacto", "motivos.sub": "Tickets por subcategoría (principales 6)",
    "hall.titulo": "Hallazgos", "hall.sub": "Lo que muestran los datos del período",
    "hall.t1": "Tiempo de respuesta", "hall.p1": `Se cumplió el SLA de primera respuesta en ${m.cumple} de ${m.conSla} tickets (${pct(m.cumple, m.conSla)}%). La mediana de primera respuesta fue de ${tiempo(m.medPrimera)}.`,
    "hall.t2": "Motivo principal", "hall.p2": m.topMotivo ? `«${m.topMotivo[0]}» concentró ${m.topMotivo[1]} de ${m.total} tickets (${pct(m.topMotivo[1], m.total)}%).` : "No hay subcategorías registradas.",
    "hall.t3": "Escalamientos", "hall.p3": escal ? `${escal} ticket${escal === 1 ? "" : "s"} requirieron escalamiento (${pct(escal, m.total)}%): ${destinos}.` : "Ningún ticket requirió escalamiento a otra área.",
    "hall.t4": "Tickets abiertos", "hall.p4": m.abiertos ? `Al cierre del informe quedan ${m.abiertos} ticket${m.abiertos === 1 ? "" : "s"} abierto${m.abiertos === 1 ? "" : "s"}; los seguimos de cerca.` : "Todos los tickets del período quedaron cerrados.",
    "anexo.titulo": `Detalle de los ${m.total} tickets`,
    "detalle.titulo": "Detalle de tickets", "detalle.sub": "Del más reciente al más antiguo · Canal: medio por el que llegó (el informe no trae el correo del contacto)",
    "cierre.titulo": "¿Revisamos juntos los próximos pasos?", "cierre.sub": "Gracias por confiar en GeoVictoria.",
  };
  const tx = (k: string) => ov[k] ?? D[k] ?? "";
  const E = ({ k, as = "span", className }: { k: string; as?: string; className?: string }) =>
    createElement(as, {
      className, ...(editar ? { contentEditable: true, suppressContentEditableWarning: true, onBlur: (e: React.FocusEvent<HTMLElement>) => { const v = e.currentTarget.innerText.trim(); if (v !== tx(k)) setOv((o) => ({ ...o, [k]: v })); } } : {}),
    }, tx(k));

  const resumenTexto = datos ? [
    `${cliente} · ${per}: ${m.total} tickets.`,
    `SLA de primera respuesta: ${m.cumple} de ${m.conSla} (${pct(m.cumple, m.conSla)}%).`,
    `Cerrados ${m.cerrados} · abiertos ${m.abiertos} · encuestas CSAT ${m.encuestas}.`,
    `Mediana de primera respuesta ${tiempo(m.medPrimera)} · mediana de resolución ${tiempo(m.medResol)} (horas hábiles).`,
    m.topMotivo ? `Motivo principal: ${m.topMotivo[0]} (${m.topMotivo[1]}).` : "",
  ].filter(Boolean) : [];
  const archivo = `Informe de gestión - ${cliente} - ${per}`.replace(/[\\/:*?"<>|]/g, "");

  function pdf() {
    if (!deck.current) return;
    const w = window.open("", "_blank");
    if (!w) { setAviso("Tu navegador bloqueó la ventana. Permite ventanas emergentes para descargar el PDF."); return; }
    const html = [...deck.current.querySelectorAll<HTMLElement>(".inf-slide:not(.inf-off)")].map((n) => n.outerHTML).join("");
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${archivo}</title><style>${CSS_PRINT(location.origin)}</style></head><body>${html.replace(/contenteditable="true"/g, "")}<script>document.fonts.ready.then(()=>setTimeout(()=>print(),300))<\/script></body></html>`);
    w.document.close();
    setAviso("Se abrió la vista para imprimir: elige «Guardar como PDF».");
  }
  async function pptx() {
    setBajando(true);
    try {
      const { default: PptxGenJS } = await import("pptxgenjs");
      await construirPptx(PptxGenJS, { visibles, tx, m, tks, origen: location.origin, archivo });
      setAviso("PowerPoint descargado.");
    } catch (e) { setAviso(`No pudimos crear el PowerPoint: ${(e as Error).message}`); } finally { setBajando(false); }
  }
  function correo() {
    const body = `Hola, equipo de ${cliente}:\n\nLes compartimos el informe de gestión de soporte de ${per}.\n\n${resumenTexto.map((x) => `• ${x}`).join("\n")}\n\nAdjuntamos el informe con el detalle. ¿Revisamos juntos los próximos pasos?\n\nSaludos,`;
    window.open(outlookWebUrl({ subject: `Informe de gestión de soporte · ${cliente} · ${per}`, text: body, html: "" }, [], []), "_blank", "noopener,noreferrer");
    setAviso("Abrimos Outlook con el asunto y el resumen. Adjunta el PDF o el PowerPoint antes de enviar.");
  }
  const toggle = (set: Set<string>, k: string) => { const n = new Set(set); if (n.has(k)) n.delete(k); else n.add(k); return n; };

  return (
    <>
      <section className="card inf-form">
        <div className="inf-form-head"><h3>Configura el informe</h3><span className="muted">Fuente: Zoho Analytics · Tickets por Cliente (CSS)</span></div>
        <div className="inf-grid">
          <div className="inf-f inf-f-emp">
            <span className="inf-lbl">Empresas</span>
            <AccountPicker key={empresas.length} initial="" value={null} onChange={(a) => { if (a && !empresas.some((e) => e.id === a.id)) setEmpresas((x) => [...x, a]); setDatos(null); }} />
            {empresas.length > 0 && <div className="inf-chips-sel">{empresas.map((e) => <span key={e.id} className="tk-mail">{e.name}<button type="button" aria-label={`Quitar ${e.name}`} onClick={() => { setEmpresas((x) => x.filter((y) => y.id !== e.id)); setDatos(null); }}>×</button></span>)}</div>}
            <small className="muted">Busca en las cuentas de Zoho CRM. Puedes agregar varias razones sociales del mismo cliente.</small>
          </div>
          <label className="inf-f"><span className="inf-lbl">Mes</span>
            <select className="search inf-mes" value={mes} onChange={(e) => { setMes(e.target.value); setDatos(null); }}>{meses().map((x) => <option key={x} value={x}>{mesTxt(x)}</option>)}</select>
          </label>
          <div className="inf-f inf-f-go"><button className="btn btn-primary btn-lg" disabled={!empresas.length || cargando} onClick={generar}>{cargando ? "Generando…" : "Generar informe"}</button></div>
        </div>
        {conn && !conn.analytics && (
          <div className="notice warn" style={{ marginTop: 12 }}>Zoho Analytics todavía no está conectado a la app. {conn.puedeActivar ? <a href="/api/informe/activar" target="_blank" rel="noopener">Conectar Zoho Analytics</a> : "Pídele a Daniela Torres, Clara Toro o Lizeth Pachón que lo conecte una vez."}</div>
        )}
      </section>

      {cargando && <div className="card ud-card"><div className="ud-empty">Leyendo los tickets de {mesTxt(mes)} en Zoho Analytics…</div></div>}
      {err && <div className="notice err" style={{ marginBottom: 14 }}>{err.msg} {err.activar && conn?.puedeActivar && <a href={err.activar} target="_blank" rel="noopener">Conectar Zoho Analytics</a>}</div>}

      {datos && (
        <>
          <section className="card inf-sum">
            <div>
              <h3>Resumen</h3>
              <ul>{resumenTexto.map((x) => <li key={x}>{x}</li>)}</ul>
              {registros.length > 0 && <ul className="inf-reg">{registros.map((r) => <li key={r.empresa}>{r.status === "error" ? `No se pudo registrar en CSS Tareas para ${r.empresa}: ${r.detalle ?? ""}` : <>Registrado en CSS Tareas como gestión de acompañamiento ({r.empresa}){r.status === "omitida" ? " · ya existía" : ""}. {r.id && <a href={urlTareaCss(r.id)} target="_blank" rel="noopener noreferrer">Ver la tarea ↗</a>}</>}</li>)}</ul>}
              {datos.avisos.length > 0 && <><h4>Para revisar antes de enviar</h4><ul className="inf-avisos">{datos.avisos.map((x) => <li key={x}>{x}</li>)}</ul></>}
            </div>
            <div className="inf-actions">
              <label className="check"><input type="checkbox" checked={editar} onChange={(e) => setEditar(e.target.checked)} /> Editar textos haciendo clic</label>
              <button className="btn btn-primary" onClick={pptx} disabled={!tks.length || bajando}>{bajando ? "Creando PowerPoint…" : "Descargar PowerPoint"}</button>
              <button className="btn btn-secondary" onClick={pdf} disabled={!tks.length}>Descargar PDF</button>
              <button className="btn btn-ghost" onClick={correo} disabled={!tks.length}>Enviar por correo</button>
              {aviso && <div className="notice ok" role="status">{aviso}</div>}
            </div>
          </section>

          {!datos.tickets.length ? <div className="card ud-card"><div className="ud-empty">No hay tickets de {cliente} en {per}.</div></div> : (
            <div className="inf-layout">
              <aside className="card inf-side">
                <b>Diapositivas</b>
                {slides.map((s, i) => (
                  <div key={s.key} className={`inf-sl${ocultas.has(s.key) ? " off" : ""}`}>
                    <span className="inf-n">{i + 1}</span><a href={`#sl-${s.key}`}>{s.titulo}</a>
                    <button type="button" onClick={() => setOcultas((o) => toggle(o, s.key))}>{ocultas.has(s.key) ? "Mostrar" : "Ocultar"}</button>
                    {!["portada", "cierre"].includes(s.tipo) && <button type="button" title="Eliminar" onClick={() => setEliminadas((e) => toggle(e, s.key))}>✕</button>}
                  </div>
                ))}
                {eliminadas.size > 0 && <button type="button" className="link-btn small" onClick={() => setEliminadas(new Set())}>Restaurar eliminadas</button>}
                {Object.keys(ov).length > 0 && <button type="button" className="link-btn small" onClick={() => setOv({})}>Deshacer textos editados</button>}
                <b style={{ marginTop: 12 }}>Tickets ({tks.length} de {datos.tickets.length})</b>
                <small className="muted">Quita los que no quieras incluir: los números se recalculan.</small>
                <div className="inf-tklist">
                  {datos.tickets.map((t) => <label key={t.id}><input type="checkbox" checked={!fuera.has(t.id)} onChange={() => setFuera((f) => toggle(f, t.id))} /> #{t.numero} <span className="muted">{t.asunto.slice(0, 38)}</span></label>)}
                </div>
              </aside>

              <div className="inf-deck" ref={deck}>
                {slides.map((s) => (
                  <section key={s.key} id={`sl-${s.key}`} className={`inf-slide inf-${s.tipo}${ocultas.has(s.key) ? " inf-off" : ""}`}>
                    {s.tipo === "portada" && (<>
                      <img className="inf-logo" src="/brand/logo-full-white.svg" alt="GeoVictoria" />
                      <div className="inf-cover"><E k="portada.eyebrow" as="div" className="inf-eyebrow" /><E k="portada.titulo" as="h1" />
                        <div className="inf-chips"><E k="portada.c1" /><E k="portada.c2" /><E k="portada.c3" /></div></div>
                    </>)}
                    {s.tipo === "resumen" && (<>
                      <div className="inf-cab"><E k="resumen.titulo" as="h2" /><E k="resumen.sub" as="p" /></div>
                      <div className="inf-cards4">{[1, 2, 3, 4].map((i) => <div key={i} className="inf-card"><E k={`resumen.k${i}`} as="b" /><E k={`resumen.l${i}`} /></div>)}</div>
                      <div className="inf-cards2">{[5, 6].map((i) => <div key={i} className="inf-card b"><E k={`resumen.k${i}`} as="b" /><E k={`resumen.l${i}`} /></div>)}</div>
                      {tx("resumen.nota") && <E k="resumen.nota" as="p" className="inf-note" />}
                    </>)}
                    {s.tipo === "tipos" && (<><div className="inf-cab"><E k="tipos.titulo" as="h2" /><E k="tipos.sub" as="p" /></div><Barras datos={m.tipos} total={m.total} /></>)}
                    {s.tipo === "motivos" && (<><div className="inf-cab"><E k="motivos.titulo" as="h2" /><E k="motivos.sub" as="p" /></div><Barras datos={m.motivos} total={m.total} azul /></>)}
                    {s.tipo === "hallazgos" && (<>
                      <div className="inf-cab"><E k="hall.titulo" as="h2" /><E k="hall.sub" as="p" /></div>
                      <div className="inf-hall">{[1, 2, 3, 4].map((i) => <div key={i}><E k={`hall.t${i}`} as="b" /><E k={`hall.p${i}`} as="p" /></div>)}</div>
                    </>)}
                    {s.tipo === "anexo" && (<><img className="inf-logo" src="/brand/logo-full-white.svg" alt="GeoVictoria" /><div className="inf-cover"><div className="inf-eyebrow">Anexo</div><E k="anexo.titulo" as="h1" /></div></>)}
                    {s.tipo === "detalle" && (<><div className="inf-cab"><E k="detalle.titulo" as="h2" /><E k="detalle.sub" as="p" /></div><Tabla filas={tks.slice((s.pagina ?? 0) * 13, (s.pagina ?? 0) * 13 + 13)} /></>)}
                    {s.tipo === "cierre" && (<>
                      <img className="inf-logo" src="/brand/logo-full-color.svg" alt="GeoVictoria" />
                      <div className="inf-cover"><E k="cierre.titulo" as="h1" /><E k="cierre.sub" as="p" /></div>
                      <div className="inf-sello" aria-label="#YoTeAyudo"><span style={{ color: "#646464" }}>#Yo</span><span style={{ color: "#00aff2" }}>Te</span><span style={{ color: "#ffbb00" }}>Ayudo</span></div>
                    </>)}
                    {!["portada", "anexo", "cierre"].includes(s.tipo) && <img className="inf-mini" src="/brand/logo-full-color.svg" alt="" />}
                  </section>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

function Barras({ datos, total, azul }: { datos: [string, number][]; total: number; azul?: boolean }) {
  const max = Math.max(1, ...datos.map(([, n]) => n));
  return (
    <div className="inf-bars">{datos.map(([k, n]) => (
      <div key={k} className="inf-bar-row"><span className="inf-bar-k">{k}</span>
        <span className="inf-bar-t"><i style={{ width: `${Math.max(2, (n / max) * 100)}%`, background: azul ? "#00aff2" : "#ffbb00" }} /></span>
        <span className="inf-bar-v"><b>{n}</b> · {pct(n, total)}%</span></div>
    ))}</div>
  );
}
function Tabla({ filas }: { filas: TicketInforme[] }) {
  return (
    <table className="inf-tab"><thead><tr><th>N° ticket</th><th>Asunto</th><th>Canal</th><th>Fecha</th><th>1ª resp.</th><th>Resolución</th><th>SLA</th><th>Status</th></tr></thead>
      <tbody>{filas.map((t) => (
        <tr key={t.id}><td>{t.numero}</td><td>{asuntoTk(t)}</td><td>{t.canal}</td><td>{fechaCorta(t.creado)}</td><td>{tiempo(t.primeraH)}</td><td>{t.abierto ? "—" : tiempo(t.resolucionH)}</td>
          <td className={t.slaCumple === false ? "no" : t.slaCumple ? "si" : ""}>{t.slaCumple === null ? "—" : t.slaCumple ? "Cumple" : "No cumple"}</td><td>{t.abierto ? "Abierto" : "Cerrado"}</td></tr>
      ))}</tbody></table>
  );
}

/* ---------- PowerPoint (16:9) con los mismos textos y datos ---------- */
type M = { total: number; tipos: [string, number][]; motivos: [string, number][] };
type Pptx = import("pptxgenjs").default;
type PSlide = ReturnType<Pptx["addSlide"]>;
/** El logo SVG se pasa a PNG (PowerPoint no muestra SVG en todas las versiones). */
async function pngDe(url: string, alto: number): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const img = new Image(); img.crossOrigin = "anonymous"; img.src = url;
    await img.decode();
    const k = alto / img.naturalHeight, c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k * 4); c.height = Math.round(alto * 4);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/png"), w: img.naturalWidth / img.naturalHeight, h: 1 };
  } catch { return null; }
}
async function construirPptx(PptxGenJS: new () => Pptx, o: { visibles: Slide[]; tx: (k: string) => string; m: M; tks: TicketInforme[]; origen: string; archivo: string }) {
  const p = new PptxGenJS();
  p.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
  const H = "BR Sonoma", B = "Nunito", AM = "FFBB00", CE = "00AFF2", G = "4E4E4E", G2 = "646464", F = "F7F8FA";
  const blanco = await pngDe(`${o.origen}/brand/logo-full-white.svg`, 60), color = await pngDe(`${o.origen}/brand/logo-full-color.svg`, 60);
  const logo = (s: PSlide, l: typeof blanco, x: number, y: number, h: number) => { if (l) s.addImage({ data: l.data, x, y, h, w: h * l.w }); };
  const cab = (s: PSlide, t: string, sub: string) => {
    s.addText(t, { x: 0.6, y: 0.45, w: 12, h: 0.7, fontFace: H, fontSize: 30, color: G, bold: true });
    s.addText(sub, { x: 0.6, y: 1.1, w: 12, h: 0.4, fontFace: B, fontSize: 14, color: G2 });
    logo(s, color, 11.55, 6.95, 0.25);
  };
  const barras = (s: PSlide, d: [string, number][], col: string) => {
    const max = Math.max(1, ...d.map(([, n]) => n));
    d.forEach(([k, n], i) => {
      const y = 1.8 + i * 0.62;
      s.addText(k, { x: 0.6, y, w: 3.6, h: 0.45, fontFace: B, fontSize: 14, color: G, align: "right" });
      s.addShape("rect", { x: 4.4, y: y + 0.05, w: 6.6, h: 0.35, fill: { color: F }, line: { color: F } });
      s.addShape("rect", { x: 4.4, y: y + 0.05, w: Math.max(0.1, (n / max) * 6.6), h: 0.35, fill: { color: col }, line: { color: col } });
      s.addText(`${n} · ${pct(n, o.m.total)}%`, { x: 11.15, y, w: 1.6, h: 0.45, fontFace: B, fontSize: 14, color: G2 });
    });
  };
  for (const sl of o.visibles) {
    const s = p.addSlide();
    if (sl.tipo === "portada" || sl.tipo === "anexo") {
      s.background = { color: AM };
      logo(s, blanco, 0.6, 0.5, 0.45);
      if (sl.tipo === "portada") {
        s.addText(o.tx("portada.eyebrow").toUpperCase(), { x: 0.6, y: 2.4, w: 12, h: 0.5, fontFace: B, fontSize: 16, bold: true, color: "FFFFFF" });
        s.addText(o.tx("portada.titulo"), { x: 0.6, y: 2.9, w: 12, h: 1.5, fontFace: H, fontSize: 44, bold: true, color: "FFFFFF" });
        s.addText([o.tx("portada.c1"), o.tx("portada.c2"), o.tx("portada.c3")].join("   ·   "), { x: 0.6, y: 4.6, w: 12, h: 0.5, fontFace: B, fontSize: 16, bold: true, color: "FFFFFF" });
      } else {
        s.addText("ANEXO", { x: 0.6, y: 2.8, w: 12, h: 0.5, fontFace: B, fontSize: 16, bold: true, color: "FFFFFF" });
        s.addText(o.tx("anexo.titulo"), { x: 0.6, y: 3.3, w: 12, h: 1.2, fontFace: H, fontSize: 44, bold: true, color: "FFFFFF" });
      }
    } else if (sl.tipo === "resumen") {
      cab(s, o.tx("resumen.titulo"), o.tx("resumen.sub"));
      [1, 2, 3, 4].forEach((i) => {
        const x = 0.6 + (i - 1) * 3.07;
        s.addShape("rect", { x, y: 1.8, w: 2.9, h: 2.0, fill: { color: F }, line: { color: F } });
        s.addShape("rect", { x, y: 1.8, w: 2.9, h: 0.08, fill: { color: AM }, line: { color: AM } });
        s.addText(o.tx(`resumen.k${i}`), { x: x + 0.2, y: 2.0, w: 2.6, h: 0.8, fontFace: H, fontSize: 32, bold: true, color: G });
        s.addText(o.tx(`resumen.l${i}`), { x: x + 0.2, y: 2.85, w: 2.6, h: 0.85, fontFace: B, fontSize: 12, color: G2, valign: "top" });
      });
      [5, 6].forEach((i) => {
        const x = 0.6 + (i - 5) * 6.15;
        s.addShape("rect", { x, y: 4.05, w: 5.98, h: 1.7, fill: { color: F }, line: { color: F } });
        s.addShape("rect", { x, y: 4.05, w: 5.98, h: 0.08, fill: { color: CE }, line: { color: CE } });
        s.addText(o.tx(`resumen.k${i}`), { x: x + 0.2, y: 4.25, w: 5.6, h: 0.8, fontFace: H, fontSize: 32, bold: true, color: G });
        s.addText(o.tx(`resumen.l${i}`), { x: x + 0.2, y: 5.05, w: 5.6, h: 0.5, fontFace: B, fontSize: 12, color: G2 });
      });
      if (o.tx("resumen.nota")) s.addText(o.tx("resumen.nota"), { x: 0.6, y: 6.05, w: 12, h: 0.5, fontFace: B, fontSize: 12, color: G2 });
    } else if (sl.tipo === "tipos") { cab(s, o.tx("tipos.titulo"), o.tx("tipos.sub")); barras(s, o.m.tipos, AM); }
    else if (sl.tipo === "motivos") { cab(s, o.tx("motivos.titulo"), o.tx("motivos.sub")); barras(s, o.m.motivos, CE); }
    else if (sl.tipo === "hallazgos") {
      cab(s, o.tx("hall.titulo"), o.tx("hall.sub"));
      [1, 2, 3, 4].forEach((i) => {
        const x = 0.6 + ((i - 1) % 2) * 6.15, y = 1.8 + Math.floor((i - 1) / 2) * 2.4;
        s.addShape("rect", { x, y, w: 5.98, h: 2.2, fill: { color: F }, line: { color: F } });
        s.addShape("rect", { x, y, w: 0.08, h: 2.2, fill: { color: CE }, line: { color: CE } });
        s.addText(o.tx(`hall.t${i}`), { x: x + 0.3, y: y + 0.15, w: 5.5, h: 0.5, fontFace: H, fontSize: 18, bold: true, color: G });
        s.addText(o.tx(`hall.p${i}`), { x: x + 0.3, y: y + 0.7, w: 5.5, h: 1.35, fontFace: B, fontSize: 14, color: G2, valign: "top" });
      });
    } else if (sl.tipo === "detalle") {
      cab(s, o.tx("detalle.titulo"), o.tx("detalle.sub"));
      const filas = o.tks.slice((sl.pagina ?? 0) * 13, (sl.pagina ?? 0) * 13 + 13);
      const head = ["N° ticket", "Asunto", "Canal", "Fecha", "1ª resp.", "Resolución", "SLA", "Status"].map((t) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: CE } } }));
      const rows = filas.map((t, i) => [t.numero, asuntoTk(t), t.canal, fechaCorta(t.creado), tiempo(t.primeraH), t.abierto ? "—" : tiempo(t.resolucionH), t.slaCumple === null ? "—" : t.slaCumple ? "Cumple" : "No cumple", t.abierto ? "Abierto" : "Cerrado"]
        .map((v, c) => ({ text: v, options: { fill: { color: i % 2 ? F : "FFFFFF" }, color: c === 6 ? (t.slaCumple === false ? "C0392B" : t.slaCumple ? "1F8A4C" : G) : G, bold: c === 6 } })));
      s.addTable([head, ...rows], { x: 0.6, y: 1.65, w: 12.1, colW: [1.0, 5.0, 0.9, 1.1, 0.95, 1.05, 1.1, 1.0], fontFace: B, fontSize: 10, border: { type: "solid", pt: 0.5, color: "E6E8EC" }, rowH: 0.34 });
    } else if (sl.tipo === "cierre") {
      logo(s, color, 0.6, 0.5, 0.5);
      s.addText(o.tx("cierre.titulo"), { x: 0.6, y: 2.7, w: 12, h: 1.2, fontFace: H, fontSize: 40, bold: true, color: G });
      s.addText(o.tx("cierre.sub"), { x: 0.6, y: 3.9, w: 12, h: 0.6, fontFace: B, fontSize: 18, color: G2 });
      s.addText([{ text: "#Yo", options: { color: G2 } }, { text: "Te", options: { color: CE } }, { text: "Ayudo", options: { color: AM } }], { x: 9.3, y: 6.2, w: 3.4, h: 0.7, fontFace: H, fontSize: 28, bold: true, align: "right" });
    }
  }
  await p.writeFile({ fileName: `${o.archivo}.pptx` });
}

/** Estilos para imprimir el deck (una diapositiva por página, 16:9). */
const CSS_PRINT = (o: string) => `
@font-face{font-family:"BR Sonoma";src:url(${o}/fonts/BRSonoma-SemiBold.otf);font-weight:600}
@font-face{font-family:"Nunito";src:url(${o}/fonts/Nunito-Regular.ttf);font-weight:400}
@font-face{font-family:"Nunito";src:url(${o}/fonts/Nunito-Bold.ttf);font-weight:700}
@page{size:1280px 720px;margin:0}html,body{margin:0;padding:0}
${SLIDE_CSS}
.inf-slide{page-break-after:always;break-after:page;margin:0!important;box-shadow:none!important;border-radius:0!important;zoom:1!important}`;
export const SLIDE_CSS = `
.inf-slide{position:relative;width:1280px;height:720px;box-sizing:border-box;padding:56px 64px;background:#fff;color:#4e4e4e;font-family:Nunito,Arial,sans-serif;overflow:hidden}
.inf-slide h1,.inf-slide h2{font-family:"BR Sonoma",Nunito,Arial,sans-serif;font-weight:600;margin:0}
.inf-portada,.inf-anexo{background:#ffbb00;color:#fff}
.inf-portada h1,.inf-anexo h1{color:#fff;font-size:58px;line-height:1.1}
.inf-logo{height:44px;position:absolute;top:48px;left:64px}
.inf-cover{position:absolute;left:64px;right:64px;top:50%;transform:translateY(-45%)}
.inf-eyebrow{font-size:20px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.95;margin-bottom:14px}
.inf-chips{display:flex;gap:12px;flex-wrap:wrap;margin-top:28px}
.inf-chips span{background:rgba(255,255,255,.22);border:1px solid rgba(255,255,255,.6);border-radius:999px;padding:8px 18px;font-size:19px;font-weight:700}
.inf-cab h2{font-size:38px;color:#4e4e4e}.inf-cab p{margin:6px 0 26px;font-size:18px;color:#646464}
.inf-cards4{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}
.inf-cards2{display:grid;grid-template-columns:repeat(2,1fr);gap:18px;margin-top:18px}
.inf-card{background:#f7f8fa;border-radius:18px;padding:22px 24px;border-top:6px solid #ffbb00;display:flex;flex-direction:column;gap:8px}
.inf-card.b{border-top-color:#00aff2}.inf-card b{font-family:"BR Sonoma",Nunito,sans-serif;font-weight:600;font-size:46px;color:#4e4e4e;line-height:1}
.inf-card span{font-size:17px;color:#646464;line-height:1.35}
.inf-note{margin-top:18px;font-size:16px;color:#646464}
.inf-bars{display:grid;gap:14px;margin-top:8px}
.inf-bar-row{display:grid;grid-template-columns:330px 1fr 130px;gap:16px;align-items:center;font-size:19px}
.inf-bar-k{text-align:right;color:#4e4e4e}.inf-bar-t{background:#f7f8fa;border-radius:8px;height:30px;overflow:hidden}
.inf-bar-t i{display:block;height:100%;border-radius:8px}.inf-bar-v{color:#646464}.inf-bar-v b{color:#4e4e4e}
.inf-hall{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.inf-hall>div{background:#f7f8fa;border-radius:18px;padding:22px 26px;border-left:6px solid #00aff2}
.inf-hall b{font-family:"BR Sonoma",Nunito,sans-serif;font-weight:600;font-size:22px;color:#4e4e4e;display:block}.inf-hall p{margin:8px 0 0;font-size:18px;line-height:1.45}
.inf-tab{width:100%;border-collapse:collapse;font-size:13.5px}
.inf-tab th{background:#00aff2;color:#fff;text-align:left;padding:7px 9px;font-weight:700}
.inf-tab td{padding:6px 9px;border-bottom:1px solid #e6e8ec;vertical-align:top}.inf-tab tr:nth-child(even) td{background:#f7f8fa}
.inf-tab td.si{color:#1f8a4c;font-weight:700}.inf-tab td.no{color:#c0392b;font-weight:700}
.inf-cierre .inf-logo{height:48px}.inf-cierre h1{font-size:50px;color:#4e4e4e}.inf-cierre p{font-size:22px;color:#646464;margin-top:12px}
.inf-sello{position:absolute;right:64px;bottom:52px;font-family:"BR Sonoma",Nunito,sans-serif;font-weight:600;font-size:34px;background:#fff;border-radius:999px;padding:12px 28px;box-shadow:0 6px 20px rgba(0,0,0,.12)}
.inf-mini{position:absolute;right:56px;bottom:26px;height:22px;opacity:.9}
`;
