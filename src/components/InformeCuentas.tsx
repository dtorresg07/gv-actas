"use client";
import { useMemo, useRef, useState } from "react";
import { AccountPicker, type Account } from "./AccountPicker";
import type { DatosInforme, TicketInforme } from "@/lib/informe";
import { outlookWebUrl } from "@/lib/acta/messages";

/* ---------- Utilidades de formato ---------- */
const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESC = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function mesAnterior(): [string, string] { const h = new Date(); const a = new Date(h.getFullYear(), h.getMonth() - 1, 1); const b = new Date(h.getFullYear(), h.getMonth(), 0); return [iso(a), iso(b)]; }
function periodo(desde: string, hasta: string) {
  const [y1, m1, d1] = desde.split("-").map(Number), [y2, m2, d2] = hasta.split("-").map(Number);
  const ultimo = new Date(y2, m2, 0).getDate();
  if (y1 === y2 && m1 === m2 && d1 === 1 && d2 === ultimo) return `${cap(MES[m1 - 1])} ${y1}`;
  if (y1 === y2 && m1 === 1 && d1 === 1 && m2 === 12 && d2 === 31) return `Año ${y1}`;
  return `${d1} ${MESC[m1 - 1]}${y1 !== y2 ? ` ${y1}` : ""} – ${d2} ${MESC[m2 - 1]} ${y2}`;
}
const fechaCorta = (s: string) => { const d = new Date(s); return isNaN(+d) ? "" : d.toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Bogota" }); };
/** Horas hábiles: < 1 h en minutos ("25 min"); desde 1 h con un decimal ("2,1 h"). */
const tiempo = (h: number | null) => (h === null ? "—" : h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1).replace(".", ",")} h`);
const mediana = (xs: number[]) => { if (!xs.length) return null; const a = [...xs].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
function conteo(xs: string[]) { const m = new Map<string, number>(); xs.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]); }

type Slide = { key: string; tipo: "portada" | "resumen" | "tipos" | "motivos" | "hallazgos" | "anexo" | "detalle" | "cierre"; titulo: string; pagina?: number };

export function InformeCuentas() {
  const [cuenta, setCuenta] = useState<Account | null>(null);
  const [[desde, hasta], setRango] = useState<[string, string]>(mesAnterior);
  const [datos, setDatos] = useState<DatosInforme | null>(null);
  const [cargando, setCargando] = useState(false);
  const [err, setErr] = useState<{ msg: string; activar?: string } | null>(null);
  const [fuera, setFuera] = useState<Set<string>>(new Set()); // tickets excluidos
  const [ocultas, setOcultas] = useState<Set<string>>(new Set()); // diapositivas ocultas
  const [eliminadas, setEliminadas] = useState<Set<string>>(new Set());
  const [editar, setEditar] = useState(true);
  const [aviso, setAviso] = useState("");
  const deck = useRef<HTMLDivElement>(null);

  async function generar() {
    if (!cuenta) return;
    setCargando(true); setErr(null); setDatos(null); setFuera(new Set()); setOcultas(new Set()); setEliminadas(new Set());
    try {
      const r = await fetch(`/api/informe?crmId=${cuenta.id}&desde=${desde}&hasta=${hasta}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr({ msg: j.error ?? "No pudimos traer los datos.", activar: j.activar }); return; }
      setDatos(j as DatosInforme);
    } catch { setErr({ msg: "No pudimos conectarnos. Intenta de nuevo." }); } finally { setCargando(false); }
  }

  const tks = useMemo(() => (datos?.tickets ?? []).filter((t) => !fuera.has(t.id)), [datos, fuera]);
  const cliente = datos?.cuenta.name ?? "";
  const per = datos ? periodo(datos.desde, datos.hasta) : "";

  const m = useMemo(() => {
    const conSla = tks.filter((t) => t.slaCumple !== null);
    const cumple = conSla.filter((t) => t.slaCumple).length;
    const cerrados = tks.filter((t) => !t.abierto).length;
    const csat = tks.filter((t) => t.csat);
    const tipos = conteo(tks.map((t) => t.tipologia));
    const subs = conteo(tks.map((t) => t.subcategoria || "Sin subcategoría"));
    const motivos = subs.length > 7 ? [...subs.slice(0, 6), ["Otras", subs.slice(6).reduce((a, [, n]) => a + n, 0)] as [string, number]] : subs;
    const razones = conteo(tks.map((t) => t.razonSocial));
    const escalados = tks.filter((t) => t.escalado).length;
    return {
      total: tks.length, cumple, conSla: conSla.length, cerrados, abiertos: tks.length - cerrados, csat,
      csatTop: conteo(csat.map((t) => t.csat))[0]?.[0] ?? "",
      medPrimera: mediana(tks.map((t) => t.primeraH).filter((x): x is number => x !== null)),
      medResol: mediana(tks.map((t) => t.resolucionH).filter((x): x is number => x !== null)),
      tipos, motivos, razones, escalados, topMotivo: subs[0],
    };
  }, [tks]);

  const paginas = Math.max(1, Math.ceil(tks.length / 13));
  const slides: Slide[] = useMemo(() => {
    if (!datos) return [];
    const base: Slide[] = [
      { key: "portada", tipo: "portada", titulo: "Portada" }, { key: "resumen", tipo: "resumen", titulo: "Resumen" },
      { key: "tipos", tipo: "tipos", titulo: "Tipo de incidente" }, { key: "motivos", tipo: "motivos", titulo: "Motivos de contacto" },
      { key: "hallazgos", tipo: "hallazgos", titulo: "Hallazgos" }, { key: "anexo", tipo: "anexo", titulo: "Separador del anexo" },
      ...Array.from({ length: tks.length ? paginas : 0 }, (_, i) => ({ key: `detalle-${i}`, tipo: "detalle" as const, titulo: `Detalle ${i + 1} de ${paginas}`, pagina: i })),
      { key: "cierre", tipo: "cierre", titulo: "Cierre" },
    ];
    return base.filter((s) => !eliminadas.has(s.key));
  }, [datos, tks.length, paginas, eliminadas]);

  const resumenTexto = datos ? [
    `${cliente} · ${per}: ${m.total} tickets.`,
    `SLA de primera respuesta: ${m.cumple} de ${m.conSla} (${pct(m.cumple, m.conSla)}%).`,
    `Cerrados ${m.cerrados} · abiertos ${m.abiertos} · encuestas CSAT ${m.csat.length}.`,
    `Mediana de primera respuesta ${tiempo(m.medPrimera)} · mediana de resolución ${tiempo(m.medResol)} (horas hábiles).`,
    m.topMotivo ? `Motivo principal: ${m.topMotivo[0]} (${m.topMotivo[1]}).` : "",
  ].filter(Boolean) : [];

  /* ---------- Descargar PDF: se imprime el deck tal como se ve (sin lo oculto) ---------- */
  function pdf() {
    if (!deck.current) return;
    const w = window.open("", "_blank");
    if (!w) { setAviso("Tu navegador bloqueó la ventana. Permite ventanas emergentes para descargar el PDF."); return; }
    const html = [...deck.current.querySelectorAll<HTMLElement>(".inf-slide:not(.inf-off)")].map((n) => n.outerHTML).join("");
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Informe de gestión · ${cliente} · ${per}</title><style>${CSS_PRINT(location.origin)}</style></head><body>${html.replace(/contenteditable="true"/g, "")}<script>document.fonts.ready.then(()=>setTimeout(()=>print(),300))<\/script></body></html>`);
    w.document.close();
    setAviso("Se abrió la vista para imprimir: elige «Guardar como PDF» (diseño horizontal).");
  }
  function correo() {
    const body = `Hola, equipo de ${cliente}:\n\nLes compartimos el informe de gestión de soporte de ${per}.\n\n${resumenTexto.map((x) => `• ${x}`).join("\n")}\n\nAdjuntamos el informe en PDF con el detalle. ¿Revisamos juntos los próximos pasos?\n\nSaludos,`;
    window.open(outlookWebUrl({ subject: `Informe de gestión de soporte · ${cliente} · ${per}`, text: body, html: "" }, [], []), "_blank", "noopener,noreferrer");
    setAviso("Abrimos Outlook con el asunto y el resumen. Descarga el PDF y adjúntalo antes de enviar.");
  }

  const toggle = (set: Set<string>, k: string) => { const n = new Set(set); if (n.has(k)) n.delete(k); else n.add(k); return n; };
  const ed = editar ? { contentEditable: true, suppressContentEditableWarning: true } : {};

  return (
    <>
      <section className="card inf-bar">
        <div className="inf-acc"><span className="inf-lbl">Empresa (Zoho CRM)</span><AccountPicker initial="" value={cuenta} onChange={(a) => { setCuenta(a); setDatos(null); }} /></div>
        <label className="am-f">Desde<input className="f" type="date" value={desde} max={hasta} onChange={(e) => setRango([e.target.value, hasta])} /></label>
        <label className="am-f">Hasta<input className="f" type="date" value={hasta} min={desde} onChange={(e) => setRango([desde, e.target.value])} /></label>
        <div className="inf-rapidos">
          {[["Mes anterior", mesAnterior()], ["Este mes", [iso(new Date(new Date().getFullYear(), new Date().getMonth(), 1)), iso(new Date())]], ["Últimos 90 días", [iso(new Date(Date.now() - 89 * 864e5)), iso(new Date())]]].map(([l, r]) => (
            <button key={l as string} type="button" className="tk-chip sm" onClick={() => setRango(r as [string, string])}>{l as string}</button>
          ))}
        </div>
        <button className="btn btn-primary" disabled={!cuenta || cargando} onClick={generar}>{cargando ? "Generando informe…" : "Generar informe"}</button>
      </section>

      {cargando && <div className="card ud-card"><div className="ud-empty">Buscando los tickets de {cuenta?.name} en Zoho Desk y sus tiempos de respuesta. Puede tardar hasta un minuto.</div></div>}
      {err && <div className="notice err" style={{ marginBottom: 14 }}>{err.msg} {err.activar && <a href={err.activar} target="_blank" rel="noopener">Conectar Zoho Desk</a>}</div>}

      {datos && (
        <>
          <section className="card inf-sum">
            <div>
              <h3>Resumen</h3>
              <ul>{resumenTexto.map((x) => <li key={x}>{x}</li>)}</ul>
              {datos.avisos.length > 0 && <><h4>Para revisar antes de enviar</h4><ul className="inf-avisos">{datos.avisos.map((x) => <li key={x}>{x}</li>)}</ul></>}
            </div>
            <div className="inf-actions">
              <label className="check"><input type="checkbox" checked={editar} onChange={(e) => setEditar(e.target.checked)} /> Editar textos en la vista previa</label>
              <button className="btn btn-secondary" onClick={pdf} disabled={!tks.length}>Descargar PDF</button>
              <button className="btn btn-primary" onClick={correo} disabled={!tks.length}>Enviar por correo</button>
              {aviso && <div className="notice ok" role="status">{aviso}</div>}
            </div>
          </section>

          {!datos.tickets.length ? <div className="card ud-card"><div className="ud-empty">No hay tickets de {cliente} en ese rango de fechas.</div></div> : (
            <div className="inf-layout">
              <aside className="card inf-side">
                <b>Diapositivas</b>
                {slides.map((s) => (
                  <div key={s.key} className={`inf-sl${ocultas.has(s.key) ? " off" : ""}`}>
                    <a href={`#sl-${s.key}`}>{s.titulo}</a>
                    <button type="button" title={ocultas.has(s.key) ? "Mostrar" : "Ocultar"} onClick={() => setOcultas((o) => toggle(o, s.key))}>{ocultas.has(s.key) ? "Mostrar" : "Ocultar"}</button>
                    {!["portada", "cierre"].includes(s.tipo) && <button type="button" title="Eliminar" onClick={() => setEliminadas((e) => toggle(e, s.key))}>✕</button>}
                  </div>
                ))}
                {eliminadas.size > 0 && <button type="button" className="link-btn small" onClick={() => setEliminadas(new Set())}>Restaurar eliminadas</button>}
                <b style={{ marginTop: 12 }}>Tickets ({tks.length} de {datos.tickets.length})</b>
                <small className="muted">Quita los que no quieras incluir: los números se recalculan.</small>
                <div className="inf-tklist">
                  {datos.tickets.map((t) => (
                    <label key={t.id}><input type="checkbox" checked={!fuera.has(t.id)} onChange={() => setFuera((f) => toggle(f, t.id))} /> #{t.numero} <span className="muted">{t.asunto.slice(0, 40)}</span></label>
                  ))}
                </div>
              </aside>

              <div className="inf-deck" ref={deck}>
                {slides.map((s) => (
                  <section key={s.key} id={`sl-${s.key}`} className={`inf-slide inf-${s.tipo}${ocultas.has(s.key) ? " inf-off" : ""}`}>
                    {s.tipo === "portada" && (<>
                      <img className="inf-logo" src="/brand/logo-full-white.svg" alt="GeoVictoria" />
                      <div className="inf-cover"><div className="inf-eyebrow" {...ed}>Informe de gestión de soporte</div><h1 {...ed}>{cliente} · {per}</h1>
                        <div className="inf-chips"><span {...ed}>{m.total} tickets</span><span {...ed}>Período: {fechaCorta(datos.desde + "T12:00:00Z")} – {fechaCorta(datos.hasta + "T12:00:00Z")}</span><span {...ed}>Fuente: Zoho Desk</span></div></div>
                    </>)}
                    {s.tipo === "resumen" && (<>
                      <Cab t="Resumen del período" sub={`${cliente} · ${per}`} ed={ed} />
                      <div className="inf-cards4">
                        <Card n={String(m.total)} l="Tickets atendidos" ed={ed} />
                        <Card n={`${pct(m.cumple, m.conSla)}%`} l={`SLA de primera respuesta cumplido · ${m.cumple} de ${m.conSla}`} ed={ed} />
                        <Card n={`${m.cerrados} / ${m.abiertos}`} l="Cerrados / abiertos" ed={ed} />
                        <Card n={String(m.csat.length)} l={`Encuestas CSAT respondidas${m.csatTop ? ` · más frecuente: ${m.csatTop}` : ""}`} ed={ed} />
                      </div>
                      <div className="inf-cards2">
                        <Card n={tiempo(m.medPrimera)} l="Mediana de primera respuesta (horas hábiles)" ed={ed} blue />
                        <Card n={tiempo(m.medResol)} l="Mediana de resolución (horas hábiles)" ed={ed} blue />
                      </div>
                      {m.razones.length > 1 && <p className="inf-note" {...ed}>Razones sociales: {m.razones.map(([r, n]) => `${r} (${n})`).join(" · ")}</p>}
                    </>)}
                    {s.tipo === "tipos" && (<><Cab t="Tipo de incidente" sub="Tickets por tipología" ed={ed} /><Barras datos={m.tipos} total={m.total} /></>)}
                    {s.tipo === "motivos" && (<><Cab t="Motivos de contacto" sub="Tickets por subcategoría (principales 6)" ed={ed} /><Barras datos={m.motivos} total={m.total} azul /></>)}
                    {s.tipo === "hallazgos" && (<>
                      <Cab t="Hallazgos" sub="Lo que muestran los datos del período" ed={ed} />
                      <div className="inf-hall">
                        <div {...ed}><b>Tiempo de respuesta</b><p>Se cumplió el SLA de primera respuesta en {m.cumple} de {m.conSla} tickets ({pct(m.cumple, m.conSla)}%). La mediana de primera respuesta fue de {tiempo(m.medPrimera)}.</p></div>
                        <div {...ed}><b>Motivo principal</b><p>{m.topMotivo ? `«${m.topMotivo[0]}» concentró ${m.topMotivo[1]} de ${m.total} tickets (${pct(m.topMotivo[1], m.total)}%).` : "No hay subcategorías registradas."}</p></div>
                        <div {...ed}><b>Escalamientos</b><p>{m.escalados ? `${m.escalados} ticket${m.escalados === 1 ? "" : "s"} requirieron escalamiento a otra área (${pct(m.escalados, m.total)}%).` : "Ningún ticket requirió escalamiento a otra área."}</p></div>
                        <div {...ed}><b>Tickets abiertos</b><p>{m.abiertos ? `Al cierre del informe quedan ${m.abiertos} ticket${m.abiertos === 1 ? "" : "s"} abierto${m.abiertos === 1 ? "" : "s"}; los seguimos de cerca.` : "Todos los tickets del período quedaron cerrados."}</p></div>
                      </div>
                    </>)}
                    {s.tipo === "anexo" && (<><img className="inf-logo" src="/brand/logo-full-white.svg" alt="GeoVictoria" /><div className="inf-cover"><div className="inf-eyebrow">Anexo</div><h1 {...ed}>Detalle de los {m.total} tickets</h1></div></>)}
                    {s.tipo === "detalle" && (<>
                      <Cab t="Detalle de tickets" sub={`${s.titulo} · del más reciente al más antiguo · Canal: medio por el que llegó (Desk no informa el correo del contacto)`} ed={ed} />
                      <Tabla filas={tks.slice((s.pagina ?? 0) * 13, (s.pagina ?? 0) * 13 + 13)} />
                    </>)}
                    {s.tipo === "cierre" && (<>
                      <img className="inf-logo" src="/brand/logo-full-color.svg" alt="GeoVictoria" />
                      <div className="inf-cover"><h1 {...ed}>¿Revisamos juntos los próximos pasos?</h1><p {...ed}>Gracias por confiar en GeoVictoria.</p></div>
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

type Ed = { contentEditable?: boolean; suppressContentEditableWarning?: boolean };
function Cab({ t, sub, ed }: { t: string; sub: string; ed: Ed }) { return <div className="inf-cab"><h2 {...ed}>{t}</h2><p {...ed}>{sub}</p></div>; }
function Card({ n, l, ed, blue }: { n: string; l: string; ed: Ed; blue?: boolean }) { return <div className={`inf-card${blue ? " b" : ""}`}><b {...ed}>{n}</b><span {...ed}>{l}</span></div>; }
function Barras({ datos, total, azul }: { datos: [string, number][]; total: number; azul?: boolean }) {
  const max = Math.max(1, ...datos.map(([, n]) => n));
  return (
    <div className="inf-bars">
      {datos.map(([k, n]) => (
        <div key={k} className="inf-bar-row"><span className="inf-bar-k">{k}</span>
          <span className="inf-bar-t"><i style={{ width: `${Math.max(2, (n / max) * 100)}%`, background: azul ? "#00aff2" : "#ffbb00" }} /></span>
          <span className="inf-bar-v"><b>{n}</b> · {pct(n, total)}%</span></div>
      ))}
    </div>
  );
}
function Tabla({ filas }: { filas: TicketInforme[] }) {
  return (
    <table className="inf-tab"><thead><tr><th>N° ticket</th><th>Asunto</th><th>Canal</th><th>Fecha</th><th>1ª resp.</th><th>Resolución</th><th>SLA</th><th>Status</th></tr></thead>
      <tbody>{filas.map((t) => (
        <tr key={t.id}><td>{t.numero}</td><td>{[t.tipologia, t.categoria, t.subcategoria].filter((x, i) => x && !(i > 0 && t.tipologia === "Sin tipología")).join(" - ")}</td><td>{t.canal}</td><td>{fechaCorta(t.creado)}</td>
          <td>{tiempo(t.primeraH)}</td><td>{t.abierto ? "—" : tiempo(t.resolucionH)}</td>
          <td className={t.slaCumple === false ? "no" : t.slaCumple ? "si" : ""}>{t.slaCumple === null ? "—" : t.slaCumple ? "Cumple" : "No cumple"}</td><td>{t.abierto ? "Abierto" : "Cerrado"}</td></tr>
      ))}</tbody></table>
  );
}

/** Estilos para imprimir el deck (una diapositiva por página, 16:9). */
const CSS_PRINT = (o: string) => `
@font-face{font-family:"BR Sonoma";src:url(${o}/fonts/BRSonoma-SemiBold.otf);font-weight:600}
@font-face{font-family:"Nunito";src:url(${o}/fonts/Nunito-Regular.ttf);font-weight:400}
@font-face{font-family:"Nunito";src:url(${o}/fonts/Nunito-Bold.ttf);font-weight:700}
@page{size:1280px 720px;margin:0}html,body{margin:0;padding:0}
${SLIDE_CSS.replace(/url\(\//g, `url(${o}/`).replace(/src="\//g, `src="${o}/`)}
.inf-slide{page-break-after:always;break-after:page;margin:0!important;box-shadow:none!important;border-radius:0!important}
img{max-width:none}`;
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
.inf-hall b{font-family:"BR Sonoma",Nunito,sans-serif;font-weight:600;font-size:22px;color:#4e4e4e}.inf-hall p{margin:8px 0 0;font-size:18px;line-height:1.45}
.inf-tab{width:100%;border-collapse:collapse;font-size:13.5px}
.inf-tab th{background:#00aff2;color:#fff;text-align:left;padding:7px 9px;font-weight:700}
.inf-tab td{padding:6px 9px;border-bottom:1px solid #e6e8ec;vertical-align:top}.inf-tab tr:nth-child(even) td{background:#f7f8fa}
.inf-tab td.si{color:#1f8a4c;font-weight:700}.inf-tab td.no{color:#c0392b;font-weight:700}
.inf-cierre .inf-logo{height:48px}.inf-cierre h1{font-size:50px;color:#4e4e4e}.inf-cierre p{font-size:22px;color:#646464;margin-top:12px}
.inf-sello{position:absolute;right:64px;bottom:52px;font-family:"BR Sonoma",Nunito,sans-serif;font-weight:600;font-size:34px;background:#fff;border-radius:999px;padding:12px 28px;box-shadow:0 6px 20px rgba(0,0,0,.12)}
.inf-mini{position:absolute;right:56px;bottom:26px;height:22px;opacity:.9}
`;
