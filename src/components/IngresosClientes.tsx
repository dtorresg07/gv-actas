"use client";
import { Fragment, useEffect, useMemo, useState } from "react";
import type { Columns, SheetData } from "write-excel-file";
import type { SesionCliente } from "@/lib/ingresos";

const fecha = (s: string) => { const d = new Date(s); return isNaN(+d) ? "" : d.toLocaleString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }); };
const sinT = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
type Res = "agendo" | "agenda" | "solo";
const resultado = (s: SesionCliente): Res => (s.agendo ? "agendo" : s.eventos.some((e) => e.tipo === "mesa") ? "agenda" : "solo");
const RES: Record<Res, { t: string; c: string }> = {
  agendo: { t: "Agendó sesión", c: "ok" }, agenda: { t: "Abrió la agenda sin agendar", c: "warn" }, solo: { t: "Solo ingresó", c: "sin" },
};
const TIPO = { ingreso: "Ingresó", mesa: "Abrió la agenda", agendo: "Agendó sesión" } as const;

export function IngresosClientes() {
  const [data, setData] = useState<SesionCliente[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [fRes, setFRes] = useState<"" | Res>("");
  const [fCss, setFCss] = useState("");
  const [fPer, setFPer] = useState("30");
  const [abierto, setAbierto] = useState<string | null>(null);

  const cargar = () => fetch("/api/clientes/ingresos", { cache: "no-store" }).then(async (r) => {
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setErr(j.error ?? "No pudimos cargar el historial."); else { setData(j.sesiones ?? []); setErr(""); }
  }).catch(() => setErr("No pudimos conectarnos."));
  useEffect(() => { cargar(); const t = setInterval(cargar, 60_000); return () => clearInterval(t); }, []);

  const csss = useMemo(() => [...new Set((data ?? []).map((s) => s.css).filter(Boolean))].sort(), [data]);
  const enPeriodo = useMemo(() => (data ?? []).filter((s) => fPer === "todo" || Date.now() - Date.parse(s.inicio) <= Number(fPer) * 864e5), [data, fPer]);
  const lista = useMemo(() => {
    const t = sinT(q.trim());
    return enPeriodo.filter((s) => (!fRes || resultado(s) === fRes) && (!fCss || s.css === fCss)
      && (!t || sinT([s.nombre, s.correo, s.empresa, s.nit, s.cargo].join(" ")).includes(t)));
  }, [enPeriodo, q, fRes, fCss]);

  const k = useMemo(() => {
    const total = enPeriodo.length, ag = enPeriodo.filter((s) => s.agendo).length, ab = enPeriodo.filter((s) => resultado(s) === "agenda").length;
    return { total, ag, ab, solo: total - ag - ab, emp: new Set(enPeriodo.map((s) => s.empresa)).size, tasa: total ? Math.round((ag / total) * 100) : 0 };
  }, [enPeriodo]);

  async function excel() {
    const { default: writeXlsxFile } = await import("write-excel-file");
    const v = (x: unknown) => ({ value: String(x ?? "") });
    const dt = (x: string) => { const d = x ? new Date(x) : null; return d && !isNaN(+d) ? { value: d, type: Date, format: "dd/mm/yyyy hh:mm" } : { value: "" }; };
    const cab = ["Ingreso", "Cliente", "Cargo", "Correo", "Teléfono", "Empresa", "NIT", "CSS", "KAM", "Resultado", "Sesión agendada", "Duración", "Última actividad", "Entró por"]
      .map((value) => ({ value, fontWeight: "bold" as const, backgroundColor: "#00AFF2", color: "#FFFFFF" }));
    const filas = lista.map((s) => [dt(s.inicio), v(s.nombre), v(s.cargo), v(s.correo), v(s.telefono), v(s.empresa), v(s.nit), v(s.css), v(s.kam), v(RES[resultado(s)].t), v(s.agendo?.cuando), v(s.agendo?.duracion), dt(s.ultimo), v(s.via === "login" ? "Ingreso de cliente" : "Mesa (NIT)")]);
    const columns: Columns = [17, 26, 18, 28, 14, 34, 12, 20, 20, 24, 22, 10, 17, 16].map((width) => ({ width }));
    await writeXlsxFile([cab, ...filas] as unknown as SheetData, { fileName: `Ingreso clientes - ${new Date().toISOString().slice(0, 10)}.xlsx`, columns, stickyRowsCount: 1, sheet: "Ingresos" });
  }

  if (err) return <div className="notice err" role="alert">{err}</div>;
  if (!data) return <div className="card ud-card"><span className="muted">Cargando el historial de ingresos…</span></div>;

  return (
    <>
      <div className="ing-kpis">
        <div className="ing-k"><b>{k.total}</b><span>Ingresos</span></div>
        <div className="ing-k ok"><b>{k.ag}</b><span>Agendaron sesión · {k.tasa}%</span></div>
        <div className="ing-k warn"><b>{k.ab}</b><span>Abrieron la agenda sin agendar</span></div>
        <div className="ing-k sin"><b>{k.solo}</b><span>Solo ingresaron</span></div>
        <div className="ing-k"><b>{k.emp}</b><span>Empresas distintas</span></div>
      </div>
      <section className="card ud-card">
        <div className="dir-filtros ing-filtros">
          <label><span>Buscar</span><input className="input" type="search" placeholder="Cliente, correo, empresa o NIT" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <label><span>Resultado</span><select className="input" value={fRes} onChange={(e) => setFRes(e.target.value as "" | Res)}><option value="">Todos</option><option value="agendo">Agendó sesión</option><option value="agenda">Abrió la agenda sin agendar</option><option value="solo">Solo ingresó</option></select></label>
          <label><span>CSS</span><select className="input" value={fCss} onChange={(e) => setFCss(e.target.value)}><option value="">Todas</option>{csss.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label><span>Periodo</span><select className="input" value={fPer} onChange={(e) => setFPer(e.target.value)}><option value="7">Últimos 7 días</option><option value="30">Últimos 30 días</option><option value="90">Últimos 90 días</option><option value="todo">Todo</option></select></label>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { excel().catch(() => alert("No pudimos crear el Excel.")); }} disabled={!lista.length}>Descargar Excel</button>
        </div>
        <div className="ud-sub dir-n">{lista.length} ingreso{lista.length === 1 ? "" : "s"} · se actualiza cada minuto</div>
        {lista.length ? (
          <div className="ud-table-wrap"><table className="ud-table">
            <thead><tr><th>Ingreso</th><th>Cliente</th><th>Empresa</th><th>CSS</th><th>Resultado</th><th></th></tr></thead>
            <tbody>{lista.map((s) => (
              <Fragment key={s.sid}>
                <tr>
                  <td><b>{fecha(s.inicio)}</b><div className="ud-sub">{s.via === "login" ? "Ingreso de cliente" : "Mesa (NIT)"}</div></td>
                  <td><b>{s.nombre || "Sin nombre"}</b><div className="ud-sub">{[s.cargo, s.correo, s.telefono].filter(Boolean).join(" · ")}</div></td>
                  <td>{s.cuentaId ? <a className="ud-acc" href={`https://crm.zoho.com/crm/org685875245/tab/Accounts/${s.cuentaId}`} target="_blank" rel="noreferrer">{s.empresa}</a> : s.empresa}<div className="ud-sub">{[s.nit && `NIT ${s.nit}`, s.kam && `KAM ${s.kam}`].filter(Boolean).join(" · ")}</div></td>
                  <td>{s.css || "—"}</td>
                  <td><span className={`ing-res ${RES[resultado(s)].c}`}>{RES[resultado(s)].t}</span>{s.agendo && <div className="ud-sub">{[s.agendo.cuando, s.agendo.duracion].filter(Boolean).join(" · ")}</div>}</td>
                  <td><button type="button" className="btn btn-secondary btn-sm" onClick={() => setAbierto(abierto === s.sid ? null : s.sid)} aria-expanded={abierto === s.sid}>Actividad {s.eventos.length}</button></td>
                </tr>
                {abierto === s.sid && (
                  <tr className="dir-hist"><td colSpan={6}><ol>{s.eventos.map((e, i) => <li key={i}><b>{fecha(e.at)}</b> · {TIPO[e.tipo]}{e.detalle ? <span className="ud-sub"> — {e.detalle}</span> : null}</li>)}</ol></td></tr>
                )}
              </Fragment>
            ))}</tbody>
          </table></div>
        ) : <div className="ud-empty">{data.length ? "No hay ingresos con esos filtros." : "Todavía no hay ingresos de clientes. Aparecerán aquí cuando un cliente entre por «Soy cliente»."}</div>}
      </section>
    </>
  );
}
