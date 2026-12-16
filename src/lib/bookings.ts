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
/** Diferencia con UTC (en minutos) de una zona horaria IANA en un instante dado. */
function offsetMin(tz: string, utcMs: number): number | null {
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
    const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
    return Math.round((asUtc - utcMs) / 60000);
  } catch { return null; }
}
/**
 * Fecha de Bookings → ISO con su desfase real. Acepta "18-Dec-2026 10:30:00" o "2026-12-18 10:30:00".
 * `tz` es la zona en la que viene la hora (Bookings da start_time en la zona del CSS, que puede ser Chile).
 * Sin zona, se asume hora de Colombia.
 */
export function aIso(s: string, tz?: string): string | null {
  const t = String(s ?? "").trim();
  let y: number, mo: number, d: number, h: number, mi: number, se: number;
  const a = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t);
  const b = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t);
  if (a) {
    const m = MES.findIndex((x) => x.toLowerCase() === a[2].toLowerCase());
    if (m < 0) return null;
    [y, mo, d, h, mi, se] = [+a[3], m, +a[1], +a[4], +a[5], +(a[6] ?? 0)];
  } else if (b) {
    [y, mo, d, h, mi, se] = [+b[1], +b[2] - 1, +b[3], +b[4], +b[5], +(b[6] ?? 0)];
  } else return null;
  const local = Date.UTC(y, mo, d, h, mi, se);
  let off = -300; // Colombia
  if (tz) { const o1 = offsetMin(tz, local); if (o1 !== null) { const o2 = offsetMin(tz, local - o1 * 60000); off = o2 ?? o1; } }
  const ms = local - off * 60000;
  const bog = new Date(ms - 5 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${bog.getUTCFullYear()}-${p(bog.getUTCMonth() + 1)}-${p(bog.getUTCDate())}T${p(bog.getUTCHours())}:${p(bog.getUTCMinutes())}:${p(bog.getUTCSeconds())}-05:00`;
}
/** Inicio de una cita en hora de Colombia, usando la zona que informa Bookings. */
export function inicioCita(x: Record<string, unknown>): string | null {
  // 1) La hora ISO con desfase que entrega Bookings (la más confiable).
  const iso = String(x.iso_start_time ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:?\d{2}|Z)$/.test(iso)) {
    const ms = Date.parse(iso);
    if (!isNaN(ms)) { const b = new Date(ms - 5 * 3600_000); const p = (n: number) => String(n).padStart(2, "0"); return `${b.getUTCFullYear()}-${p(b.getUTCMonth() + 1)}-${p(b.getUTCDate())}T${p(b.getUTCHours())}:${p(b.getUTCMinutes())}:${p(b.getUTCSeconds())}-05:00`; }
  }
  // 2) Hora con su zona (Bookings a veces agrega texto: "America/Santiago GMT -03:00").
  const zona = (v: unknown) => String(v ?? "").trim().split(/\s+/)[0] || undefined;
  const c = x.customer_booking_start_time ? aIso(String(x.customer_booking_start_time), zona(x.customer_booking_time_zone)) : null;
  return c ?? aIso(String(x.start_time ?? ""), zona(x.time_zone));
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
        booking_id: String(x.booking_id ?? ""), start_time: String(x.start_time ?? ""), inicio: inicioCita(x),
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
  return { activo: true, http: r.status, estado: j.response?.status ?? null, error: j.response?.errormessage ?? null, citas: list.length, campos: list[0] ? Object.keys(list[0]).sort() : [], ejemploInicio: list[0]?.start_time ?? null, ejemploIso: list[0]?.iso_start_time ?? null, inicioLeido: list[0] ? inicioCita(list[0]) : null, zona: list[0]?.time_zone ?? null, zonaCliente: list[0]?.customer_booking_time_zone ?? null };
}
