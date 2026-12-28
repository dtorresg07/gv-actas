"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Columns, SheetData } from "write-excel-file";

type Reloj = { serie: string; nombre: string; direccion: string; ultima: string; estado: "Online" | "Offline"; grupos: string };
type Consulta = { id: number; empresa: string; nit: string; pais: string; at: string; relojes: Reloj[]; por?: string; guardado?: string };
type Resumen = Omit<Consulta, "relojes"> & { total: number; online: number };
const PORTAL = "https://clients.geovictoria.com/";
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
        <div className="dsp-row">
          <label className="dsp-f"><span>Empresa</span><input className="input" type="search" placeholder="Nombre de la empresa o ID GeoVictoria" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && buscarEnPortal()} /></label>
          <button type="button" className="btn btn-primary" onClick={buscarEnPortal} disabled={!q.trim()}>Buscar en el Portal Clients ↗</button>
        </div>
        <ol className="dsp-pasos">
          <li>Pulsa <b>Buscar en el Portal Clients</b>: se abre el portal con tu usuario de GeoVictoria (si te pide, entra con tu cuenta de Microsoft).</li>
          <li>En el portal, haz clic en el marcador <b>Relojes GV</b> de tu barra de favoritos: busca la empresa, entra al Monitor de Relojes y lista los seriales y nombres.</li>
          <li>Pulsa <b>Enviar a la app</b> y los relojes aparecen aquí, guardados para todo el equipo.</li>
        </ol>
        <div className="dsp-instalar">
          <span>¿Primera vez? Arrastra este botón a tu barra de favoritos (Ctrl+Shift+B la muestra):</span>
          {/* eslint-disable-next-line jsx-a11y/anchor-is-valid */}
          <a ref={marcador} className="dsp-marcador" onClick={(e) => { e.preventDefault(); setAviso("Arrástralo a la barra de favoritos y úsalo dentro del Portal Clients."); }}>📟 Relojes GV</a>
        </div>
        {aviso && <div className="notice ok" role="status" style={{ marginTop: 10 }}>{aviso}</div>}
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
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { excel().catch(() => alert("No pudimos crear el Excel.")); }} disabled={!relojes.length}>Descargar Excel</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.open(`${PORTAL}#gvq=${sel.id}`, "gvportal")}>Actualizar desde el portal ↗</button>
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
    </>
  );
}
