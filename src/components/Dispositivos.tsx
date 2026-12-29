"use client";
import { InformeRelojesEditor } from "./InformeRelojesEditor";
import { facturacionDe, simDe } from "@/lib/dispositivos/reporte";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Columns, SheetData } from "write-excel-file";

type Reloj = { serie: string; nombre: string; direccion: string; ultima: string; estado: "Online" | "Offline"; grupos: string; modelo?: string; tipo?: string; facial?: string; acceso?: string; firmware?: string; zona?: string; razon?: string; dias?: number | null };
type Consulta = { id: number; empresa: string; nit: string; pais: string; at: string; relojes: Reloj[]; por?: string; guardado?: string };
type Resumen = Omit<Consulta, "relojes"> & { total: number; online: number };
const PORTAL = "https://clients.geovictoria.com/";
/** ID numérico estable para guardar la consulta cuando el Excel no trae el ID GeoVictoria (se arma con el NIT o el nombre). */
const idDe = (t: string) => { let h = 7; for (const c of t) h = (h * 31 + c.charCodeAt(0)) % 2147483000; return h + 1; };
const fecha = (s?: string) => { const d = s ? new Date(s) : null; return d && !isNaN(+d) ? d.toLocaleString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : ""; };
const sinT = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function Dispositivos() {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<Resumen[]>([]);
  const [sel, setSel] = useState<Consulta | null>(null);
  const [aviso, setAviso] = useState("");
  const [fEst, setFEst] = useState("");
  const [fTxt, setFTxt] = useState("");
  const [fFac, setFFac] = useState("");
  const [fSim, setFSim] = useState("");
  const [informe, setInforme] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [arrastre, setArrastre] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);

  /** Lee el Excel «Monitor de relojes» que la persona descargó del portal y arma el reporte. */
  async function adjuntar(f: File | undefined) {
    if (!f) return;
    setAviso(""); setInforme(false);
    if (!/\.xlsx$/i.test(f.name)) { setAviso("Adjunta el archivo Excel (.xlsx) que descargaste del Monitor de relojes."); return; }
    setLeyendo(true);
    try {
      const { leerXlsx, relojesDelInforme } = await import("@/lib/dispositivos/informe");
      const inf = relojesDelInforme(leerXlsx(new Uint8Array(await f.arrayBuffer())));
      if (!inf.relojes.length) throw new Error("vacio");
      const empresa = inf.empresa || f.name.replace(/\.xlsx$/i, "");
      const d: Consulta = { id: idDe(inf.nit || empresa), empresa, nit: inf.nit, pais: "", at: new Date().toISOString(), relojes: inf.relojes };
      setSel(d); setInforme(true);
      const g = await fetch("/api/dispositivos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) }).catch(() => null);
      setAviso(g?.ok ? `Listo: ${d.relojes.length} ${d.relojes.length === 1 ? "reloj" : "relojes"} de ${d.empresa}. Abajo tienes el reporte para editar.` : "Armamos el reporte, pero no pudimos guardar la consulta.");
      cargarLista();
    } catch { setAviso("Ese archivo no parece el Excel del Monitor de relojes. Descárgalo desde Reportes › Revisión › Monitor de relojes y vuelve a adjuntarlo."); }
    setLeyendo(false);
    if (archivo.current) archivo.current.value = "";
  }

  const cargarLista = () => fetch("/api/dispositivos", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => j && setLista(j.consultas ?? [])).catch(() => {});
  const abrir = (id: number) => fetch(`/api/dispositivos?id=${id}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => j && setSel(j)).catch(() => {});

  useEffect(() => { cargarLista(); }, []);

  const relojes = useMemo(() => (sel?.relojes ?? []).filter((r) => (!fEst || r.estado === fEst)
    && (!fFac || (fFac === "Arriendo") === (facturacionDe(r.nombre) === "Arriendo"))
    && (!fSim || simDe(r.nombre) === fSim)
    && (!fTxt || sinT(`${r.serie} ${r.nombre} ${r.direccion} ${r.grupos}`).includes(sinT(fTxt)))), [sel, fEst, fFac, fSim, fTxt]);
  const filtrando = !!(fEst || fFac || fSim || fTxt);
  const guardadas = useMemo(() => lista.filter((c) => !q.trim() || sinT(`${c.empresa} ${c.id} ${c.nit}`).includes(sinT(q.trim()))), [lista, q]);

  async function excel() {
    if (!sel) return;
    const { default: writeXlsxFile } = await import("write-excel-file");
    const cab = ["N.º", "Número de serie", "Nombre del reloj", "Tipo de facturación", "SIM", "Estado", "Última conexión", "Dirección", "Grupos"].map((value) => ({ value, fontWeight: "bold" as const, backgroundColor: "#00AFF2", color: "#FFFFFF" }));
    const filas = relojes.map((r, i) => [{ value: i + 1, type: Number }, ...[r.serie, r.nombre, facturacionDe(r.nombre), simDe(r.nombre), r.estado, r.ultima, r.direccion, r.grupos].map((v) => ({ value: v }))]);
    const columns: Columns = [6, 20, 30, 18, 8, 10, 20, 30, 60].map((width) => ({ width }));
    await writeXlsxFile([cab, ...filas] as unknown as SheetData, { fileName: `Relojes - ${sel.empresa} (ID ${sel.id}).xlsx`, columns, stickyRowsCount: 1, sheet: "Relojes" });
  }

  return (
    <>
      <section className="card ud-card dsp-buscar">
        <div className="dsp-subir">
          <div>
            <b>Crea el reporte de relojes de un cliente</b>
            <ol className="dsp-pasos">
              <li>Entra al <a href={PORTAL} target="_blank" rel="noreferrer">Portal Clients ↗</a> con tu cuenta y busca la empresa.</li>
              <li>Ve a <b>Reportes › Revisión › Monitor de relojes</b> y descarga el Excel.</li>
              <li>Adjúntalo aquí: la app arma el reporte con la marca GeoVictoria para que lo edites y lo descargues en Word o PDF.</li>
            </ol>
          </div>
          <label className={`dsp-drop${arrastre ? " on" : ""}`} onDragOver={(e) => { e.preventDefault(); setArrastre(true); }} onDragLeave={() => setArrastre(false)} onDrop={(e) => { e.preventDefault(); setArrastre(false); adjuntar(e.dataTransfer.files[0]); }}>
            <input ref={archivo} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => adjuntar(e.target.files?.[0])} />
            <span className="dsp-drop-i">📎</span>
            <b>{leyendo ? "Leyendo el Excel…" : "Adjuntar Excel del Monitor de relojes"}</b>
            <small>Arrástralo aquí o haz clic para elegirlo (.xlsx)</small>
          </label>
        </div>
        {aviso && <div className="notice ok" role="status" style={{ marginTop: 10 }}>{aviso}</div>}
      </section>

      <div className="dsp-grid">
        <aside className="card ud-card dsp-hist">
          <b>Empresas consultadas</b>
          <input className="input" type="search" placeholder="Filtrar por empresa o NIT" value={q} onChange={(e) => setQ(e.target.value)} />
          {guardadas.length ? guardadas.map((c) => (
            <button type="button" key={c.id} className={`dsp-it${sel?.id === c.id ? " on" : ""}`} onClick={() => abrir(c.id)}>
              <span><b>{c.empresa}</b>{c.nit && <small>NIT {c.nit}</small>}<small>{c.total} relojes · {c.online} online · {fecha(c.guardado)}{c.por ? ` · ${c.por}` : ""}</small></span>
            </button>
          )) : <div className="ud-sub">Todavía no hay consultas{q ? " con ese nombre" : ""}.</div>}
        </aside>
        <section className="card ud-card">
          {!sel ? <div className="ud-empty">Adjunta el Excel de una empresa o elige una ya consultada para ver sus relojes y su reporte.</div> : (
            <>
              <div className="dsp-head">
                <div><h3>{sel.empresa}</h3><div className="ud-sub">{sel.nit ? `NIT ${sel.nit} · ` : ""}cargado {fecha(sel.at)}</div></div>
                <div className="dsp-k"><span><b>{sel.relojes.length}</b> relojes</span><span className="on"><b>{sel.relojes.filter((r) => r.estado === "Online").length}</b> online</span><span className="off"><b>{sel.relojes.filter((r) => r.estado === "Offline").length}</b> offline</span></div>
              </div>
              {(() => {
                const t = sel.relojes; const arr = t.filter((r) => facturacionDe(r.nombre) === "Arriendo").length; const sim = t.filter((r) => simDe(r.nombre) === "Sí").length;
                const chip = (on: boolean, n: number, txt: string, fn: () => void) => <button type="button" className={`dsp-cons-i${on ? " on" : ""}`} onClick={fn}><b>{n}</b><span>{txt}</span></button>;
                return (<div className="dsp-cons"><span className="ud-sub">Consolidado de equipos</span>
                  {chip(fFac === "Arriendo", arr, "En arriendo", () => { setFFac(fFac === "Arriendo" ? "" : "Arriendo"); setFSim(""); })}
                  {chip(fFac === "Otro", t.length - arr, "Sin arriendo", () => { setFFac(fFac === "Otro" ? "" : "Otro"); setFSim(""); })}
                  {chip(fSim === "Sí", sim, "Con SIM en arriendo", () => { setFSim(fSim === "Sí" ? "" : "Sí"); setFFac(""); })}
                </div>);
              })()}
              <div className="dsp-row" style={{ margin: "12px 0" }}>
                <input className="input" type="search" placeholder="Filtrar por serie, nombre, dirección o grupo" value={fTxt} onChange={(e) => setFTxt(e.target.value)} />
                <select className="input" value={fEst} onChange={(e) => setFEst(e.target.value)} style={{ maxWidth: 160 }}><option value="">Todos</option><option>Online</option><option>Offline</option></select>
                <select className="input" value={fFac} onChange={(e) => setFFac(e.target.value)} style={{ maxWidth: 190 }} aria-label="Tipo de facturación"><option value="">Facturación: todos</option><option value="Arriendo">Arriendo</option><option value="Otro">Sin arriendo</option></select>
                <select className="input" value={fSim} onChange={(e) => setFSim(e.target.value)} style={{ maxWidth: 150 }} aria-label="SIM"><option value="">SIM: todos</option><option value="Sí">Con SIM</option><option value="No">Sin SIM</option></select>
                {filtrando && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setFEst(""); setFFac(""); setFSim(""); setFTxt(""); }}>✕ Limpiar filtros</button>}
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setInforme(true)} disabled={!sel.relojes.length}>Generar informe</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { excel().catch(() => alert("No pudimos crear el Excel.")); }} disabled={!relojes.length}>Descargar Excel</button>
              </div>
              <div className="ud-table-wrap"><table className="ud-table">
                <thead><tr><th>N.º</th><th>Número de serie</th><th>Nombre del reloj</th><th>Tipo de facturación</th><th>SIM</th><th>Estado</th><th>Última conexión</th><th>Grupos</th></tr></thead>
                <tbody>{relojes.map((r, i) => (
                  <tr key={r.serie + i}><td>{i + 1}</td><td><b>{r.serie}</b></td><td>{r.nombre}{r.direccion && <div className="ud-sub">{r.direccion}</div>}</td>
                    <td>{facturacionDe(r.nombre) === "Arriendo" ? <span className="ing-res ok">Arriendo</span> : "—"}</td><td>{simDe(r.nombre)}</td>
                    <td><span className={`ing-res ${r.estado === "Online" ? "ok" : "sin"}`}>{r.estado}</span></td><td>{r.ultima}</td><td className="ud-sub" title={r.grupos}>{r.grupos.length > 90 ? r.grupos.slice(0, 90) + "…" : r.grupos}</td></tr>
                ))}</tbody>
              </table></div>
            </>
          )}
        </section>
      </div>
      {sel && informe && (() => {
        const filtro = [fEst && (fEst === "Online" ? "conectados" : "sin conexión"), fFac && (fFac === "Arriendo" ? "en arriendo" : "sin arriendo"), fSim && (fSim === "Sí" ? "con SIM en arriendo" : "sin SIM"), fTxt && `que coinciden con «${fTxt}»`].filter(Boolean).join(", ");
        return <InformeRelojesEditor key={`${sel.id}-${sel.at}-${filtro}`} consulta={{ ...sel, relojes }} filtro={filtro} onClose={() => setInforme(false)} />;
      })()}
    </>
  );
}
