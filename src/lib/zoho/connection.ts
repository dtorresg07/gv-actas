import crypto from "node:crypto";
import { cookies } from "next/headers";
import { config } from "../config";
import { seal, unseal } from "../samu/seal";

/**
 * Conexión de Zoho de cada persona (OAuth con su propia cuenta).
 * El acceso vive cifrado en una cookie de su navegador; el servidor no guarda nada.
 * Así cada tarea queda creada por quien generó el acta y respeta sus permisos en Zoho.
 */
export type ZohoConnection = { email: string; refreshToken: string; accessToken: string; exp: number; apiDomain: string; accountsUrl: string };

const CONN_COOKIE = "gv_zoho";
export const FLOW_COOKIE = "gv_zoho_flow";
const PURPOSE = "zoho-connection";
export const SCOPES = "ZohoCRM.modules.ALL,ZohoCRM.users.READ,ZohoCRM.settings.fields.READ";

export class ZohoNotConnected extends Error {
  constructor() { super("Conecta tu cuenta de Zoho para crear tareas en CSS Tareas."); this.name = "ZohoNotConnected"; }
}

/** Modo por persona: hay app de Zoho (Client ID y Secret) pero no un token de equipo. */
export const perUserMode = () => !!(config.zoho.clientId && config.zoho.clientSecret && !config.zoho.refreshToken);

export const cookieOpts = (maxAge: number) => ({ httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge });

export function readZoho(email: string): ZohoConnection | null {
  const c = unseal<ZohoConnection>(cookies().get(CONN_COOKIE)?.value, PURPOSE);
  return c && c.email === email.toLowerCase() ? c : null;
}
export function saveZoho(c: ZohoConnection) { cookies().set(CONN_COOKIE, seal(c, PURPOSE), cookieOpts(60 * 60 * 24 * 180)); }
export function clearZoho() { cookies().delete(CONN_COOKIE); }

export function redirectUri(req: Request) {
  return new URL("/api/zoho/callback", process.env.NEXTAUTH_URL ?? req.url).toString();
}

export const BOOKINGS_SCOPE = "zohobookings.data.CREATE";
export const DESK_SCOPE = "Desk.tickets.READ,Desk.search.READ,Desk.basic.READ";
export const ANALYTICS_SCOPE = "ZohoAnalytics.data.read,ZohoAnalytics.metadata.read";

export const LOGIN_SCOPE = `${SCOPES},AaaServer.profile.READ`;
export function startFlow(req: Request, email: string, kind: "crm" | "bookings" | "desk" | "analytics" | "login" = "crm", consentir = false): string {
  const state = crypto.randomBytes(16).toString("base64url");
  cookies().set(FLOW_COOKIE, seal({ state, email, kind, c: consentir }, "zoho-flow"), cookieOpts(600));
  const q = new URLSearchParams({
    scope: kind === "login" ? LOGIN_SCOPE : kind === "bookings" ? BOOKINGS_SCOPE : kind === "desk" ? DESK_SCOPE : kind === "analytics" ? ANALYTICS_SCOPE : SCOPES, client_id: config.zoho.clientId, response_type: "code", access_type: "offline",
    prompt: "consent", redirect_uri: redirectUri(req), state,
  });
  if (kind === "login" && !consentir) q.delete("prompt"); // ingreso diario: sin volver a pedir permisos cada vez
  return `${config.zoho.accountsUrl}/oauth/v2/auth?${q}`;
}

type TokenResponse = { access_token?: string; refresh_token?: string; expires_in?: number; api_domain?: string; error?: string };

async function tokenRequest(accountsUrl: string, params: Record<string, string>): Promise<TokenResponse> {
  const body = new URLSearchParams({ client_id: config.zoho.clientId, client_secret: config.zoho.clientSecret, ...params });
  const res = await fetch(`${accountsUrl}/oauth/v2/token`, { method: "POST", body });
  return (await res.json()) as TokenResponse;
}

/** Zoho indica en el regreso el servidor de cuentas de la persona (EE. UU., UE, etc.); solo se aceptan dominios de Zoho. */
function safeAccounts(server: string | null): string {
  if (server && /^https:\/\/accounts\.zoho\.[a-z.]+$/.test(server)) return server;
  return config.zoho.accountsUrl;
}

/** Cambia el código de Zoho por tokens (sin guardarlos). */
export async function exchangeCode(req: Request, code: string, accountsServer: string | null) {
  const accountsUrl = safeAccounts(accountsServer);
  const t = await tokenRequest(accountsUrl, { grant_type: "authorization_code", code, redirect_uri: redirectUri(req) });
  if (!t.access_token || !t.refresh_token) throw new Error(`Zoho OAuth: ${t.error ?? "sin token"}`);
  return { refreshToken: t.refresh_token, accessToken: t.access_token, apiDomain: t.api_domain ?? config.zoho.apiDomain, accountsUrl };
}

export async function finishFlow(req: Request, email: string, code: string, accountsServer: string | null) {
  const accountsUrl = safeAccounts(accountsServer);
  const t = await tokenRequest(accountsUrl, { grant_type: "authorization_code", code, redirect_uri: redirectUri(req) });
  if (!t.access_token || !t.refresh_token) throw new Error(`Zoho OAuth: ${t.error ?? "sin token"}`);
  saveZoho({
    email: email.toLowerCase(), refreshToken: t.refresh_token, accessToken: t.access_token,
    exp: Date.now() + (t.expires_in ?? 3600) * 1000, apiDomain: t.api_domain ?? config.zoho.apiDomain, accountsUrl,
  });
}

/** Ingreso con Zoho: datos de la cuenta que autorizó (correo y nombre) y su conexión al CRM. */
export async function loginConZoho(req: Request, code: string, accountsServer: string | null) {
  const accountsUrl = safeAccounts(accountsServer);
  const t = await tokenRequest(accountsUrl, { grant_type: "authorization_code", code, redirect_uri: redirectUri(req) });
  if (!t.access_token) throw new Error(`Zoho OAuth: ${t.error ?? "sin token"}`);
  const r = await fetch(`${accountsUrl}/oauth/user/info`, { headers: { Authorization: `Zoho-oauthtoken ${t.access_token}` }, cache: "no-store" });
  const u = (await r.json().catch(() => ({}))) as { Email?: string; Display_Name?: string; First_Name?: string; Last_Name?: string };
  const email = String(u.Email ?? "").trim().toLowerCase();
  if (!email) throw new Error("Zoho no entregó el correo de la cuenta.");
  const name = (u.Display_Name || [u.First_Name, u.Last_Name].filter(Boolean).join(" ") || "").trim();
  return { email, name, conexion: !t.refresh_token ? null : { refreshToken: t.refresh_token, accessToken: t.access_token, exp: Date.now() + (t.expires_in ?? 3600) * 1000, apiDomain: t.api_domain ?? config.zoho.apiDomain, accountsUrl } };
}

/** Acceso vigente de la persona; lo renueva si venció. */
export async function userAuth(email: string): Promise<{ token: string; apiDomain: string }> {
  const c = readZoho(email);
  if (!c) throw new ZohoNotConnected();
  if (c.exp < Date.now() + 60_000) {
    const t = await tokenRequest(c.accountsUrl, { grant_type: "refresh_token", refresh_token: c.refreshToken });
    if (!t.access_token) { clearZoho(); throw new ZohoNotConnected(); }
    c.accessToken = t.access_token;
    c.exp = Date.now() + (t.expires_in ?? 3600) * 1000;
    if (t.api_domain) c.apiDomain = t.api_domain;
    saveZoho(c);
  }
  return { token: c.accessToken, apiDomain: c.apiDomain };
}
