"use client";
import type { Columns, SheetData } from "write-excel-file";
import { RespuestaCliente } from "./RespuestaCliente";
import { PageHero } from "./PageHero";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CuentaRef, TicketSoporte } from "@/lib/soporte";

type CuentaB = CuentaRef & { nit: string; emails: string[]; gvIds: string[] };
type Ctx = { yo: { nombre: string; email: string }; css: string[]; desk: boolean; zoho: boolean };
type Cache = { at: string; tickets: TicketSoporte[]; cuentas: number };

const ORG = "685875245";
const PERIODOS = [[7, "Últimos 7 días"], [15, "Últimos 15 días"], [30, "Últimos 30 días"], [90, "Últimos 3 meses"], [180, "Últimos 6 meses"], [365, "Último año"]] as const;
const TODAS = "__todas";
const key = (css: string, dias: number) => `gv-soporte-${css}-${dias}`;
const leer = (k: string): Cache | null => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } };
const guardar = (k: string, v: Cache) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio: se queda en memoria */ } };
const fecha = (s: string) => (s ? new Date(s).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : "");
const dias = (s: string) => Math.max(0, Math.floor((Date.now() - Date.parse(s)) / 864e5));
/** Días calendario que demoró en cerrarse (con un decimal si fue menos de 10). */
const diasCierre = (a: string, b: string): number | null => { const d = (Date.parse(b) - Date.parse(a)) / 864e5; return isFinite(d) && d >= 0 ? Math.round(d * 10) / 10 : null; };
const txtDias = (d: number | null) => (d === null ? "—" : d < 1 ? `${Math.max(1, Math.round(d * 24))} h (menos de 1 día)` : `${d < 10 ? String(d).replace(".", ",") : Math.round(d)} día${d === 1 ? "" : "s"}`);
const sinT = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const sinKam = (c: CuentaRef | null) => !!c && !c.kam;

