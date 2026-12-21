import crypto from "node:crypto";
import { config } from "./config";
import { seal, unseal } from "./samu/seal";
import { store } from "./store";

/**
 * Acceso de clientes: buscan su empresa en Zoho CRM por NIT y dejan sus datos de contacto.
 * La búsqueda usa una conexión de Zoho de solo lectura para Cuentas:
 *   1. ZOHO_DIRECTORIO_REFRESH_TOKEN (variable de Vercel), o
 *   2. el token de equipo (ZOHO_REFRESH_TOKEN), o
 *   3. la conexión que un usuario del grupo piloto activa en /api/clientes/activar.
 * Sin ninguna, usa el directorio cifrado de la Mesa (/mesa/nits.json): empresa y CSS, sin id de cuenta.
 */

export type CuentaCliente = { id?: string; name: string; css?: string; kam?: string; nit: string };
export type RegistroCliente = {
  nit: string; cuenta: CuentaCliente; nombre: string; correo: string; cargo: string; telefono: string;
  creado: string; actualizado: string; ip?: string;
};

type Delegada = { email: string; refreshToken: string; accountsUrl: string; apiDomain: string; at: string };
const DELEGADA_KEY = "zoho:directorio";
const PURPOSE = "zoho-directorio";

export const soloDigitos = (s: string) => String(s ?? "").replace(/\D/g, "");

/** Variantes del NIT: completo y sin dígito de verificación (Colombia: 9 dígitos + DV). */
export function variantesNit(nit: string): string[] {
  const d = soloDigitos(nit);
  const out = new Set<string>([d]);
  if (d.length === 10) out.add(d.slice(0, 9));
  return [...out].filter((x) => x.length >= 6 && x.length <= 15);
}

export async function guardarDelegada(c: { email: string; refreshToken: string; accountsUrl: string; apiDomain: string }) {
  await store.setJSON(DELEGADA_KEY, { v: seal({ ...c, at: new Date().toISOString() }, PURPOSE) });
}
export async function delegadaActiva(): Promise<{ email: string; at: string } | null> {
  const raw = await store.getJSON<{ v: string }>(DELEGADA_KEY).catch(() => null);
  const d = raw ? unseal<Delegada>(raw.v, PURPOSE) : null;
  return d ? { email: d.email, at: d.at } : null;
}

let cache: { token: string; apiDomain: string; exp: number } | null = null;

async function refrescar(accountsUrl: string, refreshToken: string) {
  const body = new URLSearchParams({ client_id: config.zoho.clientId, client_secret: config.zoho.clientSecret, grant_type: "refresh_token", refresh_token: refreshToken });
  const r = await fetch(`${accountsUrl}/oauth/v2/token`, { method: "POST", body, cache: "no-store" });
  return (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; api_domain?: string };
}

/** Acceso de Zoho para buscar cuentas; null si no hay ninguna conexión configurada. */
async function directorioAuth(): Promise<{ token: string; apiDomain: string } | null> {
  if (cache && cache.exp > Date.now() + 60_000) return cache;
  let rt = process.env.ZOHO_DIRECTORIO_REFRESH_TOKEN || config.zoho.refreshToken;
  let accountsUrl = config.zoho.accountsUrl;
  let apiDomain = config.zoho.apiDomain;
  if (!rt) {
    const raw = await store.getJSON<{ v: string }>(DELEGADA_KEY).catch(() => null);
    const d = raw ? unseal<Delegada>(raw.v, PURPOSE) : null;
    if (!d) return null;
    rt = d.refreshToken; accountsUrl = d.accountsUrl; apiDomain = d.apiDomain;
  }
  if (!config.zoho.clientId || !config.zoho.clientSecret) return null;
  const t = await refrescar(accountsUrl, rt);
  if (!t.access_token) return null;
  cache = { token: t.access_token, apiDomain: t.api_domain ?? apiDomain, exp: Date.now() + (t.expires_in ?? 3600) * 1000 };
  return cache;
}

type Row = { id: string; Account_Name?: string; CSS_Asignado?: string | null; KAM_Asociado?: unknown };
const texto = (v: unknown) => (typeof v === "string" ? v : v && typeof v === "object" && "name" in v ? String((v as { name?: string }).name ?? "") : "").trim();

async function buscarEnZoho(nit: string): Promise<CuentaCliente[] | null> {
  const auth = await directorioAuth();
  if (!auth) return null;
  const found = new Map<string, CuentaCliente>();
  for (const v of variantesNit(nit)) {
    for (const campo of ["RUT_Empresa", "Rut_ID_de_Facturaci_n"]) {
      const crit = encodeURIComponent(`(${campo}:equals:${v})`);
      const r = await fetch(`${auth.apiDomain}/crm/v8/Accounts/search?criteria=${crit}&fields=Account_Name,CSS_Asignado,KAM_Asociado&per_page=10`, {
        headers: { Authorization: `Zoho-oauthtoken ${auth.token}` }, cache: "no-store",
      });
      if (r.status === 204) continue;
      if (r.status === 401) { cache = null; return null; }
      const d = (await r.json().catch(() => ({}))) as { data?: Row[] };
      for (const a of d.data ?? []) if (a.Account_Name) found.set(a.id, { id: a.id, name: a.Account_Name, css: a.CSS_Asignado ?? undefined, kam: texto(a.KAM_Asociado) || undefined, nit: v });
    }
    if (found.size) break;
  }
  return [...found.values()];
}

/** Directorio cifrado de la Mesa: solo se abre con el NIT exacto. */
async function buscarEnDirectorio(nit: string, origin: string): Promise<CuentaCliente[]> {
  const r = await fetch(new URL("/mesa/nits.json", origin), { cache: "no-store" }).catch(() => null);
  if (!r?.ok) return [];
  const dir = (await r.json()) as { s: string; i: number; d: Record<string, string> };
  for (const v of variantesNit(nit)) {
    const bits = crypto.pbkdf2Sync(`nit:${v}`, dir.s, dir.i, 41, "sha256");
    const blob = dir.d[bits.subarray(0, 9).toString("base64url")];
    if (!blob) continue;
    const raw = Buffer.from(blob, "base64");
    const dec = crypto.createDecipheriv("aes-256-gcm", bits.subarray(9, 41), raw.subarray(0, 12));
    dec.setAuthTag(raw.subarray(raw.length - 16));
    const j = JSON.parse(Buffer.concat([dec.update(raw.subarray(12, raw.length - 16)), dec.final()]).toString("utf8")) as { e?: string; c?: string; id?: string; k?: string };
    if (j.e) return [{ id: j.id, name: j.e, css: j.c, kam: j.k || undefined, nit: v }];
  }
  return [];
}

export async function buscarCuentaPorNit(nit: string, origin: string): Promise<{ cuentas: CuentaCliente[]; fuente: "crm" | "directorio" }> {
  const crm = await buscarEnZoho(nit).catch(() => null);
  if (crm) return { cuentas: crm, fuente: "crm" };
  return { cuentas: await buscarEnDirectorio(nit, origin).catch(() => []), fuente: "directorio" };
}

export async function guardarRegistro(r: RegistroCliente) {
  const key = `cliente:${r.correo.toLowerCase()}`;
  const prev = await store.getJSON<RegistroCliente>(key).catch(() => null);
  const reg = { ...r, creado: prev?.creado ?? r.creado };
  await store.setJSON(key, reg);
  await store.sadd("clientes:index", r.correo.toLowerCase());
  if (r.cuenta.id) await store.sadd(`clientes:cuenta:${r.cuenta.id}`, r.correo.toLowerCase());
  return reg;
}
