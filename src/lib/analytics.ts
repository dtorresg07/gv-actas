import { config } from "./config";
import { seal, unseal } from "./samu/seal";
import { store } from "./store";

/**
 * Lectura de Zoho Analytics para el Informe de Gestión Cuentas.
 * Fuente: espacio "Informes de Zoho CRM", vista "Tickets por Cliente (CSS)".
 * La conexión la activa una vez Daniela, Clara o Lizeth en /api/informe/activar.
 */
type Conn = { email: string; refreshToken: string; accountsUrl: string; at: string };
const KEY = "zoho:analytics";
const PURPOSE = "zoho-analytics";
export const WORKSPACE = process.env.ANALYTICS_WORKSPACE_ID ?? "1943489000000004001";
export const VISTA = process.env.ANALYTICS_VIEW_ID ?? "1943489000146136063";

export async function guardarAnalytics(c: Omit<Conn, "at">) { await store.setJSON(KEY, { v: seal({ ...c, at: new Date().toISOString() }, PURPOSE) }); cache = null; }
async function leer(): Promise<Conn | null> { const raw = await store.getJSON<{ v: string }>(KEY).catch(() => null); return raw ? unseal<Conn>(raw.v, PURPOSE) : null; }
export async function analyticsActivo() { const c = await leer(); return c ? { email: c.email, at: c.at } : null; }

let cache: { token: string; base: string; orgId: string; exp: number } | null = null;
async function auth() {
  if (cache && cache.exp > Date.now() + 60_000) return cache;
  const c = await leer();
  if (!c || !config.zoho.clientId || !config.zoho.clientSecret) return null;
  const body = new URLSearchParams({ client_id: config.zoho.clientId, client_secret: config.zoho.clientSecret, grant_type: "refresh_token", refresh_token: c.refreshToken });
  const t = (await (await fetch(`${c.accountsUrl}/oauth/v2/token`, { method: "POST", body, cache: "no-store" })).json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!t.access_token) return null;
  const base = c.accountsUrl.replace("accounts.zoho", "analyticsapi.zoho") + "/restapi/v2";
  let orgId = process.env.ANALYTICS_ORG_ID ?? "";
  if (!orgId) {
    const o = (await fetch(`${base}/orgs`, { headers: { Authorization: `Zoho-oauthtoken ${t.access_token}` }, cache: "no-store" }).then((x) => x.json()).catch(() => null)) as { data?: { orgs?: { orgId: string; isDefault?: boolean }[] } } | null;
    const lista = o?.data?.orgs ?? [];
    orgId = (lista.find((x) => x.isDefault) ?? lista[0])?.orgId ?? "";
  }
  cache = { token: t.access_token, base, orgId, exp: Date.now() + (t.expires_in ?? 3600) * 1000 };
  return cache;
}


/** Exportación asíncrona (la vista no permite exportación síncrona): crea el trabajo, espera y descarga. */
async function exportar(a: { token: string; base: string; orgId: string }, cfg: Record<string, unknown>): Promise<unknown> {
  const h = { Authorization: `Zoho-oauthtoken ${a.token}`, "ZANALYTICS-ORGID": a.orgId };
  const bulk = `${a.base}/bulk/workspaces/${WORKSPACE}`;
  const leer = async (r: Response) => { const t = await r.text(); if (!r.ok) falla(r.status, t); return t; };
  const ini = JSON.parse(await leer(await fetch(`${bulk}/views/${VISTA}/data?CONFIG=${encodeURIComponent(JSON.stringify(cfg))}`, { headers: h, cache: "no-store" }))) as { data?: { jobId?: string } };
  const job = ini.data?.jobId;
  if (!job) throw Object.assign(new Error("Zoho Analytics no devolvió el trabajo de exportación."), { name: "AnalyticsError" });
  for (let i = 0; i < 50; i++) {
    await new Promise((ok) => setTimeout(ok, i < 5 ? 1000 : 2000));
    const st = JSON.parse(await leer(await fetch(`${bulk}/exportjobs/${job}`, { headers: h, cache: "no-store" }))) as { data?: { jobStatus?: string; jobCode?: string } };
    const s = String(st.data?.jobStatus ?? "").toUpperCase();
    if (s.includes("COMPLETED")) return JSON.parse(await leer(await fetch(`${bulk}/exportjobs/${job}/data`, { headers: h, cache: "no-store" })));
    if (s.includes("ERROR") || s.includes("FAIL")) throw Object.assign(new Error(`La exportación de Zoho Analytics falló (${st.data?.jobStatus}).`), { name: "AnalyticsError" });
  }
  throw Object.assign(new Error("Zoho Analytics tardó demasiado en preparar los datos. Intenta de nuevo en un minuto."), { name: "AnalyticsError" });
}
function falla(status: number, txt: string): never {
  if (txt.includes("7301") || txt.includes("SECURITY_NOT_PERMITTED")) throw Object.assign(new Error("La cuenta que conectó Zoho Analytics no tiene permiso para exportar la vista «Tickets por Cliente (CSS)». Pide al dueño de la vista que la comparta con permiso de exportar, o que alguien con ese permiso vuelva a conectar Analytics."), { name: "AnalyticsError" });
  throw Object.assign(new Error(`Zoho Analytics respondió ${status}: ${txt.slice(0, 300)}`), { name: "AnalyticsError" });
}