export function SoporteTickets() {
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [css, setCss] = useState("");
  const [periodo, setPeriodo] = useState(90);
  const [data, setData] = useState<Cache | null>(null);
  const [resp, setResp] = useState(false);
  type Prog = { hecho: number; total: number; fase: string };
  const [prog, setProgUI] = useState<Prog | null>(null);
  const [fondo, setFondo] = useState(false); // actualizando por detrás
  const ocupado = useRef(false);
  const pendiente = useRef(false);
  const [nudge, setNudge] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [origen, setOrigen] = useState<"todos" | "css" | "cliente" | "mios">("todos");
  const [estado, setEstado] = useState<"abiertos" | "cerrados" | "todos">("abiertos");
  const [kam, setKam] = useState("");
  const [motivoF, setMotivoF] = useState("");
  const [empTxt, setEmpTxt] = useState("");
  const [numTxt, setNumTxt] = useState("");
  const [cssF, setCssF] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [q, setQ] = useState("");
  const [max, setMax] = useState(150);
  const [soloVenc, setSoloVenc] = useState(false);

  useEffect(() => {
    fetch("/api/soporte/contexto", { cache: "no-store" }).then((r) => r.json()).then((c: Ctx) => {
      setCtx(c);
      const yo = c.css.find((x) => sinT(x) === sinT(c.yo.nombre)) ?? c.css[0] ?? "";
      setCss(yo);
    }).catch(() => setErr("No pudimos cargar la información inicial."));
  }, []);

  useEffect(() => {
    if (!css) return;
    const c = leer(key(css, periodo)); setData(c);
    // Se actualiza sola al entrar (si los datos tienen más de 5 minutos) y luego cada 5 minutos, sin tocar los filtros.
    if (ctx?.desk && (!c || Date.now() - Date.parse(c.at) > 5 * 60e3)) actualizar(!!c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [css, periodo, ctx, nudge]);
  useEffect(() => {
    if (!css || !ctx?.desk) return;
    const tick = () => { if (document.visibilityState === "visible") actualizar(true); };
    const t = setInterval(tick, 5 * 60e3);
    const vis = () => { const c = leer(key(css, periodo)); if (document.visibilityState === "visible" && (!c || Date.now() - Date.parse(c.at) > 5 * 60e3)) actualizar(true); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [css, periodo, ctx]);

  /** silencioso: actualiza por detrás sin ocultar la tabla (solo un aviso pequeño). */
  async function actualizar(silencioso = false) {
    if (!css) return;
    if (ocupado.current) { pendiente.current = true; return; }
    ocupado.current = true;
    const setProg = (v: Prog | null) => { if (silencioso) setFondo(!!v); else setProgUI(v); };
    setErr(null); setProg({ hecho: 0, total: 0, fase: "Buscando las cuentas en Zoho CRM…" });
    try {
      const lista = css === TODAS ? (ctx?.css ?? []) : [css];
      const partes = await Promise.all(lista.map(async (c) => {
        const r = await fetch(`/api/soporte/cuentas?css=${encodeURIComponent(c)}`, { cache: "no-store" });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "No pudimos leer las cuentas en Zoho CRM.");
        return (d.cuentas ?? []) as CuentaB[];
      }));
      const vistas = new Set<string>();
      const cuentas: CuentaB[] = partes.flat().filter((c) => (vistas.has(c.crmId) ? false : (vistas.add(c.crmId), true)));
      const porGv: Record<string, CuentaRef> = {};
      cuentas.forEach((c) => c.gvIds.forEach((g) => { porGv[g] = { crmId: c.crmId, name: c.name, kam: c.kam, css: c.css, segment: c.segment }; }));
      const lotes: CuentaB[][] = []; for (let i = 0; i < cuentas.length; i += 3) lotes.push(cuentas.slice(i, i + 3));
      const out = new Map<string, TicketSoporte>(); let hecho = 0, i = 0, fallos = 0;
      setProg({ hecho: 0, total: cuentas.length, fase: "Buscando tickets en Zoho Desk" });
      const post = async (body: unknown) => {
        const res = await fetch("/api/soporte/tickets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const j = await res.json().catch(() => ({}));
        if (res.status === 409 && j.code === "desk_not_connected") throw Object.assign(new Error(j.error), { desk: true });
        if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
        return (j.tickets ?? []) as TicketSoporte[];
      };
      // Primero los que creaste tú (CSS), luego los de cada cuenta.
      try { for (const t of await post({ modo: "mios", dias: periodo, porGv })) out.set(t.deskId, t); } catch (e) { if ((e as { desk?: boolean }).desk) throw e; fallos++; }
      await Promise.all(Array.from({ length: 3 }, async () => {
        while (i < lotes.length) {
          const l = lotes[i++];
          try { for (const t of await post({ modo: "cuentas", dias: periodo, cuentas: l })) { const p = out.get(t.deskId); if (!p || (!p.cuenta && t.cuenta)) out.set(t.deskId, p ? { ...p, cuenta: t.cuenta, via: t.via } : t); } }
          catch (e) { if ((e as { desk?: boolean }).desk) throw e; fallos++; }
          hecho += l.length; setProg({ hecho, total: cuentas.length, fase: "Buscando tickets en Zoho Desk" });
        }
      }));
      const v: Cache = { at: new Date().toISOString(), tickets: [...out.values()].sort((a, b) => b.creado.localeCompare(a.creado)), cuentas: cuentas.length };
      setData(v); guardar(key(css, periodo), v);
      if (fallos) setErr(`Algunas búsquedas fallaron (${fallos}). Se reintenta en la próxima actualización automática.`);
    } catch (e) {
      setErr((e as { desk?: boolean }).desk ? "desk" : (e as Error).message);
    } finally { setProg(null); ocupado.current = false; if (pendiente.current) { pendiente.current = false; setTimeout(() => setNudge((x) => x + 1), 50); } }
  }

  const tks = data?.tickets ?? [];
  const yoMail = ctx?.yo.email.split("@")[0].toLowerCase() ?? "";
  const esMio = (t: TicketSoporte) => t.origen === "css" && t.correo.split("@")[0] === yoMail;
  const hayFiltros = !!(empTxt || numTxt || motivoF || kam || empresa || cssF || soloVenc || origen !== "todos" || estado !== "abiertos");
  const limpiarFiltros = () => { setQ(""); setEmpTxt(""); setNumTxt(""); setMotivoF(""); setKam(""); setEmpresa(""); setCssF(""); setSoloVenc(false); setOrigen("todos"); setEstado("abiertos"); };
  const motivos = useMemo(() => [...new Set(tks.map((t) => t.motivo).filter(Boolean))].sort(), [tks]);
  const kams = useMemo(() => [...new Set(tks.map((t) => t.cuenta?.kam).filter((x): x is string => !!x))].sort(), [tks]);
  const filtrados = useMemo(() => {
    const qq = sinT(q.trim());
    const empQ = sinT(empTxt.trim());
    const nums = numTxt.split(/[\s,;#]+/).map((x) => x.replace(/\D/g, "")).filter(Boolean);
    return tks.filter((t) => (!soloVenc || t.vencido) && (origen === "todos" || (origen === "mios" ? esMio(t) : t.origen === origen))
      && (estado === "todos" || (estado === "abiertos" ? t.abierto : !t.abierto))
      && (!kam || (kam === "__sin" ? sinKam(t.cuenta) : t.cuenta?.kam === kam))
      && (!cssF || (cssF === "__sin" ? !t.cuenta?.css : t.cuenta?.css === cssF))
      && (!empresa || (empresa === "__sin" ? !t.cuenta : t.cuenta?.crmId === empresa))
      && (!motivoF || t.motivo === motivoF)
      && (!empQ || sinT(`${t.cuenta?.name ?? ""} ${t.nit}`).includes(empQ))
      && (!nums.length || nums.some((n) => t.id === n || t.id.startsWith(n)))
      && (!qq || sinT([t.id, t.asunto, t.cuenta?.name, t.correo, t.contacto, t.motivo, t.categoria, t.sub, t.nit, t.asignado].join(" ")).includes(qq)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tks, origen, estado, kam, q, yoMail, soloVenc, cssF, empresa, motivoF, empTxt, numTxt]);
  useEffect(() => setMax(150), [origen, estado, kam, q, cssF, empresa]);
  const cssList = useMemo(() => [...new Set(tks.map((t) => t.cuenta?.css).filter((x): x is string => !!x))].sort(), [tks]);
  const empresas = useMemo(() => {
    const m = new Map<string, { name: string; n: number }>();
    tks.forEach((t) => { if (t.cuenta) { const e = m.get(t.cuenta.crmId) ?? { name: t.cuenta.name, n: 0 }; e.n++; m.set(t.cuenta.crmId, e); } });
    return [...m.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
  }, [tks]);
  useEffect(() => { if (estado !== "abiertos") setSoloVenc(false); }, [estado]);

  const k = {
    abiertos: tks.filter((t) => t.abierto).length, vencidos: tks.filter((t) => t.vencido).length,
    mios: tks.filter(esMio).length, css: tks.filter((t) => t.origen === "css").length, cliente: tks.filter((t) => t.origen === "cliente").length,
    sinKam: tks.filter((t) => t.abierto && sinKam(t.cuenta)).length, sinCuenta: tks.filter((t) => !t.cuenta).length,
  };

  /** Excel (.xlsx) con los tickets que se ven con los filtros actuales. */
  async function exportar() {
    const { default: writeXlsxFile } = await import("write-excel-file");
    const cab = ["Ticket", "Asunto", "Estado", "Abierto/Cerrado", "Vencido", "Prioridad", "Empresa", "NIT", "ID GV", "KAM", "CSS", "Tipo de cliente", "Origen", "Contacto", "Correo", "Canal", "Departamento",
      "Creado", "Cerrado", "Días para cerrar", "Asignado", "Tipología - Categoría - Subcategoría", "Tipología", "Categoría", "Subcategoría", "Asociado por", "Enlace"];
    const txt = (v: unknown) => ({ value: String(v ?? "") });
    const dt = (v: string) => { const d = v ? new Date(v) : null; return d && !isNaN(+d) ? { value: d, type: Date, format: "dd/mm/yyyy hh:mm" } : { value: "" }; };
    const data = [
      cab.map((c) => ({ value: c, fontWeight: "bold" as const, backgroundColor: "#00AFF2", color: "#FFFFFF" })),
      ...filtrados.map((t) => [
        txt(t.id), txt(t.asunto), txt(t.estado), txt(t.abierto ? "Abierto" : "Cerrado"), txt(t.vencido ? "Sí" : "No"), txt(t.prioridad),
        txt(t.cuenta?.name ?? "Sin cuenta asociada"), txt(t.nit), txt(t.gvId), txt(t.cuenta ? t.cuenta.kam || "Sin KAM" : ""), txt(t.cuenta?.css), txt(t.cuenta?.segment),
        txt(t.origen === "css" ? `Creado por ${t.creadoPor}` : "Enviado por el cliente"), txt(t.contacto), txt(t.correo), txt(t.canal), txt(t.departamento),
        dt(t.creado), dt(t.cerrado), t.abierto ? { value: "" } : (() => { const d = diasCierre(t.creado, t.cerrado); return d === null ? { value: "" } : { value: d, type: Number }; })(), txt(t.asignado), txt(t.motivo), txt(t.tipologia), txt(t.categoria), txt(t.sub), txt(t.via), txt(t.url),
      ]),
    ];
    const anchos = [10, 50, 16, 14, 9, 11, 34, 14, 10, 22, 22, 16, 26, 26, 30, 12, 18, 17, 17, 14, 24, 44, 16, 22, 26, 14, 40];
    const hoy = new Date().toISOString().slice(0, 10);
    const columns: Columns = anchos.map((width) => ({ width }));
    await writeXlsxFile(data as unknown as SheetData, { fileName: `Tickets de soporte - ${css === "__todas" ? "Todas las CSS" : css} - ${hoy}.xlsx`, columns, stickyRowsCount: 1, sheet: "Tickets" });
  }

  return (
    <>
      {resp && ctx && <RespuestaCliente tickets={filtrados.length ? filtrados : tks} yo={ctx.yo} onClose={() => setResp(false)} />}
      <PageHero eyebrow="Zoho Desk" title="Tickets de soporte" lead="Los tickets que creaste como CSS y los que tus clientes enviaron a Soporte, con su cuenta, KAM y CSS a cargo.">
        <button className="btn btn-primary" onClick={() => setResp(true)} disabled={!data?.tickets.length}>Crear respuesta al cliente</button>
        <a className="btn btn-secondary" href="/tickets">+ Nuevo ticket</a>
      </PageHero>

      {ctx && !ctx.desk && (
        <div className="notice ud-notice"><span>Zoho Desk todavía no está conectado a la app. Alguien del grupo piloto debe autorizarlo una vez.</span><a className="btn btn-blue btn-sm" href="/api/cartera/activar-desk" target="_blank" rel="noopener">Conectar Zoho Desk</a></div>
      )}
      {err === "desk" && <div className="notice err" style={{ marginBottom: 14 }}>Zoho Desk no está conectado. Pulsa <a href="/api/cartera/activar-desk" target="_blank" rel="noopener">Conectar Zoho Desk</a> y vuelve a intentarlo.</div>}
      {err && err !== "desk" && <div className="notice err" style={{ marginBottom: 14 }}>{err}</div>}

      <section className="card sp-bar">
        <label className="am-f">Cartera de<select value={css} onChange={(e) => { setCss(e.target.value); }}><option value={TODAS}>Todas las CSS</option>{(ctx?.css ?? []).map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="am-f">Periodo<select value={periodo} onChange={(e) => { setPeriodo(+e.target.value); }}>{PERIODOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <div className="sp-upd">
          <button type="button" className="btn btn-primary" onClick={() => actualizar()} disabled={!!prog || fondo || !css || !ctx?.desk}>{prog || fondo ? "Actualizando…" : "Actualizar ahora"}</button>
          <span className="muted">{fondo ? "Actualizando con Zoho Desk…" : data ? `Actualizado ${new Date(data.at).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · ${data.cuentas} cuentas · se actualiza solo cada 5 min` : "Sin datos todavía"}</span>
        </div>
        {prog && <div className="sp-prog"><span>{prog.fase}{prog.total ? `… ${prog.hecho} de ${prog.total} cuentas` : ""}</span><div className="ud-bar"><i style={{ width: `${prog.total ? Math.round((prog.hecho / prog.total) * 100) : 4}%` }} /></div></div>}
      </section>

      {data && (
        <>
          <div className="sp-kpis">
            <button type="button" className={estado === "abiertos" && origen === "todos" && !kam && !soloVenc ? "on" : ""} onClick={() => { setSoloVenc(false); setEstado("abiertos"); setOrigen("todos"); setKam(""); }}><b>{k.abiertos}</b><span>Abiertos</span></button>
            <button type="button" className={`warn ${soloVenc ? "on" : ""}`} onClick={() => { setSoloVenc(true); setEstado("abiertos"); setOrigen("todos"); setKam(""); }}><b>{k.vencidos}</b><span>Vencidos</span></button>
            <button type="button" className={origen === "mios" ? "on" : ""} onClick={() => { setOrigen("mios"); setEstado("todos"); setKam(""); }}><b>{k.mios}</b><span>Creados por mí</span></button>
            <button type="button" className={origen === "cliente" ? "on" : ""} onClick={() => { setOrigen("cliente"); setEstado("todos"); setKam(""); }}><b>{k.cliente}</b><span>Enviados por clientes</span></button>
            <button type="button" className={kam === "__sin" ? "on" : ""} onClick={() => { setSoloVenc(false); setKam("__sin"); setEstado("abiertos"); setOrigen("todos"); }}><b>{k.sinKam}</b><span>Abiertos sin KAM (SMB)</span></button>
          </div>

          <section className="card ud-card">
            <div className="sp-filtros" aria-label="Filtros">
              <label><span>Empresa</span><input className="input" type="search" list="sp-empresas" placeholder="Nombre o NIT" value={empTxt} onChange={(e) => { setEmpTxt(e.target.value); setEmpresa(""); }} /></label>
              <datalist id="sp-empresas">{empresas.map(([id, e]) => <option key={id} value={e.name} />)}</datalist>
              <label><span>N.º de ticket</span><input className="input" type="search" inputMode="numeric" placeholder="Uno o varios" value={numTxt} onChange={(e) => setNumTxt(e.target.value)} /></label>
              <label><span>Categoría</span><select className="input" value={motivoF} onChange={(e) => setMotivoF(e.target.value)}><option value="">Todas</option>{motivos.map((x) => <option key={x}>{x}</option>)}</select></label>
              <label><span>Estado</span><select className="input" value={soloVenc ? "vencidos" : estado} onChange={(e) => { const v = e.target.value; if (v === "vencidos") { setSoloVenc(true); setEstado("abiertos"); } else { setSoloVenc(false); setEstado(v as "abiertos" | "cerrados" | "todos"); } }}>
                <option value="abiertos">Abiertos</option><option value="vencidos">Abiertos vencidos</option><option value="cerrados">Cerrados</option><option value="todos">Todos</option></select></label>
              <label><span>Origen</span><select className="input" value={origen} onChange={(e) => setOrigen(e.target.value as typeof origen)}><option value="todos">Todos</option><option value="mios">Creados por mí</option><option value="css">Creados por CSS</option><option value="cliente">Enviados por clientes</option></select></label>
              <label><span>CSS asignado</span><select className="input" value={cssF} onChange={(e) => setCssF(e.target.value)}><option value="">Todas</option><option value="__sin">Sin CSS asignado</option>{cssList.map((x) => <option key={x}>{x}</option>)}</select></label>
              <label><span>KAM</span><select className="input" value={kam} onChange={(e) => setKam(e.target.value)}><option value="">Todos</option><option value="__sin">Sin KAM (SMB)</option>{kams.map((x) => <option key={x}>{x}</option>)}</select></label>
              <div className="sp-filtros-acc">
                <button type="button" className="btn btn-ghost btn-sm" disabled={!hayFiltros} onClick={limpiarFiltros}>✕ Limpiar filtros</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { exportar().catch(() => alert("No pudimos crear el Excel. Intenta de nuevo.")); }} disabled={!filtrados.length}>Descargar Excel</button>
              </div>
            </div>
            <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>{filtrados.length} ticket{filtrados.length === 1 ? "" : "s"}{k.sinCuenta ? ` · ${k.sinCuenta} sin cuenta asociada (sin correo de contacto ni NIT que coincida)` : ""}</div>
            {filtrados.length ? (
              <div className="ud-table-wrap"><table className="ud-table sp-table">
                <thead><tr><th>Empresa</th><th>Ticket</th><th>KAM · CSS</th><th>Origen</th><th>Estado</th><th>Creación · cierre</th></tr></thead>
                <tbody>{filtrados.slice(0, max).map((t) => (
                  <tr key={t.deskId}>
                    <td className="sp-emp">{t.cuenta ? <button type="button" className={`sp-emp-btn${empresa === t.cuenta.crmId ? " on" : ""}`} title={empresa === t.cuenta.crmId ? "Quitar el filtro de empresa" : "Ver solo los tickets de esta empresa"} onClick={() => { const on = empresa === t.cuenta!.crmId; setEmpresa(on ? "" : t.cuenta!.crmId); setEmpTxt(on ? "" : t.cuenta!.name); }}>{t.cuenta.name}</button> : <span className="ud-miss">Sin cuenta</span>}</td>
                    <td><a className="ud-acc" href={t.url} target="_blank" rel="noreferrer">#{t.id}</a><div className="sp-asunto">{t.asunto || "(sin asunto)"}</div><div className="sp-motivo" title="Tipología - Categoría - Subcategoría">{t.motivo}</div>{t.departamento && <div className="ud-sub">{t.departamento}</div>}</td>
                    <td>{t.cuenta ? <><a className="ud-sub" href={`https://crm.zoho.com/crm/org${ORG}/tab/Accounts/${t.cuenta.crmId}`} target="_blank" rel="noreferrer">Ver cuenta en CRM ↗</a>
                      <div className="ud-sub">{t.cuenta.kam ? `KAM ${t.cuenta.kam}` : <span className="dir-badge igual">Sin KAM{/smb/i.test(t.cuenta.segment) ? " · SMB" : ""}</span>}{t.cuenta.css ? ` · CSS ${t.cuenta.css}` : ""}</div>
                      <div className="ud-sub">por {t.via}{t.nit ? ` · NIT ${t.nit}` : ""}</div></>
                      : <span className="ud-miss">Sin cuenta asociada</span>}</td>
                    <td>{t.origen === "css" ? <span className="dir-badge act">Creado por {t.creadoPor || "CSS"}</span> : <span className="dir-badge nuevo">Enviado por el cliente</span>}<div className="ud-sub">{t.contacto && t.origen === "cliente" ? `${t.contacto} · ` : ""}{t.correo}</div><div className="ud-sub">{t.canal}</div></td>
                    <td><span className={`dir-badge ${t.abierto ? (t.vencido ? "nov" : "act") : "igual"}`}>{t.vencido ? "Vencido · " : ""}{t.estado}</span>{t.asignado && <div className="ud-sub">Asignado a {t.asignado}</div>}{t.prioridad && <div className="ud-sub">{t.prioridad}</div>}</td>
                    <td className="sp-fechas"><div><span className="ud-sub">Creado</span> {fecha(t.creado)}</div>
                      <div><span className="ud-sub">Cerrado</span> {t.abierto ? "—" : fecha(t.cerrado)}</div>
                      <div className={`sp-dur${t.abierto ? " abierto" : ""}`}>{t.abierto ? `Abierto hace ${dias(t.creado)} día${dias(t.creado) === 1 ? "" : "s"}` : `Cerró en ${txtDias(diasCierre(t.creado, t.cerrado))}`}</div></td>
                  </tr>
                ))}</tbody>
              </table>
              {filtrados.length > max && <div style={{ textAlign: "center", padding: 12 }}><button type="button" className="btn btn-secondary btn-sm" onClick={() => setMax(max + 200)}>Ver más ({filtrados.length - max} restantes)</button></div>}
              </div>
            ) : <div className="ud-empty">No hay tickets con estos filtros.</div>}
          </section>
        </>
      )}
      {!data && !prog && ctx?.desk && <div className="card ud-card"><div className="ud-empty">Trayendo los tickets de esta cartera desde Zoho Desk…</div></div>}
    </>
  );
}
