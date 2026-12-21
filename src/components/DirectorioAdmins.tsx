"use client";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Carga, ContactoDir, EstadoDir } from "@/lib/actualizador/directorio";
import type { Columns, SheetData } from "write-excel-file";

const ORG = "685875245";
const ESTADOS: EstadoDir[] = ["Nuevo", "Actualizado", "Sin cambios", "Con novedad"];
const CLASE: Record<EstadoDir, string> = { Nuevo: "nuevo", Actualizado: "act", "Sin cambios": "igual", "Con novedad": "nov" };
const fecha = (s: string) => new Date(s).toLocaleString("es-CO", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const nh = (x: unknown) => String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const COLS: Record<string, string[]> = {
  gvId: ["idempresa", "idgv", "idgeovictoria", "id"], empresa: ["empresa", "razonsocial", "cliente", "cuenta"],
  nit: ["identificadorempresa", "nit", "rut", "identificacion", "documento"], nombre: ["nombre", "nombres", "nombrecontacto"],
  apellido: ["apellido", "apellidos"], correo: ["emailcorporativo", "email", "correo", "correoelectronico"],
  telefono: ["telefono", "celular", "movil", "phone"], cargo: ["contactrol", "rol", "cargo"],
};
type FilaLista = { fila: number; gvId: string; empresa: string; nit: string; nombre: string; correo: string; telefono: string; cargo: string };
/** Lee la lista de administradores (encabezados como id_empresa, empresa, identificador_empresa, nombre, apellido, email_corporativo, telefono, Contact Rol). */
function leerLista(rows: unknown[][]): FilaLista[] | null {
  for (let h = 0; h < Math.min(rows.length, 10); h++) {
    const cab = rows[h].map(nh); const idx: Record<string, number> = {};
    for (const [k, al] of Object.entries(COLS)) { const i = cab.findIndex((c) => al.includes(c)); if (i >= 0) idx[k] = i; }
    if (idx.nit === undefined || (idx.correo === undefined && idx.nombre === undefined)) continue;
    const v = (r: unknown[], k: string) => (idx[k] === undefined ? "" : String(r[idx[k]] ?? "").trim());
    return rows.slice(h + 1).map((r, i) => ({
      fila: h + i + 2, gvId: v(r, "gvId"), empresa: v(r, "empresa"), nit: v(r, "nit"),
      nombre: [v(r, "nombre"), v(r, "apellido")].filter(Boolean).join(" ").replace(/\s+/g, " "), correo: v(r, "correo").toLowerCase(), telefono: v(r, "telefono"), cargo: v(r, "cargo"),
    })).filter((f) => f.nit || f.correo || f.nombre);
  }
  return null;
}


export function DirectorioAdmins() {
  const [data, setData] = useState<{ contactos: ContactoDir[]; cargas: Carga[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<"todos" | EstadoDir>("todos");
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);
  const [vista, setVista] = useState<"contactos" | "cargas">("contactos");
  const [max, setMax] = useState(200);
  const [carga, setCarga] = useState<{ archivo: string; hecho: number; total: number; enlazados: number; novedades: number; fin?: boolean; error?: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const recargar = () => fetch("/api/actualizador/directorio", { cache: "no-store" })
    .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error ?? "No pudimos cargar el directorio."); setData(d); })
    .catch((e) => setErr(e.message));
  useEffect(() => { recargar(); }, []);

  /** Carga una lista de administradores ya actualizados en el CRM: enlaza cada uno con su cuenta por NIT. */
  async function cargarLista(f: File) {
    setCarga({ archivo: f.name, hecho: 0, total: 0, enlazados: 0, novedades: 0 });
    try {
      if (!/\.xlsx$/i.test(f.name)) throw new Error("Sube el archivo en formato .xlsx.");
      const { readSheet } = await import("read-excel-file/browser");
      const filas = leerLista((await readSheet(f)) as unknown[][]);
      if (!filas) throw new Error("No encontramos las columnas. El archivo debe tener al menos NIT (identificador_empresa) y correo o nombre.");
      if (!filas.length) throw new Error("El archivo no tiene filas con datos.");
      if (filas.length > 10000) throw new Error("Sube hasta 10.000 filas por archivo.");
      const cargaId = `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      let enl = 0, nov = 0;
      setCarga({ archivo: f.name, hecho: 0, total: filas.length, enlazados: 0, novedades: 0 });
      for (let i = 0; i < filas.length; i += 200) {
        const r = await fetch("/api/actualizador/directorio/lista", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cargaId, archivo: f.name.slice(0, 200), filas: filas.slice(i, i + 200) }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? `Error ${r.status} en las filas ${i + 2} a ${Math.min(i + 201, filas.length + 1)}.`);
        enl += d.resumen?.enlazados ?? 0; nov += d.resumen?.novedades ?? 0;
        setCarga({ archivo: f.name, hecho: Math.min(i + 200, filas.length), total: filas.length, enlazados: enl, novedades: nov });
      }
      setCarga({ archivo: f.name, hecho: filas.length, total: filas.length, enlazados: enl, novedades: nov, fin: true });
      await recargar();
    } catch (e) { setCarga((c) => ({ ...(c ?? { archivo: f.name, hecho: 0, total: 0, enlazados: 0, novedades: 0 }), error: (e as Error).message })); }
  }

  const cuenta = useMemo(() => {
    const c: Record<string, number> = { todos: data?.contactos.length ?? 0 };
    ESTADOS.forEach((e) => { c[e] = data?.contactos.filter((x) => x.estado === e).length ?? 0; });
    return c;
  }, [data]);

  // Tipo de cliente de cada cuenta, desde Zoho CRM (SMB, Enterprise o Sin tipo).
  const [tipos, setTipos] = useState<Record<string, string> | null>(null);
  const [tipoErr, setTipoErr] = useState("");
  useEffect(() => {
    const ids = [...new Set((data?.contactos ?? []).map((c) => c.cuentaId).filter((x): x is string => !!x))];
    if (!ids.length) { setTipos({}); return; }
    let vivo = true;
    fetch("/api/actualizador/directorio/tipos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: ids.slice(0, 3000) }) })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!vivo) return; if (r.ok) setTipos(j.tipos ?? {}); else { setTipos({}); setTipoErr(j.error ?? "No pudimos leer el tipo de cliente en Zoho CRM."); } })
      .catch(() => { if (vivo) { setTipos({}); setTipoErr("No pudimos leer el tipo de cliente en Zoho CRM."); } });
    return () => { vivo = false; };
  }, [data]);
  const tipoDe = (c: ContactoDir) => {
    const t = c.cuentaId && tipos ? sinTildes(tipos[c.cuentaId] ?? "") : "";
    return t.includes("enterprise") ? "Enterprise" : t.includes("smb") ? "SMB" : "Sin tipo";
  };
  const [fContacto, setFContacto] = useState("");
  const [fEmpresa, setFEmpresa] = useState("");
  const [fTipo, setFTipo] = useState("");
  const [fCarga, setFCarga] = useState("");
  const archivos = useMemo(() => [...new Set((data?.contactos ?? []).map((c) => c.archivo).filter(Boolean))].sort(), [data]);

  const lista = useMemo(() => {
    const t = sinTildes(q.trim()), fc = sinTildes(fContacto.trim()), fe = sinTildes(fEmpresa.trim());
    const hoy = Date.now();
    const enRango = (iso: string) => {
      if (!fCarga) return true;
      const d = Date.parse(iso);
      if (fCarga === "7d") return hoy - d <= 7 * 864e5;
      if (fCarga === "30d") return hoy - d <= 30 * 864e5;
      if (fCarga === "90d") return hoy - d <= 90 * 864e5;
      return true;
    };
    return (data?.contactos ?? []).filter((c) => (filtro === "todos" || c.estado === filtro)
      && (!t || sinTildes([c.nombre, c.correo, c.telefono, c.cargo, c.cuenta, c.razon, c.nit].join(" ")).includes(t))
      && (!fc || sinTildes([c.nombre, c.correo, c.telefono, c.cargo].join(" ")).includes(fc))
      && (!fe || sinTildes([c.cuenta, c.razon, c.nit, c.gvId].join(" ")).includes(fe))
      && (!fTipo || tipoDe(c) === fTipo)
      && (fCarga.startsWith("a:") ? c.archivo === fCarga.slice(2) : enRango(c.actualizadoAt)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, filtro, q, fContacto, fEmpresa, fTipo, fCarga, tipos]);
  useEffect(() => { setMax(200); }, [filtro, q, fContacto, fEmpresa, fTipo, fCarga]);
  const hayFiltros = !!(q || fContacto || fEmpresa || fTipo || fCarga || filtro !== "todos");

  /** Excel (.xlsx) con los contactos que se ven con el filtro actual y, en otra hoja, el historial de cargas de cada uno. */
  async function exportar() {
    const { default: writeXlsxFile } = await import("write-excel-file");
    const cab = (t: string[]) => t.map((value) => ({ value, fontWeight: "bold" as const, backgroundColor: "#00AFF2", color: "#FFFFFF" }));
    const v = (x: unknown) => ({ value: String(x ?? "") });
    const dt = (x: string) => { const d = x ? new Date(x) : null; return d && !isNaN(+d) ? { value: d, type: Date, format: "dd/mm/yyyy hh:mm" } : { value: "" }; };
    const contactos = [
      cab(["Contacto", "Correo", "Teléfono", "Cargo", "Empresa (Excel)", "NIT", "ID GV", "Cuenta en Zoho CRM", "Tipo de cliente", "Enlazado al CRM", "Estado", "Detalle", "Última carga", "Cargado por", "Archivo", "N.º de cargas"]),
      ...lista.map((c) => [v(c.nombre), v(c.correo), v(c.telefono), v(c.cargo), v(c.razon), v(c.nit), v(c.gvId), v(c.cuenta), v(tipoDe(c)), v(c.contactoId ? "Sí" : "No"), v(c.estado), v(c.detalle), dt(c.actualizadoAt), v(c.actualizadoPor), v(c.archivo), { value: c.historial.length, type: Number }]),
    ];
    const historial = [
      cab(["Contacto", "Correo", "Empresa", "Fecha", "Estado", "Detalle", "Archivo", "Fila", "Cargado por"]),
      ...lista.flatMap((c) => c.historial.map((e) => [v(c.nombre), v(c.correo), v(c.cuenta || c.razon), dt(e.at), v(e.estado), v(e.detalle), v(e.archivo), { value: e.fila, type: Number }, v(e.por)])),
    ];
    const hoy = new Date().toISOString().slice(0, 10);
    const ancho = (xs: number[]): Columns => xs.map((width) => ({ width }));
    await writeXlsxFile([contactos, historial] as unknown as SheetData[], {
      fileName: `Directorio de administradores - ${hoy}.xlsx`, sheets: ["Contactos", "Historial de cargas"],
      columns: [ancho([28, 32, 16, 24, 34, 14, 10, 34, 14, 10, 14, 40, 17, 22, 30, 10]), ancho([28, 32, 34, 17, 14, 44, 30, 8, 22])], stickyRowsCount: 1,
    });
  }

  if (err) return <div className="notice err" role="alert">{err}</div>;
  if (!data) return <div className="card ud-card"><span className="muted">Cargando el directorio…</span></div>;

  return (
    <>
      <div className="ud-subhead">
        <div><p>Todos los contactos cargados con el Actualizador de datos o con una lista de administradores, con su estado, su cuenta en Zoho CRM y el historial de cada carga.</p></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary btn-sm" disabled={!!carga && !carga.fin && !carga.error} onClick={() => input.current?.click()}>Cargar lista de administradores</button>
          <input ref={input} type="file" accept=".xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) cargarLista(f); e.target.value = ""; }} />
          <div className="ud-filtros" role="tablist" aria-label="Vista" style={{ margin: 0 }}>
            <button type="button" role="tab" aria-selected={vista === "contactos"} className={vista === "contactos" ? "on" : ""} onClick={() => setVista("contactos")}>Contactos</button>
            <button type="button" role="tab" aria-selected={vista === "cargas"} className={vista === "cargas" ? "on" : ""} onClick={() => setVista("cargas")}>Historial de cargas {data.cargas.length}</button>
          </div>
          {vista === "contactos" && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { exportar().catch(() => alert("No pudimos crear el Excel. Intenta de nuevo.")); }} disabled={!lista.length}>Descargar Excel</button>}
        </div>
      </div>

      {carga && (
        <div className={`notice ${carga.error ? "err" : carga.fin ? "ok" : ""}`} role="status" style={{ marginBottom: 14 }}>
          {carga.error ? <>No se completó la carga de <b>{carga.archivo}</b>: {carga.error}{carga.hecho ? ` (${carga.hecho} de ${carga.total} filas ya quedaron en el directorio).` : ""}</>
            : carga.fin ? <>Listo: <b>{carga.total}</b> administradores de <b>{carga.archivo}</b> en el directorio. <b>{carga.enlazados}</b> enlazados con su cuenta y contacto en Zoho CRM; <b>{carga.novedades}</b> con novedad (revísalos con el filtro «Con novedad»).</>
            : <>Buscando en Zoho CRM por NIT… {carga.hecho} de {carga.total || "…"} filas.<div className="ud-bar" style={{ marginTop: 8 }}><i style={{ width: `${carga.total ? Math.round((carga.hecho / carga.total) * 100) : 5}%` }} /></div></>}
        </div>
      )}

      {vista === "cargas" ? (
        <section className="card ud-card">
          {data.cargas.length ? (
            <div className="ud-table-wrap"><table className="ud-table">
              <thead><tr><th>Fecha</th><th>Archivo</th><th>Cargado por</th><th>Filas</th><th>Nuevos</th><th>Actualizados</th><th>Sin cambios</th><th>Con novedad</th></tr></thead>
              <tbody>{data.cargas.map((c) => (
                <tr key={c.id}><td>{fecha(c.at)}</td><td>{c.archivo}</td><td>{c.por}</td><td>{c.total}</td>
                  <td><span className="dir-badge nuevo">{c.nuevos}</span></td><td><span className="dir-badge act">{c.actualizados}</span></td>
                  <td><span className="dir-badge igual">{c.sinCambios}</span></td><td><span className="dir-badge nov">{c.novedades}</span></td></tr>
              ))}</tbody>
            </table></div>
          ) : <div className="ud-empty">Todavía no hay cargas. Sube tu primer Excel en Actualizador de datos.</div>}
        </section>
      ) : (
        <section className="card ud-card">
          <div className="dir-tools">
            <input className="dir-search" type="search" placeholder="Buscar por nombre, correo, teléfono o empresa" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar contacto" />
            <div className="ud-filtros" role="tablist" aria-label="Filtrar por estado" style={{ margin: 0 }}>
              {(["todos", ...ESTADOS] as const).map((k) => (
                <button key={k} type="button" role="tab" aria-selected={filtro === k} className={filtro === k ? "on" : ""} onClick={() => setFiltro(k)}>{k === "todos" ? "Todos" : k} {cuenta[k]}</button>
              ))}
            </div>
          </div>
          <div className="dir-filtros" aria-label="Filtros">
            <label><span>Contacto</span><input className="input" type="search" placeholder="Nombre, correo o teléfono" value={fContacto} onChange={(e) => setFContacto(e.target.value)} /></label>
            <label><span>Empresa</span><input className="input" type="search" placeholder="Nombre, NIT o ID GV" value={fEmpresa} onChange={(e) => setFEmpresa(e.target.value)} /></label>
            <label><span>Tipo de cliente</span><select className="input" value={fTipo} onChange={(e) => setFTipo(e.target.value)}><option value="">Todos</option><option>SMB</option><option>Enterprise</option><option>Sin tipo</option></select></label>
            <label><span>Estado</span><select className="input" value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}><option value="todos">Todos</option>{ESTADOS.map((k) => <option key={k} value={k}>{k}</option>)}</select></label>
            <label><span>Última carga</span><select className="input" value={fCarga} onChange={(e) => setFCarga(e.target.value)}>
              <option value="">Cualquier fecha</option><option value="7d">Últimos 7 días</option><option value="30d">Últimos 30 días</option><option value="90d">Últimos 90 días</option>
              {archivos.length > 0 && <optgroup label="Por archivo">{archivos.map((a) => <option key={a} value={`a:${a}`}>{a}</option>)}</optgroup>}</select></label>
            {hayFiltros && <button type="button" className="link-btn" onClick={() => { setQ(""); setFContacto(""); setFEmpresa(""); setFTipo(""); setFCarga(""); setFiltro("todos"); }}>Limpiar filtros</button>}
          </div>
          <div className="ud-sub dir-n">{lista.length} contacto{lista.length === 1 ? "" : "s"}{tipos === null ? " · leyendo el tipo de cliente en Zoho CRM…" : tipoErr ? ` · ${tipoErr}` : ""}</div>
          {lista.length ? (
            <div className="ud-table-wrap"><table className="ud-table">
              <thead><tr><th>Contacto</th><th>Empresa</th><th>Tipo de cliente</th><th>Estado</th><th>Última carga</th><th></th></tr></thead>
              <tbody>{lista.slice(0, max).map((c) => (
                <Fragment key={c.key}>
                  <tr>
                    <td><b>{c.nombre || "Sin nombre"}</b>
                      <div className="ud-sub">{[c.correo, c.telefono, c.cargo].filter(Boolean).join(" · ")}</div>
                      {c.contactoId && <a className="ud-sub" href={`https://crm.zoho.com/crm/org${ORG}/tab/Contacts/${c.contactoId}`} target="_blank" rel="noreferrer">Ver en Zoho CRM</a>}</td>
                    <td>{c.cuentaId ? <a className="ud-acc" href={`https://crm.zoho.com/crm/org${ORG}/tab/Accounts/${c.cuentaId}`} target="_blank" rel="noreferrer">{c.cuenta || c.razon}</a> : <span>{c.razon || "—"}</span>}
                      {(c.nit || c.gvId) && <div className="ud-sub">{[c.nit && `NIT ${c.nit}`, c.gvId && `ID GV ${c.gvId}`].filter(Boolean).join(" · ")}</div>}</td>
                    <td>{tipos === null ? <span className="ud-sub">…</span> : <span className={`dir-tipo ${tipoDe(c) === "SMB" ? "smb" : tipoDe(c) === "Enterprise" ? "ent" : "sin"}`}>{tipoDe(c)}</span>}</td>
                    <td><span className={`dir-badge ${CLASE[c.estado]}`}>{c.estado}</span><div className="ud-sub">{c.detalle}</div></td>
                    <td><div>{fecha(c.actualizadoAt)}</div><div className="ud-sub">{c.actualizadoPor} · {c.archivo}</div></td>
                    <td><button type="button" className="btn btn-secondary btn-sm" onClick={() => setAbierto(abierto === c.key ? null : c.key)} aria-expanded={abierto === c.key}>Historial {c.historial.length}</button></td>
                  </tr>
                  {abierto === c.key && (
                    <tr className="dir-hist"><td colSpan={6}>
                      <ol>{c.historial.map((h, i) => (
                        <li key={i}><span className={`dir-badge ${CLASE[h.estado]}`}>{h.estado}</span> <b>{fecha(h.at)}</b> · {h.por} · {h.archivo} (fila {h.fila}) <span className="ud-sub">— {h.detalle}</span></li>
                      ))}</ol>
                    </td></tr>
                  )}
                </Fragment>
              ))}</tbody>
            </table>
            {lista.length > max && <div style={{ textAlign: "center", padding: 12 }}><button type="button" className="btn btn-secondary btn-sm" onClick={() => setMax(max + 300)}>Ver más ({lista.length - max} restantes)</button></div>}
            </div>
          ) : <div className="ud-empty">{data.contactos.length ? "No hay contactos con ese filtro." : "Todavía no hay contactos. Sube tu primer Excel en Actualizador de datos."}</div>}
        </section>
      )}
    </>
  );
}
