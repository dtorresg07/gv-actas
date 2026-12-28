"use client";
import { InformeRelojesEditor } from "./InformeRelojesEditor";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import type { Columns, SheetData } from "write-excel-file";

type Reloj = { serie: string; nombre: string; direccion: string; ultima: string; estado: "Online" | "Offline"; grupos: string; modelo?: string; tipo?: string; facial?: string; acceso?: string; firmware?: string; zona?: string; razon?: string; dias?: number | null };
type Consulta = { id: number; empresa: string; nit: string; pais: string; at: string; relojes: Reloj[]; por?: string; guardado?: string };
type Resumen = Omit<Consulta, "relojes"> & { total: number; online: number };
const PORTAL = "https://clients.geovictoria.com/";
/** ID fijo de la extensión "GeoVictoria · Relojes por cliente". */
const EXT = "blkiodlphflfahmpecbkcppejngdckfk";
type Empresa = { ID_EMPRESA: number; NOMBRE_EMPRESA: string; IDENTIFICADOR_EXTERNO?: string; PAIS_EMPRESA?: string; ESTADO_EMPRESA?: string };
type Resp = { ok?: boolean; logueado?: boolean; empresas?: Empresa[]; html?: string; xlsx?: string; version?: string; error?: string };
declare global { interface Window { chrome?: { runtime?: { sendMessage: (id: string, msg: unknown, cb: (r: Resp | undefined) => void) => void; lastError?: unknown } } } }
function ext(msg: unknown): Promise<Resp | null> {
  return new Promise((ok) => {
    const rt = window.chrome?.runtime;
    if (!rt?.sendMessage) return ok(null);
    try { rt.sendMessage(EXT, msg, (r) => { void window.chrome?.runtime?.lastError; ok(r ?? null); }); } catch { ok(null); }
    setTimeout(() => ok(null), 20000);
  });
}
/** Lee la tabla del Monitor de Relojes (mismo formato del portal). */
function leerMonitor(html: string): Reloj[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const t = doc.getElementById("tabla_relojes");
  if (!t) return [];
  return Array.from(t.querySelectorAll("tbody tr")).map((tr) => {
    const td = tr.querySelectorAll("td");
    const f = td[4]?.cloneNode(true) as HTMLElement | undefined; f?.querySelectorAll(".hidden").forEach((h) => h.remove());
    const color = (td[4]?.getAttribute("style") || "").toLowerCase();
    const g = td[5]?.querySelector("[data-ellipsis]") ?? td[5];
    const grupos = (g?.getAttribute("data-ellipsis") || g?.textContent || "").split(",#,")[0].replace(/\s+/g, " ").replace(/\.\.\.$/, "").trim();
    return { serie: td[1]?.textContent?.trim() ?? "", nombre: td[2]?.textContent?.trim() ?? "", direccion: td[3]?.textContent?.trim() ?? "", ultima: f?.textContent?.replace(/\s+/g, " ").trim() ?? "", estado: /cc0011|red/.test(color) ? "Offline" : "Online", grupos } as Reloj;
  }).filter((r) => r.serie || r.nombre);
}
const fecha = (s?: string) => { const d = s ? new Date(s) : null; return d && !isNaN(+d) ? d.toLocaleString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : ""; };
const sinT = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function Dispositivos() {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<Resumen[]>([]);
  const [sel, setSel] = useState<Consulta | null>(null);
  const [aviso, setAviso] = useState("");
  const [fEst, setFEst] = useState("");
  const [fTxt, setFTxt] = useState("");
  const marcador = useRef<HTMLAnchorElement>(null);
  // Estado de la conexión con el Portal Clients (por la extensión).
  const [conn, setConn] = useState<"revisando" | "sin-ext" | "sin-sesion" | "lista">("revisando");
  const [esperandoLogin, setEsperandoLogin] = useState(false);
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [buscando, setBuscando] = useState("");
  const [informe, setInforme] = useState(false);
  const revisar = async () => {
    const p = await ext({ tipo: "ping" });
    if (!p?.ok) { setConn("sin-ext"); return false; }
    const s = await ext({ tipo: "sesion" });
    const ok = !!s?.logueado; setConn(ok ? "lista" : "sin-sesion"); return ok;
  };
  useEffect(() => { revisar(); }, []);
  // Mientras la persona entra al portal en la ventana emergente, se revisa cada 3 s.
  useEffect(() => {
    if (!esperandoLogin) return;
    const t = setInterval(async () => { if (await revisar()) { setEsperandoLogin(false); ext({ tipo: "cerrarLogin" }); } }, 3000);
    return () => clearInterval(t);
  }, [esperandoLogin]);
  const { data: sesion } = useSession();
  const [correo, setCorreo] = useState("");
  useEffect(() => { if (!correo && sesion?.user?.email) setCorreo(sesion.user.email); }, [sesion, correo]);
  const correoOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim());
  const entrarPortal = async () => { if (!correoOk) return; await ext({ tipo: "login", correo: correo.trim() }); setEsperandoLogin(true); };
  const ultimaBusqueda = useRef("");
  async function buscarPortal(silencioso = false) {
    const t = q.trim(); if (t.length < 2) return;
    ultimaBusqueda.current = t;
    if (!silencioso) setBuscando("Buscando en el Portal Clients…");
    setAviso("");
    const r = await ext({ tipo: "buscar", q: t });
    if (ultimaBusqueda.current !== t) return; // ya escribió otra cosa
    setBuscando("");
    if (!r?.ok) { setAviso(r?.error ?? "No pudimos hablar con la extensión."); return; }
    if (!r.logueado) { setConn("sin-sesion"); return; }
    // Siempre se muestran todas las coincidencias para elegir la correcta.
    setEmpresas(r.empresas ?? []);
  }
  // Mientras escribe, trae las opciones (espera 450 ms después de la última tecla).
  useEffect(() => {
    if (conn !== "lista") return;
    const t = q.trim();
    if (t.length < 3) { setEmpresas(null); return; }
    const h = setTimeout(() => buscarPortal(true), 450);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, conn]);
  async function traerRelojes(e: Empresa) {
    setEmpresas(null); setInforme(false); setBuscando(`Descargando el informe «Monitor de relojes» de ${e.NOMBRE_EMPRESA}…`);
    // Reportes › Revisión › Monitor de relojes (Excel). Si el portal no lo entrega, se lee la tabla del monitor.
    const x = await ext({ tipo: "informe", id: e.ID_EMPRESA });
    if (x?.ok && x.logueado === false) { setBuscando(""); setConn("sin-sesion"); return; }
    let relojes: Reloj[] = [];
    let nit = e.IDENTIFICADOR_EXTERNO ?? "";
    if (x?.xlsx) {
      try { const { leerXlsx, relojesDelInforme } = await import("@/lib/dispositivos/informe"); const inf = relojesDelInforme(leerXlsx(x.xlsx)); relojes = inf.relojes; nit = nit || inf.nit; } catch { relojes = []; }
    }
    if (!relojes.length) {
      const r = await ext({ tipo: "relojes", id: e.ID_EMPRESA });
      if (!r?.ok) { setBuscando(""); setAviso(r?.error ?? x?.error ?? "No pudimos leer el Monitor de relojes."); return; }
      if (!r.logueado || !r.html) { setBuscando(""); setConn("sin-sesion"); return; }
      relojes = leerMonitor(r.html);
    }
    setBuscando("");
    const d: Consulta = { id: e.ID_EMPRESA, empresa: e.NOMBRE_EMPRESA, nit, pais: e.PAIS_EMPRESA ?? "", at: new Date().toISOString(), relojes };
    setSel(d); setInforme(true);
    const g = await fetch("/api/dispositivos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) }).catch(() => null);
    setAviso(g?.ok ? `Listo: ${d.relojes.length} relojes de ${d.empresa}, guardados para el equipo.` : "Mostramos los relojes, pero no pudimos guardarlos.");
    cargarLista();
  }

  const cargarLista = () => fetch("/api/dispositivos", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => j && setLista(j.consultas ?? [])).catch(() => {});
  const abrir = (id: number) => fetch(`/api/dispositivos?id=${id}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => j && setSel(j)).catch(() => {});

  useEffect(() => {
    // El botón del marcador: carga el lector desde la app (así se actualiza sin reinstalarlo).
    const src = `${location.origin}/dispositivos/portal.js`;
    marcador.current?.setAttribute("href", `javascript:(function(){var s=document.createElement('script');s.src='${src}?t='+Date.now();document.body.appendChild(s);})();`);
    // Llegan datos del portal (#d=…): se guardan y se muestran.
    const m = location.hash.match(/#d=([A-Za-z0-9_-]+)/);
    if (m) {
      try {
        const b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
        const d = JSON.parse(decodeURIComponent(escape(atob(b64)))) as Consulta;
        history.replaceState(null, "", location.pathname);
        setSel(d);
        fetch("/api/dispositivos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) })
          .then((r) => { setAviso(r.ok ? `Listo: guardamos los ${d.relojes.length} relojes de ${d.empresa}.` : "Mostramos los relojes, pero no pudimos guardarlos."); cargarLista(); });
      } catch { setAviso("No pudimos leer los datos que llegaron del portal."); }
    }
    cargarLista();
  }, []);

  const buscarEnPortal = () => { if (q.trim()) window.open(`${PORTAL}#gvq=${encodeURIComponent(q.trim())}`, "gvportal"); };
  const relojes = useMemo(() => (sel?.relojes ?? []).filter((r) => (!fEst || r.estado === fEst) && (!fTxt || sinT(`${r.serie} ${r.nombre} ${r.direccion} ${r.grupos}`).includes(sinT(fTxt)))), [sel, fEst, fTxt]);
  const guardadas = useMemo(() => lista.filter((c) => !q.trim() || sinT(`${c.empresa} ${c.id} ${c.nit}`).includes(sinT(q.trim()))), [lista, q]);

  async function excel() {
    if (!sel) return;
    const { default: writeXlsxFile } = await import("write-excel-file");
    const cab = ["N.º", "Número de serie", "Nombre del reloj", "Estado", "Última conexión", "Dirección", "Grupos"].map((value) => ({ value, fontWeight: "bold" as const, backgroundColor: "#00AFF2", color: "#FFFFFF" }));
    const filas = relojes.map((r, i) => [{ value: i + 1, type: Number }, ...[r.serie, r.nombre, r.estado, r.ultima, r.direccion, r.grupos].map((v) => ({ value: v }))]);
    const columns: Columns = [6, 20, 30, 10, 20, 30, 60].map((width) => ({ width }));
    await writeXlsxFile([cab, ...filas] as unknown as SheetData, { fileName: `Relojes - ${sel.empresa} (ID ${sel.id}).xlsx`, columns, stickyRowsCount: 1, sheet: "Relojes" });
  }

  return (
    <>
      <section className="card ud-card dsp-buscar">
        {conn === "revisando" && <div className="ud-sub">Revisando la conexión con el Portal Clients…</div>}
        {conn === "sin-ext" && (
          <div className="dsp-setup">
            <b>Conecta la app con el Portal Clients (una sola vez)</b>
            <p className="ud-sub">Para traer los relojes con tu propio usuario, instala en Chrome la extensión <b>GeoVictoria · Relojes por cliente</b>:</p>
            <ol className="dsp-pasos">
              <li><a href="/dispositivos/relojes-gv.zip" download>Descarga la extensión</a> y descomprime el archivo en una carpeta que no vayas a borrar.</li>
              <li>Abre <b>chrome://extensions</b> en una pestaña nueva y activa <b>Modo de desarrollador</b> (arriba a la derecha).</li>
              <li>Pulsa <b>Cargar descomprimida</b> y elige la carpeta <b>relojes-gv</b>.</li>
              <li>Vuelve aquí y pulsa <b>Ya la instalé</b>.</li>
            </ol>
            <button type="button" className="btn btn-primary" onClick={() => { setConn("revisando"); revisar(); }}>Ya la instalé</button>
          </div>
        )}
        {conn === "sin-sesion" && (
          <div className="dsp-setup">
            <b>Ingresa al Portal Clients con tu correo</b>
            <p className="ud-sub">Escribe el correo con el que entras al Portal Clients. Se abre la página de ingreso del portal con tu correo ya escrito: solo pones tu contraseña y pulsas <b>Ingresar</b>. Cuando termines, la app se conecta sola.</p>
            <div className="dsp-row">
              <label className="dsp-f"><span>Correo</span><input className="input" type="email" autoComplete="email" placeholder="nombre@geovictoria.com" value={correo} onChange={(e) => setCorreo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && entrarPortal()} /></label>
              <button type="button" className="btn btn-primary" onClick={entrarPortal} disabled={!correoOk || esperandoLogin}>{esperandoLogin ? "Esperando que ingreses…" : "Ingresar con mi correo"}</button>
            </div>
            {esperandoLogin && <button type="button" className="link-btn" onClick={() => setEsperandoLogin(false)}>Cancelar</button>}
          </div>
        )}
        {conn === "lista" && (
          <>
            <div className="dsp-ok">● Conectada al Portal Clients con tu usuario</div>
            <div className="dsp-row">
              <label className="dsp-f"><span>Empresa</span><input className="input" type="search" placeholder="Nombre de la empresa o ID GeoVictoria" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && buscarPortal()} /></label>
              <button type="button" className="btn btn-primary" onClick={() => buscarPortal()} disabled={q.trim().length < 2 || !!buscando}>Buscar empresa</button>
            </div>
            {buscando && <div className="ud-sub" style={{ marginTop: 10 }}>{buscando}</div>}
            {empresas && !buscando && (
              <div className="dsp-res"><span className="ud-sub">{empresas.length ? `${empresas.length === 1 ? "1 empresa coincide" : `${empresas.length} empresas coinciden`} con «${q.trim()}». Elige la correcta:` : `No encontramos empresas con «${q.trim()}» en el Portal Clients.`}</span>
                {empresas.slice(0, 50).map((e) => (
                  <button key={e.ID_EMPRESA} type="button" className="dsp-it" onClick={() => traerRelojes(e)}>
                    <span><b>{e.NOMBRE_EMPRESA}</b><small>ID {e.ID_EMPRESA}{e.IDENTIFICADOR_EXTERNO ? ` · ${e.IDENTIFICADOR_EXTERNO}` : ""}{e.PAIS_EMPRESA ? ` · ${e.PAIS_EMPRESA}` : ""}{e.ESTADO_EMPRESA ? ` · ${e.ESTADO_EMPRESA}` : ""}</small></span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {aviso && <div className="notice ok" role="status" style={{ marginTop: 10 }}>{aviso}</div>}
        <details className="dsp-alt"><summary>¿No puedes instalar la extensión? Usa el favorito</summary>
          <ol className="dsp-pasos">
            <li>Arrastra este botón a tu barra de favoritos: {/* eslint-disable-next-line jsx-a11y/anchor-is-valid */}<a ref={marcador} className="dsp-marcador" onClick={(e) => e.preventDefault()}>📟 Relojes GV</a></li>
            <li>Escribe la empresa arriba y pulsa <button type="button" className="link-btn" onClick={buscarEnPortal} disabled={!q.trim()}>abrir el Portal Clients</button>; ahí haz clic en el favorito y luego en <b>Enviar a la app</b>.</li>
          </ol>
        </details>
      </section>

      <div className="dsp-grid">
        <aside className="card ud-card dsp-hist">
          <b>Empresas consultadas</b>
          {guardadas.length ? guardadas.map((c) => (
            <button type="button" key={c.id} className={`dsp-it${sel?.id === c.id ? " on" : ""}`} onClick={() => abrir(c.id)}>
              <span><b>{c.empresa}</b><small>ID {c.id}{c.nit ? ` · ${c.nit}` : ""}</small><small>{c.total} relojes · {c.online} online · {fecha(c.guardado)}{c.por ? ` · ${c.por}` : ""}</small></span>
            </button>
          )) : <div className="ud-sub">Todavía no hay consultas{q ? " con ese nombre" : ""}.</div>}
        </aside>
        <section className="card ud-card">
          {!sel ? <div className="ud-empty">Busca una empresa en el portal o elige una ya consultada para ver sus relojes.</div> : (
            <>
              <div className="dsp-head">
                <div><h3>{sel.empresa}</h3><div className="ud-sub">ID {sel.id}{sel.nit ? ` · NIT ${sel.nit}` : ""}{sel.pais ? ` · ${sel.pais}` : ""} · leído del portal {fecha(sel.at)}</div></div>
                <div className="dsp-k"><span><b>{sel.relojes.length}</b> relojes</span><span className="on"><b>{sel.relojes.filter((r) => r.estado === "Online").length}</b> online</span><span className="off"><b>{sel.relojes.filter((r) => r.estado === "Offline").length}</b> offline</span></div>
              </div>
              <div className="dsp-row" style={{ margin: "12px 0" }}>
                <input className="input" type="search" placeholder="Filtrar por serie, nombre, dirección o grupo" value={fTxt} onChange={(e) => setFTxt(e.target.value)} />
                <select className="input" value={fEst} onChange={(e) => setFEst(e.target.value)} style={{ maxWidth: 160 }}><option value="">Todos</option><option>Online</option><option>Offline</option></select>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setInforme(true)} disabled={!sel.relojes.length}>Generar informe</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { excel().catch(() => alert("No pudimos crear el Excel.")); }} disabled={!relojes.length}>Descargar Excel</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={conn !== "lista" || !!buscando} onClick={() => traerRelojes({ ID_EMPRESA: sel.id, NOMBRE_EMPRESA: sel.empresa, IDENTIFICADOR_EXTERNO: sel.nit, PAIS_EMPRESA: sel.pais })}>Actualizar desde el portal</button>
              </div>
              <div className="ud-table-wrap"><table className="ud-table">
                <thead><tr><th>N.º</th><th>Número de serie</th><th>Nombre del reloj</th><th>Estado</th><th>Última conexión</th><th>Grupos</th></tr></thead>
                <tbody>{relojes.map((r, i) => (
                  <tr key={r.serie + i}><td>{i + 1}</td><td><b>{r.serie}</b></td><td>{r.nombre}{r.direccion && <div className="ud-sub">{r.direccion}</div>}</td>
                    <td><span className={`ing-res ${r.estado === "Online" ? "ok" : "sin"}`}>{r.estado}</span></td><td>{r.ultima}</td><td className="ud-sub" title={r.grupos}>{r.grupos.length > 90 ? r.grupos.slice(0, 90) + "…" : r.grupos}</td></tr>
                ))}</tbody>
              </table></div>
            </>
          )}
        </section>
      </div>
      {sel && informe && <InformeRelojesEditor key={`${sel.id}-${sel.at}`} consulta={sel} onClose={() => setInforme(false)} />}
    </>
  );
}
