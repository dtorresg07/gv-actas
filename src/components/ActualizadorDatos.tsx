"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { buscarDuplicado, detectarColumnas, leerFilas, norm, problemas, textoPor, type Campo, type FilaContacto } from "@/lib/actualizador/columnas";
import { connectZoho, useConnections } from "./useConnections";

type CuentaMatch = { id: string; name: string; via: string };
type ContactoCRM = { id: string; nombre: string; correo: string; telefono: string; cuentaId?: string; cuenta?: string };
type Accion = "crear" | "actualizar" | "omitir";
type Item = FilaContacto & {
  errores: string[];
  cuentas?: CuentaMatch[]; cuentaId?: string | null; existente?: ContactoCRM | null;
  accion: Accion; motivo?: string;
  resultado?: { ok: boolean; id?: string; error?: string; duplicado?: boolean };
};

const ORG = "685875245";
const urlCuenta = (id: string) => `https://crm.zoho.com/crm/org${ORG}/tab/Accounts/${id}`;
const urlContacto = (id: string) => `https://crm.zoho.com/crm/org${ORG}/tab/Contacts/${id}`;
const ETQ: Record<Campo, string> = { razon: "Razón social", nit: "NIT", nombre: "Nombre", apellido: "Apellido", correo: "Correo", telefono: "Teléfono", cargo: "Cargo" };
const PLANTILLA = "Razón social;NIT;Nombre del contacto;Correo electrónico;Teléfono;Cargo\nCADENA COMERCIAL OXXO COLOMBIA;900236520;Ana Pérez Gómez;ana.perez@empresa.com;3001234567;Jefe de RR. HH.\n";

