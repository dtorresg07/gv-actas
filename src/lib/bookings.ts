import { config } from "./config";
import { seal, unseal } from "./samu/seal";
import { store } from "./store";

/**
 * Lectura de citas de Zoho Bookings (API v1, fetchappointment) para que la Mesa sepa
 * la fecha y hora que el cliente reservó, sin pedírsela de nuevo.
 * La conexión la activa una vez alguien del grupo piloto en /api/clientes/activar-bookings.
 */

type Conn = { email: string; refreshToken: string; accountsUrl: string; apiDomain: string; at: string };
const KEY = "zoho:bookings";
const PURPOSE = "zoho-bookings";

export async function guardarBookings(c: Omit<Conn, "at">) {
  await store.setJSON(KEY, { v: seal({ ...c, at: new Date().toISOString() }, PURPOSE) });
  cache = null;
}
export async function bookingsActivo(): Promise<{ email: string; at: string } | null> {
  const raw = await store.getJSON<{ v: string }>(KEY).catch(() => null);
  const c = raw ? unseal<Conn>(raw.v, PURPOSE) : null;
  return c ? { email: c.email, at: c.at } : null;
}

let cache: { token: string; apiDomain: string; exp: number } | null = null;

async function auth(): Promise<{ token: string; apiDomain: string } | null> {
  if (cache && cache.exp > Date.now() + 60_000) return cache;
  const raw = await store.getJSON<{ v: string }>(KEY).catch(() => null);
  const c = raw ? unseal<Conn>(raw.v, PURPOSE) : null;
  if (!c || !config.zoho.clientId || !config.zoho.clientSecret) return null;
  const body = new URLSearchParams({ client_id: config.zoho.clientId, client_secret: config.zoho.clientSecret, grant_type: "refresh_token", refresh_token: c.refreshToken });
  const r = await fetch(`${c.accountsUrl}/oauth/v2/token`, { method: "POST", body, cache: "no-store" });
  const t = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; api_domain?: string };
  if (!t.access_token) return null;
  cache = { token: t.access_token, apiDomain: t.api_domain ?? c.apiDomain, exp: Date.now() + (t.expires_in ?? 3600) * 1000 };
  return cache;
}

const MES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Fecha en hora de Colombia con el formato de Bookings: 04-Dec-2026 17:30:00 */
function fmt(ms: number) {
  const d = new Date(ms - 5 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}-${MES[d.getUTCMonth()]}-${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:00`;
}
/** "18-Dec-2026 10:30:00" (hora de Colombia) → ISO con -05:00 */
export function aIso(s: string): string | null {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(s ?? "").trim());
  if (!m) return null;
  const mi = MES.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
  if (mi < 0) return null;
  const p = (n: string | number) => String(n).padStart(2, "0");
  return `${m[3]}-${p(mi + 1)}-${p(m[1])}T${p(m[4])}:${m[5]}:${m[6] ?? "00"}-05:00`;
}

export type Cita = { booking_id: string; start_time: string; inicio: string | null; duracion?: string; staff_name?: string; service_name?: string; status?: string };
type Raw = Record<string, unknown> & { booking_id?: string; customer_email?: string; customer_contact_no?: string; start_time?: string; duration?: string; staff_name?: string; service_name?: string; status?: string };

const dig = (s: unknown) => String(s ?? "").replace(/\D/g, "").replace(/^57(?=\d{10}$)/, "");

/** Citas próximas del cliente (por correo o teléfono) en los próximos 120 días. null = Bookings no conectado. */
export async function citasDelCliente(q: { email: string; emails?: string[]; telefono?: string }): Promise<Cita[] | null> {
  const a = await auth();
  if (!a) return null;
  const emails = new Set([q.email, ...(q.emails ?? [])].map((e) => String(e ?? "").trim().toLowerCase()).filter(Boolean));
  const tel = dig(q.telefono);
  const now = Date.now();
  const out: Cita[] = [];
  for (let page = 1; page <= 8; page++) {
    const data = { from_time: fmt(now - 2 * 3600_000), to_time: fmt(now + 120 * 86400_000), page, per_page: 100, need_customer_more_info: false };
    const body = new URLSearchParams({ data: JSON.stringify(data) });
    const r = await fetch(`${a.apiDomain}/bookings/v1/json/fetchappointment`, {
      method: "POST", headers: { Authorization: `Zoho-oauthtoken ${a.token}` }, body, cache: "no-store",
    });
    if (r.status === 401) { cache = null; return null; }
    const j = (await r.json().catch(() => ({}))) as { response?: { returnvalue?: { response?: Raw[]; next_page_available?: boolean }; status?: string } };
    const list = j.response?.returnvalue?.response ?? [];
    for (const x of list) {
      const okMail = emails.has(String(x.customer_email ?? "").trim().toLowerCase());
      const okTel = tel.length >= 7 && dig(x.customer_contact_no).endsWith(tel.slice(-10));
      if (!okMail && !okTel) continue;
      if (/cancel/i.test(String(x.status ?? ""))) continue;
      out.push({
        booking_id: String(x.booking_id ?? ""), start_time: String(x.start_time ?? ""), inicio: aIso(String(x.start_time ?? "")),
        duracion: x.duration ? String(x.duration) : undefined, staff_name: x.staff_name ? String(x.staff_name) : undefined,
        service_name: x.service_name ? String(x.service_name) : undefined, status: x.status ? String(x.status) : undefined,
      });
    }
    if (!j.response?.returnvalue?.next_page_available || !list.length) break;
  }
  return out.filter((c) => c.booking_id);
}

/* ---------- Pase del cliente invitado (para consultar solo sus propias citas) ---------- */
const PASE = "cliente-pase";
export type Pase = { email: string; telefono: string; empresa: string; exp: number };
export const crearPase = (p: Omit<Pase, "exp">) => seal({ ...p, exp: Date.now() + 12 * 3600_000 }, PASE);
export function leerPase(v: string | undefined): Pase | null {
  const p = unseal<Pase>(v, PASE);
  return p && p.exp > Date.now() ? p : null;
}

/** Diagnóstico sin datos personales: ¿responde Bookings y con qué campos vienen las citas? */
export async function probarBookings(): Promise<Record<string, unknown>> {
  const a = await auth();
  if (!a) return { activo: false };
  const now = Date.now();
  const data = { from_time: fmt(now - 2 * 3600_000), to_time: fmt(now + 60 * 86400_000), page: 1, per_page: 20 };
  const r = await fetch(`${a.apiDomain}/bookings/v1/json/fetchappointment`, {
    method: "POST", headers: { Authorization: `Zoho-oauthtoken ${a.token}` }, body: new URLSearchParams({ data: JSON.stringify(data) }), cache: "no-store",
  });
  const j = (await r.json().catch(() => ({}))) as { response?: { returnvalue?: { response?: Raw[] }; status?: string; errormessage?: string } };
  const list = j.response?.returnvalue?.response ?? [];
  return { activo: true, http: r.status, estado: j.response?.status ?? null, error: j.response?.errormessage ?? null, citas: list.length, campos: list[0] ? Object.keys(list[0]).sort() : [], ejemploInicio: list[0]?.start_time ?? null, inicioLeido: list[0] ? aIso(String(list[0].start_time ?? "")) : null };
}
