"use client";
import { useEffect, useState } from "react";
import { COLUMNAS, facturacionDe, simDe, type InformeRelojes } from "@/lib/dispositivos/reporte";

type R = { serie: string; nombre: string; direccion: string; ultima: string; estado: "Online" | "Offline"; grupos: string; modelo?: string; tipo?: string; facial?: string; acceso?: string; firmware?: string; razon?: string; dias?: number | null };
type C = { id: number; empresa: string; nit: string; pais: string; at: string; relojes: R[] };

const hoyLargo = () => new Date().toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "long", year: "numeric" });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const plural = (n: number, a: string, b: string) => `${n} ${n === 1 ? a : b}`;

/** Consolidado de equipos: en arriendo, sin arriendo y con SIM en arriendo. */
export function consolidar(rs: { nombre: string }[]) {
  const arr = rs.filter((r) => facturacionDe(r.nombre) === "Arriendo").length;
  const sim = rs.filter((r) => simDe(r.nombre) === "Sí").length;
  return [{ label: "Equipos en arriendo", valor: String(arr) }, { label: "Equipos sin arriendo", valor: String(rs.length - arr) }, { label: "Equipos con SIM en arriendo", valor: String(sim) }, { label: "Total de equipos", valor: String(rs.length) }];
}

/** Borrador inicial del informe a partir de lo que trajo el portal. Todo queda editable. */
export function borrador(c: C, filtro = ""): InformeRelojes {
  const rs = c.relojes;
  const on = rs.filter((r) => r.estado === "Online");
  const lejos = rs.filter((r) => (r.dias ?? 0) > 30);
  const medio = rs.filter((r) => r.estado === "Offline" && (r.dias ?? 0) <= 30);
  const nom = (r: R) => `${r.nombre || "Sin nombre"} (${r.serie}${r.dias != null ? `, ${plural(r.dias, "día", "días")} sin conexión` : ""})`;
  const hall = [
    `- ${plural(on.length, "reloj se conectó", "relojes se conectaron")} en las últimas 24 horas.`,
    medio.length ? `- ${plural(medio.length, "reloj lleva", "relojes llevan")} entre 1 y 30 días sin conectarse: ${medio.map(nom).join("; ")}.` : "",
    lejos.length ? `- ${plural(lejos.length, "reloj lleva", "relojes llevan")} más de 30 días sin conectarse: ${lejos.map(nom).join("; ")}.` : "",
  ].filter(Boolean).join("\n");
  const rec = rs.length === on.length
    ? "- Todos los relojes están reportando. Seguiremos monitoreando su conexión."
    : ["- Revisar que los relojes sin conexión tengan energía y señal (datos móviles o wifi) en el sitio donde están instalados.",
       lejos.length ? "- Confirmar si los relojes con más de 30 días sin conexión siguen en uso; si no, podemos darlos de baja para que el monitor refleje la operación real." : "",
       "- Si necesitan apoyo técnico, podemos coordinar una revisión con nuestro equipo de Soporte."].filter(Boolean).join("\n");
  return {
    titulo: "Informe de relojes control", empresa: c.empresa,
    detalle: [c.nit ? `NIT ${c.nit}` : "", c.pais].filter(Boolean).join(" · "), fecha: hoyLargo(),
    intro: `Este informe resume el estado de ${rs.length === 1 ? "1 reloj control" : `los ${rs.length} relojes control`}${filtro ? ` ${filtro}` : ""} de ${c.empresa} registrados en GeoVictoria, según el Monitor de relojes del Portal Clients.`,
    hallazgos: hall, recomendaciones: rec,
    cierre: "Quedamos atentos para acompañarlos en la revisión.\nEquipo de Customer Success · GeoVictoria",
    kpis: [{ label: "Relojes registrados", valor: String(rs.length) }, { label: "Conectados (24 h)", valor: String(on.length) }, { label: "Sin conexión", valor: String(rs.length - on.length) }, { label: "Más de 30 días sin conexión", valor: String(lejos.length) }],
    consolidado: consolidar(rs),
    columnas: COLUMNAS.map((x) => ({ ...x })),
    filas: rs.map((r, i) => ({
      n: String(i + 1), serie: r.serie, nombre: r.nombre, facturacion: facturacionDe(r.nombre), sim: simDe(r.nombre), modelo: r.modelo ?? "", tipo: (r.tipo ?? "").toUpperCase() === "GPRS" ? "Datos móviles (GPRS)" : r.tipo ?? "",
      ultima: r.ultima, dias: r.dias == null ? "" : String(r.dias), estado: r.estado === "Online" ? "Conectado" : "Sin conexión", grupos: r.grupos,
      direccion: r.direccion, facial: r.facial ?? "", acceso: r.acceso ?? "", firmware: r.firmware ?? "", razon: r.razon ?? "",
    })),
  };
}

