import { config } from "./config";
import { seal, unseal } from "./samu/seal";
import { store } from "./store";

/**
 * Lectura de tickets de Zoho Desk para Cartera CS.
 * La conexión la activa una vez alguien del grupo piloto en /api/cartera/activar-desk.
 */
type Conn = { email: string; refreshToken: string; accountsUrl: string; at: string };
const KEY = "zoho:desk";
const PURPOSE = "zoho-desk";

export async function guardarDesk(c: Omit<Conn, "at">) {
  await store.setJSON(KEY, { v: seal({ ...c, at: new Date().toISOString() }, PURPOSE) });
  cache = null;
}
async function leer(): Promise<Conn | null> {
  const raw = await store.getJSON<{ v: string }>(KEY).catch(() => null);
  return raw ? unseal<Conn>(raw.v, PURPOSE) : null;
}
export async function deskActivo() { const c = await leer(); return c ? { email: c.email, at: c.at } : null; }

let cache: { token: string; base: string; orgId: string; exp: number } | null = null;

async function auth() {
  if (cache && cache.exp > Date.now() + 60_000) return cache;
  const c = await leer();
  if (!c || !config.zoho.clientId || !config.zoho.clientSecret) return null;
  const body = new URLSearchParams({ client_id: config.zoho.clientId, client_secret: config.zoho.clientSecret, grant_type: "refresh_token", refresh_token: c.refreshToken });
  const r = await fetch(`${c.accountsUrl}/oauth/v2/token`, { method: "POST", body, cache: "no-store" });
  const t = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!t.access_token) return null;
  // Mismo centro de datos que las cuentas de Zoho: accounts.zoho.com → desk.zoho.com
  const base = c.accountsUrl.replace("accounts.zoho", "desk.zoho") + "/api/v1";
  let orgId = process.env.ZOHO_DESK_ORG_ID ?? "";
  if (!orgId) {
    const o = await fetch(`${base}/organizations`, { headers: { Authorization: `Zoho-oauthtoken ${t.access_token}` }, cache: "no-store" }).then((x) => x.json()).catch(() => null) as { data?: { id: string | number; isDefault?: boolean }[] } | null;
    const org = o?.data?.find((x) => x.isDefault) ?? o?.data?.[0];
    orgId = org ? String(org.id) : "";
  }
  cache = { token: t.access_token, base, orgId, exp: Date.now() + (t.expires_in ?? 3600) * 1000 };
  return cache;
}