const q = (s: string) => s.replace(/'/g, "''");
/** Filas de la vista "Tickets por Cliente (CSS)" para una empresa (por nombre) y un mes ("2026-11"). */
/** Nombre de empresa comparable entre CRM y Analytics (sin tildes, puntuación ni "S.A.S."). */
export const normEmpresa = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
  .replace(/[.,]/g, "").replace(/\b(S ?A ?S|SAS|S ?A|LTDA|LIMITADA|E ?S ?P|SPA)\b/g, " ").replace(/[^A-Z0-9]+/g, " ").trim();
const memo = new Map<string, { at: number; filas: Record<string, string>[] }>();
/** Todo el mes de la vista, con caché de 10 minutos (la exportación asíncrona tarda). */
async function filasMes(a: { token: string; base: string; orgId: string }, mes: string) {
  const k = `analytics:mes:${mes}`;
  const m = memo.get(k);
  if (m && Date.now() - m.at < 600_000) return m.filas;
  const g = await store.getJSON<{ at: number; filas: Record<string, string>[] }>(k).catch(() => null);
  if (g && Date.now() - g.at < 600_000) { memo.set(k, g); return g.filas; }
  const filas = aFilas(await exportar(a, { responseFormat: "json", criteria: `"Mes"='${q(mes)}'` }));
  const v = { at: Date.now(), filas };
  memo.set(k, v); await store.setJSON(k, v).catch(() => {});
  return filas;
}
export async function filasInforme(empresas: string[], mes: string): Promise<Record<string, string>[]> {
  const a = await auth();
  if (!a) throw Object.assign(new Error("Zoho Analytics no está conectado."), { name: "AnalyticsNotConnected" });
  const buscadas = empresas.map((e) => ({ e, n: normEmpresa(e) }));
  const out: Record<string, string>[] = [];
  for (const r of await filasMes(a, mes)) {
    const emp = normEmpresa(String(r["Empresa"] ?? ""));
    if (buscadas.some((x) => x.n === emp)) { out.push(r); continue; }
    // Tickets asociados en Desk a otra cuenta, pero cuyo asunto nombra a la empresa (p. ej. "Enrolamientos: MIP INTERNACIONAL TRADING SAS Nit …").
    const asunto = ` ${normEmpresa(String(r["Asunto"] ?? ""))} `;
    const hit = buscadas.find((x) => x.n.length >= 6 && asunto.includes(` ${x.n} `));
    if (hit) out.push({ ...r, Empresa: hit.e, __cuentaDesk: String(r["Empresa"] ?? "") });
  }
  return out;
}
/** La API de Analytics devuelve {data:[…]} o {response:{result:{column_order,rows}}} según la versión. */
function aFilas(j: unknown): Record<string, string>[] {
  if (Array.isArray(j)) return j as Record<string, string>[];
  const o = j as { data?: Record<string, string>[]; response?: { result?: { column_order?: string[]; rows?: unknown[][] } } };
  if (Array.isArray(o.data)) return o.data;
  const r = o.response?.result;
  if (r?.column_order && r.rows) return r.rows.map((row) => Object.fromEntries(r.column_order!.map((c, i) => [c, String(row[i] ?? "")])));
  return [];
}
/** Nombres de empresas con tickets en la vista (para el selector), opcionalmente de un mes. */
export async function empresasAnalytics(mes?: string): Promise<string[]> {
  const a = await auth();
  if (!a) return [];
  const CONFIG = { responseFormat: "json", ...(mes ? { criteria: `"Mes"='${q(mes)}'` } : {}), selectedColumns: ["Empresa"] };
  const j = { data: aFilas(await exportar(a, CONFIG).catch(() => [])) } as { data?: { Empresa?: string }[] };
  return [...new Set((j.data ?? []).map((x) => String(x.Empresa ?? "").trim()).filter(Boolean))].sort();
}

/** Diagnóstico de la conexión (solo para quien puede activarla): org, columnas y una consulta de prueba. */
export async function diagnosticoAnalytics(empresa?: string, mes?: string) {
  const out: Record<string, unknown> = { conectado: !!(await analyticsActivo()) };
  const a = await auth().catch((e: Error) => { out.errorToken = e.message; return null; });
  if (!a) { out.token = false; return out; }
  out.base = a.base; out.orgId = a.orgId || "(vacío)";
  const pedir = async (cfg: Record<string, unknown>) => { const f = aFilas(await exportar(a, cfg)); return { filas: f.length, columnas: Object.keys(f[0] ?? {}), primera: f[0] ?? null }; };
  out.orgs = await fetch(`${a.base}/orgs`, { headers: { Authorization: `Zoho-oauthtoken ${a.token}` }, cache: "no-store" }).then(async (r) => ({ status: r.status, body: (await r.text()).slice(0, 500) })).catch((e: Error) => e.message);
  out.sinFiltro = await pedir({ responseFormat: "json", criteria: `"Mes"='${q(mes ?? "2026-11")}'` }).catch((e: Error) => e.message);
  if (mes && empresa) { const t = await filasMes(a, mes).catch(() => []); const n = normEmpresa(empresa); out.mesFilas = t.length; out.coincidencias = t.filter((r) => `${r["Asunto"]} ${r["Empresa"]} ${r["Número Ticket"]}`.toUpperCase().includes(empresa.toUpperCase()) || normEmpresa(String(r["Asunto"])).includes(n)).map((r) => ({ n: r["Número Ticket"], e: r["Empresa"], a: r["Asunto"] })).slice(0, 10); }
  if (empresa) out.conEmpresa = await pedir({ responseFormat: "json", criteria: `"Empresa" in ('${q(empresa)}') AND "Mes"='${q(mes ?? "2026-11")}'` }).catch((e: Error) => e.message);
  return out;
}

/** Busca vistas por nombre en los espacios de trabajo de Analytics (para ubicar fuentes como la de salud de clientes). */
export async function buscarVistas(q: string) {
  const a = await auth();
  if (!a) throw Object.assign(new Error("Zoho Analytics no está conectado."), { name: "AnalyticsNotConnected" });
  const h = { Authorization: `Zoho-oauthtoken ${a.token}`, "ZANALYTICS-ORGID": a.orgId };
  const get = async (p: string) => { const r = await fetch(`${a.base}${p}`, { headers: h, cache: "no-store" }); return r.ok ? r.json() : { error: r.status, body: (await r.text()).slice(0, 200) }; };
  const ws = await get("/workspaces");
  const lista: { workspaceId: string; workspaceName: string }[] = [...(ws?.data?.ownedWorkspaces ?? []), ...(ws?.data?.sharedWorkspaces ?? [])];
  const t = q.toLowerCase();
  const out: { ws: string; wsId: string; vista: string; id: string; tipo: string }[] = [];
  for (const w of lista.slice(0, 30)) {
    const v = await get(`/workspaces/${w.workspaceId}/views`);
    for (const x of (v?.data?.views ?? []) as { viewId: string; viewName: string; viewType: string }[])
      if (!t || x.viewName.toLowerCase().includes(t)) out.push({ ws: w.workspaceName, wsId: w.workspaceId, vista: x.viewName, id: x.viewId, tipo: x.viewType });
  }
  return { workspaces: lista.map((w) => w.workspaceName), vistas: out.slice(0, 200) };
}
