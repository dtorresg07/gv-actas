"use client";
import { Fragment, useEffect, useMemo, useState } from "react";
import type { Carga, ContactoDir, EstadoDir } from "@/lib/actualizador/directorio";

const ORG = "685875245";
const ESTADOS: EstadoDir[] = ["Nuevo", "Actualizado", "Sin cambios", "Con novedad"];
const CLASE: Record<EstadoDir, string> = { Nuevo: "nuevo", Actualizado: "act", "Sin cambios": "igual", "Con novedad": "nov" };
const fecha = (s: string) => new Date(s).toLocaleString("es-CO", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function descargarCsv(nombre: string, filas: (string | number)[][]) {
  const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + filas.map((f) => f.map(q).join(";")).join("\n")], { type: "text/csv;charset=utf-8" }));
  a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function DirectorioAdmins() {
  const [data, setData] = useState<{ contactos: ContactoDir[]; cargas: Carga[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<"todos" | EstadoDir>("todos");
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);
  const [vista, setVista] = useState<"contactos" | "cargas">("contactos");

  useEffect(() => {
    fetch("/api/actualizador/directorio", { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error ?? "No pudimos cargar el directorio."); setData(d); })
      .catch((e) => setErr(e.message));
  }, []);

  const cuenta = useMemo(() => {
    const c: Record<string, number> = { todos: data?.contactos.length ?? 0 };
    ESTADOS.forEach((e) => { c[e] = data?.contactos.filter((x) => x.estado === e).length ?? 0; });
    return c;
  }, [data]);

  const lista = useMemo(() => {
    const t = sinTildes(q.trim());
    return (data?.contactos ?? []).filter((c) => (filtro === "todos" || c.estado === filtro)
      && (!t || sinTildes([c.nombre, c.correo, c.telefono, c.cargo, c.cuenta, c.razon, c.nit].join(" ")).includes(t)));
  }, [data, filtro, q]);

  function exportar() {
    descargarCsv("directorio-administradores.csv", [
      ["Contacto", "Correo", "Teléfono", "Cargo", "Empresa (Excel)", "NIT", "Cuenta en Zoho", "Estado", "Detalle", "Última carga", "Cargado por", "Archivo", "Cargas"],
      ...lista.map((c) => [c.nombre, c.correo, c.telefono, c.cargo, c.razon, c.nit, c.cuenta, c.estado, c.detalle, fecha(c.actualizadoAt), c.actualizadoPor, c.archivo, c.historial.length]),
    ]);
  }

  if (err) return <div className="notice err" role="alert">{err}</div>;
  if (!data) return <div className="card ud-card"><span className="muted">Cargando el directorio…</span></div>;

  return (
    <>
      <div className="ud-subhead">
        <div><p>Todos los contactos cargados con el Actualizador de datos, con su estado y el historial de cada carga.</p></div>
        <div style={{ display: "flex", gap: 8 }}>
          <div className="ud-filtros" role="tablist" aria-label="Vista" style={{ margin: 0 }}>
            <button type="button" role="tab" aria-selected={vista === "contactos"} className={vista === "contactos" ? "on" : ""} onClick={() => setVista("contactos")}>Contactos</button>
            <button type="button" role="tab" aria-selected={vista === "cargas"} className={vista === "cargas" ? "on" : ""} onClick={() => setVista("cargas")}>Historial de cargas {data.cargas.length}</button>
          </div>
          {vista === "contactos" && <button type="button" className="btn btn-secondary btn-sm" onClick={exportar} disabled={!lista.length}>Descargar</button>}
        </div>
      </div>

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
          {lista.length ? (
            <div className="ud-table-wrap"><table className="ud-table">
              <thead><tr><th>Contacto</th><th>Empresa</th><th>Estado</th><th>Última carga</th><th></th></tr></thead>
              <tbody>{lista.map((c) => (
                <Fragment key={c.key}>
                  <tr>
                    <td><b>{c.nombre || "Sin nombre"}</b>
                      <div className="ud-sub">{[c.correo, c.telefono, c.cargo].filter(Boolean).join(" · ")}</div>
                      {c.contactoId && <a className="ud-sub" href={`https://crm.zoho.com/crm/org${ORG}/tab/Contacts/${c.contactoId}`} target="_blank" rel="noreferrer">Ver en Zoho CRM</a>}</td>
                    <td>{c.cuentaId ? <a className="ud-acc" href={`https://crm.zoho.com/crm/org${ORG}/tab/Accounts/${c.cuentaId}`} target="_blank" rel="noreferrer">{c.cuenta || c.razon}</a> : <span>{c.razon || "—"}</span>}
                      {c.nit && <div className="ud-sub">NIT {c.nit}</div>}</td>
                    <td><span className={`dir-badge ${CLASE[c.estado]}`}>{c.estado}</span><div className="ud-sub">{c.detalle}</div></td>
                    <td><div>{fecha(c.actualizadoAt)}</div><div className="ud-sub">{c.actualizadoPor} · {c.archivo}</div></td>
                    <td><button type="button" className="btn btn-secondary btn-sm" onClick={() => setAbierto(abierto === c.key ? null : c.key)} aria-expanded={abierto === c.key}>Historial {c.historial.length}</button></td>
                  </tr>
                  {abierto === c.key && (
                    <tr className="dir-hist"><td colSpan={5}>
                      <ol>{c.historial.map((h, i) => (
                        <li key={i}><span className={`dir-badge ${CLASE[h.estado]}`}>{h.estado}</span> <b>{fecha(h.at)}</b> · {h.por} · {h.archivo} (fila {h.fila}) <span className="ud-sub">— {h.detalle}</span></li>
                      ))}</ol>
                    </td></tr>
                  )}
                </Fragment>
              ))}</tbody>
            </table></div>
          ) : <div className="ud-empty">{data.contactos.length ? "No hay contactos con ese filtro." : "Todavía no hay contactos. Sube tu primer Excel en Actualizador de datos."}</div>}
        </section>
      )}
    </>
  );
}