export async function desk<T>(path: string): Promise<T | null> {
  const a = await auth();
  if (!a) throw Object.assign(new Error("Zoho Desk no está conectado."), { name: "DeskNotConnected" });
  for (let intento = 0; intento < 3; intento++) {
    const r = await fetch(`${a.base}${path}`, { headers: { Authorization: `Zoho-oauthtoken ${a.token}`, orgId: a.orgId }, cache: "no-store" });
    if (r.status === 204) return null;
    if (r.status === 429) { await new Promise((ok) => setTimeout(ok, 1500 * (intento + 1))); continue; }
    if (!r.ok) throw new Error(`Zoho Desk ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return (await r.json()) as T;
  }
  throw new Error("Zoho Desk está limitando las consultas. Intenta de nuevo en un minuto.");
}

/** Fila en el mismo formato que el Excel de tickets de la cartera (parseTickets). */
export type FilaTicket = {
  id: string; created: string; closed: string; accName: string; gvName: string; gvId: string; country: string; css: string; kam: string; segment: string;
  tip: string; channel: string; cat: string; sub: string; subEsp: string; status: string; open: boolean; esc: string; sup: string; owner: string;
  sla: number | null; age: string; asunto: string; resol: string; url: string; prioridad: string; forAcc?: string;
};
type T = Record<string, unknown> & { id: string; ticketNumber?: string; cf?: Record<string, string | null> };

const str = (v: unknown, n = 300) => (v == null ? "" : String(v)).slice(0, n);
/** Fecha local de Colombia como la guarda la cartera: 2026-12-10T09:30 */
const fecha = (v: unknown) => {
  const t = Date.parse(String(v ?? ""));
  if (!Number.isFinite(t)) return "";
  return new Date(t - 5 * 3600_000).toISOString().slice(0, 16);
};

export function aFila(t: T): FilaTicket {
  const cf = t.cf ?? {};
  const open = String(t.statusType ?? "").toLowerCase() !== "closed";
  const contacto = t.contact as { account?: { accountName?: string } } | undefined;
  const asignado = t.assignee as { firstName?: string; lastName?: string } | null | undefined;
  return {
    id: str(t.ticketNumber || t.id, 30), created: fecha(t.createdTime), closed: open ? "" : fecha(t.closedTime),
    accName: str(contacto?.account?.accountName ?? cf.cf_cuenta, 120), gvName: str(cf.cf_cuenta, 120), gvId: str(cf.cf_id_geovictoria, 20),
    country: str(cf.cf_pais, 40), css: str(cf.cf_lista_de_seleccion_1, 60), kam: str(cf.cf_kam_de_la_cuenta, 60), segment: str(cf.cf_tipo_de_cliente, 40),
    tip: str(cf.cf_tipologia, 40), channel: str(t.channel, 30), cat: str(t.category, 80), sub: str(t.subCategory, 80), subEsp: str(cf.cf_subcategoria_especifica, 80),
    status: open ? str(t.status, 40) : "Cerrado", open, esc: str(cf.cf_escala, 40), sup: "",
    owner: asignado ? `${asignado.firstName ?? ""} ${asignado.lastName ?? ""}`.trim() : "",
    sla: null, age: "", asunto: str(t.subject, 200), resol: str(t.resolution, 300), url: str(t.webUrl, 200), prioridad: str(t.priority, 30),
  };
}

const UN_ANIO = 365 * 864e5;

/** Busca los tickets del último año (los abiertos de antes se recuperan por número en ticketsDeCuenta). */
async function buscar(param: string): Promise<T[]> {
  const out = new Map<string, T>();
  const desde = Date.now() - UN_ANIO;
  for (let from = 0; from < 1000; from += 100) {
    const d = await desk<{ data?: T[] }>(`/tickets/search?${param}&sortBy=-createdTime&limit=100&from=${from}`);
    const lista = d?.data ?? [];
    lista.forEach((x) => out.set(x.id, x));
    if (lista.length < 100 || lista.some((x) => Date.parse(String(x.createdTime)) < desde)) break;
  }
  return [...out.values()].filter((x) => String(x.statusType).toLowerCase() !== "closed" || Date.parse(String(x.createdTime)) >= desde);
}

export type CuentaDesk = { id: string; names: string[]; gvIds: string[]; numeros: string[] };

/** Tickets de una cuenta de la cartera, ya en formato de fila. `numeros`: tickets que la cartera tiene abiertos (para saber su estado real). */
export async function ticketsDeCuenta(c: CuentaDesk): Promise<FilaTicket[]> {
  const out = new Map<string, FilaTicket>();
  const add = (xs: T[]) => xs.forEach((x) => { const f = aFila(x); out.set(f.id, { ...f, forAcc: c.id }); });
  for (const n of [...new Set(c.names.map((x) => x.trim()).filter((x) => x.length >= 3))].slice(0, 3)) add(await buscar(`accountName=${encodeURIComponent(n)}`));
  for (const g of [...new Set(c.gvIds)].slice(0, 5)) add(await buscar(`customField1=${encodeURIComponent(`cf_id_geovictoria:${g}`)}`));
  const faltan = c.numeros.filter((n) => !out.has(n)).slice(0, 50);
  for (let i = 0; i < faltan.length; i += 10) {
    const d = await desk<{ data?: T[] }>(`/tickets/search?${faltan.slice(i, i + 10).map((n) => `ticketNumber=${encodeURIComponent(n)}`).join("&")}&limit=100`);
    add(d?.data ?? []);
  }
  return [...out.values()];
}

/** Descarga un adjunto de Zoho Desk (solo rutas de adjuntos de tickets). */
export async function deskArchivo(path: string): Promise<Response> {
  if (!/^\/tickets\/\d+\/(threads\/\d+\/)?attachments\/\d+\/content$/.test(path)) throw new Error("Ruta de adjunto no válida.");
  const a = await auth();
  if (!a) throw Object.assign(new Error("Zoho Desk no está conectado."), { name: "DeskNotConnected" });
  return fetch(`${a.base}${path}`, { headers: { Authorization: `Zoho-oauthtoken ${a.token}`, orgId: a.orgId }, cache: "no-store" });
}