/** HTML de impresión con la marca (para «Guardar como PDF»). */
function htmlPdf(d: InformeRelojes, origin: string) {
  const F = "font-family:Nunito,Arial,sans-serif";
  const cols = d.columnas.filter((c) => c.on);
  const txt = (t: string) => {
    const ls = t.split("\n").filter((l) => l.trim());
    const out: string[] = []; let ul: string[] = [];
    const flush = () => { if (ul.length) { out.push(`<ul>${ul.join("")}</ul>`); ul = []; } };
    for (const l of ls) { if (/^\s*[-•]/.test(l)) ul.push(`<li>${esc(l.replace(/^\s*[-•]\s*/, ""))}</li>`); else { flush(); out.push(`<p>${esc(l)}</p>`); } }
    flush(); return out.join("");
  };
  const h = (t: string) => `<h2>${esc(t)}</h2>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(d.titulo)} · ${esc(d.empresa)}</title><style>
@font-face{font-family:Nunito;src:url(${origin}/fonts/Nunito-Regular.ttf)}@font-face{font-family:Nunito;font-weight:700;src:url(${origin}/fonts/Nunito-Bold.ttf)}
@page{size:A4 landscape;margin:14mm 14mm 16mm}body{margin:0;${F};color:#646464;font-size:10pt;line-height:1.45}
.cab{display:flex;justify-content:space-between;align-items:center;border-bottom:4px solid #ffbb00;padding-bottom:10px;margin-bottom:14px}.cab img{height:34px}.cab .t{text-align:right}
.cab h1{margin:0;font-size:17pt;color:#4e4e4e}.cab b{color:#4e4e4e}.cab small{color:#8a8f96}
h2{color:#00aff2;font-size:9.5pt;text-transform:uppercase;letter-spacing:.04em;margin:18px 0 6px}p{margin:0 0 6px}ul{margin:0 0 6px;padding-left:18px}
.k{display:flex;gap:10px;margin:12px 0}.k div{flex:1;border:1px solid #dfe2e7;border-top:4px solid #ffbb00;border-radius:6px;padding:8px 12px}.k b{display:block;font-size:18pt;color:#4e4e4e}.k span{font-size:8.5pt;color:#8a8f96}
table{border-collapse:collapse;width:100%;font-size:8.5pt}th{background:#00aff2;color:#fff;text-align:left;padding:5px 6px;border:1px solid #00aff2}td{border:1px solid #dfe2e7;padding:4px 6px;vertical-align:top}tr:nth-child(even) td{background:#f5fbfe}tr{break-inside:avoid}thead{display:table-header-group}
.pie{margin-top:18px;text-align:center;font-size:8pt;color:#8a8f96}.pie b:nth-child(1){color:#646464}.pie b:nth-child(2){color:#00aff2}.pie b:nth-child(3){color:#ffbb00}
</style></head><body>
<div class="cab"><img src="${origin}/brand/logo-full-color.svg" alt="GeoVictoria"><div class="t"><h1>${esc(d.titulo)}</h1><b>${esc(d.empresa)}</b><br><small>${esc([d.detalle, d.fecha].filter(Boolean).join(" · "))}</small></div></div>
${txt(d.intro)}
${d.kpis.length ? `<div class="k">${d.kpis.map((k) => `<div><b>${esc(k.valor)}</b><span>${esc(k.label)}</span></div>`).join("")}</div>` : ""}
${d.consolidado?.length ? h("Consolidado de equipos") + `<table style="width:auto;min-width:320px"><tbody>${d.consolidado.map((k) => `<tr><td>${esc(k.label)}</td><td style="text-align:right;font-weight:700;min-width:70px">${esc(k.valor)}</td></tr>`).join("")}</tbody></table>` : ""}
${d.hallazgos.trim() ? h("Lo que encontramos") + txt(d.hallazgos) : ""}
${cols.length ? h("Detalle de relojes") + `<table><thead><tr>${cols.map((c) => `<th>${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${d.filas.map((f) => `<tr>${cols.map((c) => `<td>${esc(f[c.k] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table>` : ""}
${d.recomendaciones.trim() ? h("Recomendaciones") + txt(d.recomendaciones) : ""}
${d.cierre.trim() ? `<div style="margin-top:14px">${txt(d.cierre)}</div>` : ""}
<div class="pie">GeoVictoria · Customer Success &nbsp; <b>#Yo</b><b>Te</b><b>Ayudo</b></div>
<script>document.fonts.ready.then(()=>setTimeout(()=>window.print(),400))<\/script></body></html>`;
}

/** Editor del informe: todo el texto, los indicadores, las columnas y cada celda se pueden cambiar antes de exportar. */
export function InformeRelojesEditor({ consulta, filtro = "", onClose }: { consulta: C; filtro?: string; onClose: () => void }) {
  const clave = `gv-informe-relojes:${consulta.id}:${consulta.at}:${filtro}`;
  const [d, setD] = useState<InformeRelojes>(() => {
    try { const g = localStorage.getItem(clave); if (g) return JSON.parse(g) as InformeRelojes; } catch { /* sin almacenamiento */ }
    return borrador(consulta, filtro);
  });
  const [aviso, setAviso] = useState("");
  const [bajando, setBajando] = useState(false);
  useEffect(() => { try { localStorage.setItem(clave, JSON.stringify(d)); } catch { /* sin almacenamiento */ } }, [d, clave]);
  const set = <K extends keyof InformeRelojes>(k: K, v: InformeRelojes[K]) => setD((x) => ({ ...x, [k]: v }));
  const cols = d.columnas.filter((c) => c.on);
  const celda = (i: number, k: string, v: string) => setD((x) => ({ ...x, filas: x.filas.map((f, j) => (j === i ? { ...f, [k]: v } : f)) }));

  async function word() {
    setBajando(true); setAviso("");
    try {
      const r = await fetch("/api/dispositivos/word", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) });
      if (!r.ok) throw new Error();
      const b = await r.blob(); const a = document.createElement("a");
      a.href = URL.createObjectURL(b); a.download = `Informe de relojes - ${d.empresa}.docx`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch { setAviso("No pudimos crear el Word. Intenta de nuevo."); }
    setBajando(false);
  }
  function pdf() {
    const w = window.open("", "_blank");
    if (!w) { setAviso("Tu navegador bloqueó la ventana. Permite las ventanas emergentes para descargar el PDF."); return; }
    w.document.write(htmlPdf(d, location.origin)); w.document.close();
    setAviso("Se abrió la vista para imprimir: elige «Guardar como PDF».");
  }
  const area = (k: "intro" | "hallazgos" | "recomendaciones" | "cierre", filas = 3) => (
    <textarea className="ir-txt" rows={Math.max(filas, d[k].split("\n").length + 1)} value={d[k]} onChange={(e) => set(k, e.target.value)} />
  );

  return (
    <section className="card ud-card ir">
      <div className="ir-bar">
        <div><b>Informe con marca GeoVictoria</b>{filtro && <div className="ud-sub">Incluye solo los relojes {filtro} (según los filtros de la tabla).</div>}<div className="ud-sub">Haz clic en cualquier texto, indicador o celda para cambiarlo. Los cambios se guardan en este navegador.</div></div>
        <div className="ir-acc">
          <button type="button" className="btn btn-primary btn-sm" onClick={word} disabled={bajando}>{bajando ? "Creando Word…" : "Descargar Word"}</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={pdf}>Descargar PDF</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { if (confirm("¿Volver al borrador original? Se pierden tus cambios.")) setD(borrador(consulta, filtro)); }}>Restablecer</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cerrar</button>
        </div>
      </div>
      {aviso && <div className="notice ok" role="status">{aviso}</div>}
      <details className="ir-cols"><summary>Columnas de la tabla ({cols.length})</summary>
        <div>{d.columnas.map((c, i) => (
          <label key={c.k}><input type="checkbox" checked={c.on} onChange={(e) => set("columnas", d.columnas.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))} />
            <input className="ir-in" value={c.label} onChange={(e) => set("columnas", d.columnas.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /></label>
        ))}</div>
      </details>

      <div className="ir-hoja">
        <div className="ir-cab">
          <img src="/brand/logo-full-color.svg" alt="GeoVictoria" />
          <div className="ir-t">
            <input className="ir-in ir-h1" value={d.titulo} onChange={(e) => set("titulo", e.target.value)} aria-label="Título" />
            <input className="ir-in ir-emp" value={d.empresa} onChange={(e) => set("empresa", e.target.value)} aria-label="Empresa" />
            <div className="ir-sub"><input className="ir-in" value={d.detalle} onChange={(e) => set("detalle", e.target.value)} aria-label="Detalle" /><input className="ir-in" value={d.fecha} onChange={(e) => set("fecha", e.target.value)} aria-label="Fecha" /></div>
          </div>
        </div>
        {area("intro", 2)}
        <div className="ir-k">{d.kpis.map((k, i) => (
          <div key={i}>
            <input className="ir-in ir-kv" value={k.valor} onChange={(e) => set("kpis", d.kpis.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} />
            <input className="ir-in ir-kl" value={k.label} onChange={(e) => set("kpis", d.kpis.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <button type="button" className="ir-x" title="Quitar indicador" onClick={() => set("kpis", d.kpis.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}{d.kpis.length < 6 && <button type="button" className="ir-mas" onClick={() => set("kpis", [...d.kpis, { label: "Nuevo indicador", valor: "0" }])}>+ Indicador</button>}</div>
        <h4>Consolidado de equipos</h4>
        <table className="ir-tabla ir-cons"><tbody>{(d.consolidado ?? []).map((k, i) => (
          <tr key={i}><td><input className="ir-in" value={k.label} onChange={(e) => set("consolidado", (d.consolidado ?? []).map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /></td>
            <td style={{ width: 110 }}><input className="ir-in" style={{ fontWeight: 700, textAlign: "right" }} value={k.valor} onChange={(e) => set("consolidado", (d.consolidado ?? []).map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} /></td>
            <td style={{ width: 30 }}><button type="button" className="ir-x" title="Quitar fila" onClick={() => set("consolidado", (d.consolidado ?? []).filter((_, j) => j !== i))}>×</button></td></tr>
        ))}</tbody></table>
        <h4>Lo que encontramos</h4>{area("hallazgos")}
        <h4>Detalle de relojes</h4>
        <div className="ud-table-wrap"><table className="ir-tabla">
          <thead><tr>{cols.map((c) => <th key={c.k}>{c.label}</th>)}<th aria-label="Acciones" /></tr></thead>
          <tbody>{d.filas.map((f, i) => (
            <tr key={i}>{cols.map((c) => <td key={c.k}><textarea className="ir-cel" rows={1} value={f[c.k] ?? ""} onChange={(e) => celda(i, c.k, e.target.value)} /></td>)}
              <td><button type="button" className="ir-x" title="Quitar fila" onClick={() => set("filas", d.filas.filter((_, j) => j !== i))}>×</button></td></tr>
          ))}</tbody>
        </table></div>
        <button type="button" className="ir-mas" onClick={() => set("filas", [...d.filas, { n: String(d.filas.length + 1) }])}>+ Fila</button>
        <h4>Recomendaciones</h4>{area("recomendaciones")}
        {area("cierre", 2)}
        <div className="ir-pie">GeoVictoria · Customer Success <b>#Yo</b><b>Te</b><b>Ayudo</b></div>
      </div>
    </section>
  );
}