/** CSV sencillo (coma o punto y coma, con comillas). */
function leerCsv(t: string): string[][] {
  const sep = (t.split("\n")[0].match(/;/g)?.length ?? 0) >= (t.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
    if (ch === '"') q = true; else if (ch === sep) { row.push(cell); cell = ""; } else if (ch === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function descargar(nombre: string, texto: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8" }));
  a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function ActualizadorDatos() {
  const conn = useConnections();
  const [canWrite, setCanWrite] = useState<boolean | null>(null);
  const [archivo, setArchivo] = useState<string | null>(null);
  const [mapa, setMapa] = useState<Partial<Record<Campo, number>> | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [fase, setFase] = useState<"subir" | "revisando" | "revisado" | "guardando" | "listo">("subir");
  const [prog, setProg] = useState(0);
  const [filtro, setFiltro] = useState<"todos" | Accion | "problemas">("todos");
  const [drag, setDrag] = useState(false);
  const [registrado, setRegistrado] = useState<boolean | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { fetch("/api/zoho/status", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => setCanWrite(d ? !!d.canWrite : null)).catch(() => {}); }, [conn.zoho]);

  async function cargar(f: File) {
    setErr(null); setItems([]); setMapa(null); setFase("subir"); setRegistrado(null);
    if (f.size > 5 * 1024 * 1024) { setErr("El archivo pesa más de 5 MB. Divide la lista en varios archivos."); return; }
    try {
      let rows: unknown[][];
      if (/\.csv$/i.test(f.name)) rows = leerCsv(await f.text());
      else if (/\.xlsx$/i.test(f.name)) { const { readSheet } = await import("read-excel-file/browser"); rows = (await readSheet(f)) as unknown[][]; }
      else { setErr("Sube un archivo .xlsx o .csv. Si tienes un .xls antiguo, ábrelo en Excel y guárdalo como .xlsx."); return; }
      const det = detectarColumnas(rows);
      if (!det) { setErr("No encontramos las columnas. La primera fila debe tener títulos como: Razón social, Nombre del contacto, Correo electrónico y Teléfono. Descarga la plantilla si tienes dudas."); return; }
      const filas = leerFilas(rows, det.mapa, det.header);
      if (!filas.length) { setErr("El archivo no tiene filas con datos."); return; }
      if (filas.length > 1000) { setErr(`El archivo tiene ${filas.length} filas. Sube hasta 1.000 por vez.`); return; }
      setArchivo(f.name); setMapa(det.mapa);
      setItems(filas.map((x) => { const e = problemas(x); return { ...x, errores: e, accion: e.length ? "omitir" : "crear" }; }));
    } catch (e) {
      setErr("No pudimos leer el archivo. Revisa que no esté protegido con contraseña e inténtalo de nuevo.");
      console.error(e);
    }
  }

  async function revisar() {
    setErr(null); setFase("revisando"); setProg(0);
    const validos = items.filter((i) => !i.errores.length);
    const res = new Map<number, Partial<Item>>();
    for (let i = 0; i < validos.length; i += 25) {
      const lote = validos.slice(i, i + 25).map(({ fila, razon, nit, nombre, correo, telefono, cargo }) => ({ fila, razon, nit, nombre, correo, telefono, cargo }));
      const r = await fetch("/api/actualizador/analizar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filas: lote }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErr(d.code === "zoho_not_connected" ? "Conecta tu Zoho CRM para revisar el archivo." : d.error ?? "No pudimos revisar el archivo en Zoho CRM.");
        if (d.code === "zoho_not_connected") conn.refresh();
        setFase("subir"); return;
      }
      for (const a of d.resultados as (Partial<Item> & { fila: number })[]) res.set(a.fila, a);
      setProg(Math.min(validos.length, i + 25) / validos.length);
    }
    setItems((xs) => marcarRepetidos(xs.map((x) => (res.has(x.fila) ? { ...x, ...res.get(x.fila)! } : x))));
    setFase("revisado");
  }

  /** Filas repetidas dentro del mismo archivo (mismo correo, teléfono o nombre en la misma empresa): solo se crea la primera. */
  function marcarRepetidos(xs: Item[]): Item[] {
    const vistos: Item[] = [];
    return xs.map((x) => {
      if (x.errores.length || x.accion !== "crear") { if (!x.errores.length && x.accion !== "omitir") vistos.push(x); return x; }
      const mismos = vistos.filter((v) => norm(v.razon) === norm(x.razon) || (v.cuentaId && v.cuentaId === x.cuentaId));
      const d = buscarDuplicado(x, mismos) ?? buscarDuplicado({ ...x, nombre: "" }, vistos);
      if (d) return { ...x, accion: "omitir" as Accion, motivo: `Repetido en el archivo: es el mismo contacto de la fila ${d.contacto.fila} (coincide ${textoPor(d.por)}). No se duplica.` };
      vistos.push(x); return x;
    });
  }

  const set = (fila: number, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.fila === fila ? { ...x, ...p } : x)));
  const listos = items.filter((i) => i.accion !== "omitir" && i.cuentaId && !i.resultado?.ok);

  async function guardar() {
    setErr(null); setFase("guardando"); setProg(0);
    const resultados = new Map<number, { ok: boolean; id?: string; error?: string; duplicado?: boolean }>();
    const cambios = listos.map((i) => ({ fila: i.fila, accion: i.accion as "crear" | "actualizar", cuentaId: i.cuentaId!, contactoId: i.accion === "actualizar" ? i.existente?.id : undefined, nombre: i.nombre, correo: i.correo, telefono: i.telefono, cargo: i.cargo }));
    for (let k = 0; k < cambios.length; k += 50) {
      const lote = cambios.slice(k, k + 50);
      const r = await fetch("/api/actualizador/aplicar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cambios: lote }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error ?? "No pudimos guardar en Zoho CRM."); setFase("revisado"); return; }
      const m = new Map((d.resultados as { fila: number; ok: boolean; id?: string; error?: string }[]).map((x) => [x.fila, x]));
      setItems((xs) => xs.map((x) => (m.has(x.fila) ? { ...x, resultado: m.get(x.fila)! } : x)));
      setProg(Math.min(cambios.length, k + 50) / cambios.length);
      for (const [f, r] of m) resultados.set(f, r);
    }
    setFase("listo");
    await registrar(resultados);
  }

  /** Guarda en el Directorio de administradores el resultado de cada fila de esta carga. */
  async function registrar(resultados: Map<number, { ok: boolean; id?: string; error?: string; duplicado?: boolean }>) {
    const cargaId = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const filas = items.map((i) => {
      const r = resultados.get(i.fila) ?? i.resultado;
      const cuentaId = i.cuentaId ?? null;
      const cuenta = i.cuentas?.find((c) => c.id === cuentaId)?.name ?? "";
      let estado: "Nuevo" | "Actualizado" | "Sin cambios" | "Con novedad";
      let detalle = i.motivo ?? "";
      if (r?.ok) { estado = i.accion === "actualizar" ? "Actualizado" : "Nuevo"; detalle = i.accion === "actualizar" ? "Datos actualizados en Zoho CRM" : "Creado en Zoho CRM"; }
      else if (r?.duplicado) { estado = "Sin cambios"; detalle = r.error ?? "Ya existía"; }
      else if (r && !r.ok) { estado = "Con novedad"; detalle = `Error al guardar: ${r.error ?? ""}`; }
      else if (i.errores.length) { estado = "Con novedad"; detalle = i.errores.join(". "); }
      else if (/mismos datos/i.test(detalle)) estado = "Sin cambios";
      else if (i.accion === "omitir") { estado = "Con novedad"; detalle = detalle || "Omitido en la carga"; }
      else { estado = "Con novedad"; detalle = !cuentaId ? "Sin cuenta elegida en Zoho CRM" : detalle || "No se guardó"; }
      const contactoId = (r?.ok || r?.duplicado ? r.id : undefined) ?? i.existente?.id ?? null;
      return { fila: i.fila, nombre: i.nombre, correo: i.correo, telefono: i.telefono, cargo: i.cargo, razon: i.razon, nit: i.nit,
        cuentaId: cuentaId && /^\d{5,25}$/.test(cuentaId) ? cuentaId : null, cuenta, contactoId: contactoId && /^\d{5,25}$/.test(contactoId) ? contactoId : null, estado, detalle: detalle.slice(0, 400) };
    });
    try {
      for (let k = 0; k < filas.length; k += 200) {
        const r = await fetch("/api/actualizador/directorio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cargaId, archivo: (archivo ?? "archivo").slice(0, 200), filas: filas.slice(k, k + 200) }) });
        if (!r.ok) throw new Error();
      }
      setRegistrado(true);
    } catch { setRegistrado(false); }
  }

  const cuenta = useMemo(() => ({
    total: items.length,
    crear: items.filter((i) => i.accion === "crear").length,
    actualizar: items.filter((i) => i.accion === "actualizar").length,
    omitir: items.filter((i) => i.accion === "omitir").length,
    problemas: items.filter((i) => i.errores.length || (i.cuentas && !i.cuentas.length) || (i.accion !== "omitir" && !i.cuentaId && fase !== "subir") || (i.resultado?.ok === false && !i.resultado.duplicado)).length,
    ok: items.filter((i) => i.resultado?.ok).length,
    fallos: items.filter((i) => i.resultado && !i.resultado.ok && !i.resultado.duplicado).length,
    dups: items.filter((i) => i.resultado?.duplicado).length,
  }), [items, fase]);

  const visibles = items.filter((i) => filtro === "todos" ? true : filtro === "problemas"
    ? i.errores.length || (i.cuentas && !i.cuentas.length) || (i.accion !== "omitir" && !i.cuentaId && fase !== "subir") || (i.resultado?.ok === false && !i.resultado.duplicado)
    : i.accion === filtro);

  function exportar() {
    const q = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const lin = ["Fila;Razón social;Cuenta en Zoho;Nombre;Correo;Teléfono;Acción;Resultado"];
    items.forEach((i) => lin.push([i.fila, i.razon, i.cuentas?.find((c) => c.id === i.cuentaId)?.name ?? "", i.nombre, i.correo, i.telefono, i.accion,
      i.resultado ? (i.resultado.ok ? "Guardado" : i.resultado.duplicado ? i.resultado.error : `Error: ${i.resultado.error}`) : i.errores.join(", ") || i.motivo || ""].map(q).join(";")));
    descargar(`resultado-${(archivo ?? "contactos").replace(/\.\w+$/, "")}.csv`, lin.join("\n"));
  }

  const zohoOff = conn.zoho === false && conn.zohoMode === "user";

  return (
    <>
      <div className="ud-subhead">
        <div>
          <p>Sube un Excel con los contactos de tus clientes. Buscamos cada razón social en Zoho CRM y agregamos el contacto en su lista de Contactos, con nombre, correo y teléfono. Si el contacto ya existe (mismo correo, teléfono o nombre), no se crea de nuevo. Cada carga queda en el <b>Directorio de administradores</b>.</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => descargar("plantilla-contactos.csv", PLANTILLA)}>Descargar plantilla</button>
      </div>

      {zohoOff && (
        <div className="notice ud-notice"><span>Para buscar las cuentas y guardar contactos necesitas conectar tu Zoho CRM.</span><button className="btn btn-blue btn-sm" onClick={connectZoho}>Conectar Zoho</button></div>
      )}
      {canWrite === false && <div className="notice" style={{ marginBottom: 14 }}>Puedes revisar archivos, pero por ahora solo el grupo piloto puede guardar contactos en Zoho CRM.</div>}

      <ol className="ud-steps" aria-label="Pasos">
        <li className={items.length ? "done" : "on"}><span>1</span>Sube el archivo</li>
        <li className={fase === "revisado" || fase === "guardando" || fase === "listo" ? "done" : items.length ? "on" : ""}><span>2</span>Revisa en Zoho CRM</li>
        <li className={fase === "listo" ? "done" : fase === "revisado" || fase === "guardando" ? "on" : ""}><span>3</span>Guarda los contactos</li>
      </ol>

      <section className="card ud-card">
        <div className={`ud-drop${drag ? " drag" : ""}`} onClick={() => input.current?.click()} role="button" tabIndex={0}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) cargar(f); }}>
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M8 13l2.5 3L8 19M16 13l-2.5 3L16 19" /></svg>
          {archivo ? <div><b>{archivo}</b><small>{items.length} filas · haz clic para cambiar el archivo</small></div>
            : <div><b>Arrastra aquí tu Excel o haz clic para elegirlo</b><small>.xlsx o .csv · columnas: Razón social, Nombre del contacto, Correo electrónico, Teléfono (NIT y Cargo opcionales)</small></div>}
          <input ref={input} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) cargar(f); e.target.value = ""; }} />
        </div>

        {mapa && (
          <div className="ud-map">
            <span className="muted">Columnas reconocidas:</span>
            {(Object.keys(ETQ) as Campo[]).filter((c) => mapa[c] !== undefined).map((c) => <span key={c} className="ud-chip ok">✓ {ETQ[c]}</span>)}
            {(["razon", "nombre", "correo", "telefono"] as Campo[]).filter((c) => mapa[c] === undefined).map((c) => <span key={c} className="ud-chip miss">Falta {ETQ[c]}</span>)}
          </div>
        )}

        {err && <div className="notice err" role="alert" style={{ marginTop: 12 }}>{err}</div>}

        {items.length > 0 && (
          <div className="ud-actions">
            {(fase === "subir" || fase === "revisando") && (
              <button type="button" className="btn btn-primary" disabled={fase === "revisando" || zohoOff || !items.some((i) => !i.errores.length)} onClick={revisar}>
                {fase === "revisando" ? `Revisando en Zoho CRM… ${Math.round(prog * 100)}%` : `Revisar ${items.filter((i) => !i.errores.length).length} filas en Zoho CRM`}
              </button>
            )}
            {(fase === "revisado" || fase === "guardando") && (
              <button type="button" className="btn btn-primary" disabled={fase === "guardando" || !listos.length || canWrite === false} onClick={guardar}>
                {fase === "guardando" ? `Guardando… ${Math.round(prog * 100)}%` : `Guardar ${listos.length} contacto${listos.length === 1 ? "" : "s"} en Zoho CRM`}
              </button>
            )}
            {fase === "listo" && <div className="ud-done"><b>Listo:</b> {cuenta.ok} contacto{cuenta.ok === 1 ? "" : "s"} guardado{cuenta.ok === 1 ? "" : "s"} en Zoho CRM{cuenta.dups ? `, ${cuenta.dups} ya existía${cuenta.dups === 1 ? "" : "n"} y no se duplic${cuenta.dups === 1 ? "ó" : "aron"}` : ""}{cuenta.fallos ? `, ${cuenta.fallos} con error` : ""}.{registrado === true && <> Quedó en el Directorio de administradores.</>}{registrado === false && <> No se pudo guardar en el Directorio de administradores.</>}</div>}
            {(fase === "revisado" || fase === "listo") && <button type="button" className="btn btn-secondary btn-sm" onClick={exportar}>Descargar resultado</button>}
            {(fase === "revisando" || fase === "guardando") && <div className="ud-bar" aria-hidden="true"><i style={{ width: `${Math.round(prog * 100)}%` }} /></div>}
          </div>
        )}
      </section>

      {items.length > 0 && (
        <section className="card ud-card">
          <div className="ud-filtros" role="tablist" aria-label="Filtrar filas">
            {([["todos", `Todas ${cuenta.total}`], ["crear", `Nuevos ${cuenta.crear}`], ["actualizar", `Actualizar ${cuenta.actualizar}`], ["omitir", `Omitidas ${cuenta.omitir}`], ["problemas", `Para revisar ${cuenta.problemas}`]] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={filtro === k} className={filtro === k ? "on" : ""} onClick={() => setFiltro(k)}>{l}</button>
            ))}
          </div>
          <div className="ud-table-wrap">
            <table className="ud-table">
              <thead><tr><th>Fila</th><th>Razón social → cuenta en Zoho</th><th>Contacto</th><th>Acción</th><th>Estado</th></tr></thead>
              <tbody>
                {visibles.map((i) => (
                  <tr key={i.fila} className={i.resultado ? (i.resultado.ok ? "ok" : i.resultado.duplicado ? "" : "bad") : i.errores.length ? "bad" : ""}>
                    <td className="n">{i.fila}</td>
                    <td>
                      <div className="ud-razon">{i.razon || <em>Sin razón social</em>}{i.nit && <small> · NIT {i.nit}</small>}</div>
                      {i.cuentas && i.cuentas.length === 1 && <a className="ud-acc" href={urlCuenta(i.cuentas[0].id)} target="_blank" rel="noreferrer">✓ {i.cuentas[0].name}{i.cuentas[0].via !== "nombre" && <small> (por {i.cuentas[0].via})</small>}</a>}
                      {i.cuentas && i.cuentas.length > 1 && (
                        <select className="f ud-sel" value={i.cuentaId ?? ""} onChange={(e) => set(i.fila, { cuentaId: e.target.value || null })} aria-label={`Cuenta de la fila ${i.fila}`}>
                          <option value="">Elige la cuenta…</option>
                          {i.cuentas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      )}
                      {i.cuentas && i.cuentas.length === 0 && <span className="ud-miss">No está en Zoho CRM</span>}
                    </td>
                    <td>
                      <b>{i.nombre || <em>Sin nombre</em>}</b>
                      <div className="ud-sub">{[i.correo, i.telefono, i.cargo].filter(Boolean).join(" · ")}</div>
                      {i.existente && <div className="ud-sub">En CRM: <a href={urlContacto(i.existente.id)} target="_blank" rel="noreferrer">{i.existente.nombre || i.existente.correo}</a>{i.existente.telefono ? ` · ${i.existente.telefono}` : ""}</div>}
                    </td>
                    <td>
                      <select className="f ud-sel" value={i.accion} disabled={!!i.errores.length || !!i.resultado?.ok || fase === "guardando" || fase === "subir" || fase === "revisando"}
                        onChange={(e) => set(i.fila, { accion: e.target.value as Accion })} aria-label={`Acción de la fila ${i.fila}`}>
                        {!i.existente && !/^Repetido/.test(i.motivo ?? "") && <option value="crear">Crear contacto</option>}
                        {i.existente && <option value="actualizar">Actualizar existente</option>}
                        <option value="omitir">Omitir</option>
                      </select>
                    </td>
                    <td className="ud-st">
                      {i.resultado ? (i.resultado.duplicado ? <span>⟲ {i.resultado.error}{i.resultado.id && <> · <a href={urlContacto(i.resultado.id)} target="_blank" rel="noreferrer">ver</a></>}</span> : i.resultado.ok ? <span className="ok">✓ Guardado{i.resultado.id && <> · <a href={urlContacto(i.resultado.id)} target="_blank" rel="noreferrer">ver</a></>}</span> : <span className="bad">✗ {i.resultado.error}</span>)
                        : i.errores.length ? <span className="bad">{i.errores.join(". ")}</span>
                        : <span>{i.motivo ?? (fase === "subir" ? "Por revisar" : "")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visibles.length && <div className="ud-empty">No hay filas en este filtro.</div>}
          </div>
        </section>
      )}
    </>
  );
}
