/**
 * Tickets de soporte (Zoho Desk) de la cartera de un CSS, asociados a su cuenta de Zoho CRM:
 *  - Enviados por el cliente: el correo del ticket es de un contacto de la cuenta en el CRM, o el ticket trae el NIT de la cuenta.
 *  - Creados por el CSS: el correo del ticket es de GeoVictoria; la empresa se toma del NIT (campo o asunto) o del ID GeoVictoria.
 */
import { sinNumero } from "./informe";
import { desk } from "./desk";
import { emailVariants } from "./config";
import { zohoApi, type ZohoAuth } from "./integrations/zoho";
import { cuentasPorNits, nitBase } from "./actualizador/zoho";

type T = Record<string, unknown> & { id: string; ticketNumber?: string; cf?: Record<string, string | null> };
export type CuentaRef = { crmId: string; name: string; kam: string; css: string; segment: string };
export type TicketSoporte = {
  id: string; deskId: string; url: string; asunto: string; estado: string; abierto: boolean; vencido: boolean; prioridad: string;
  canal: string; departamento: string; creado: string; cerrado: string; asignado: string; categoria: string; sub: string; tipologia: string;
  /** Categoría de consulta, igual que en el Informe de Gestión: "Tipología - Categoría - Subcategoría" sin la numeración de Zoho. */
  motivo: string;
  correo: string; contacto: string; origen: "cliente" | "css"; creadoPor: string; nit: string; gvId: string;
  cuenta: CuentaRef | null; via: "correo" | "nit" | "id gv" | "cuenta desk" | "";
};

/** Categoría unificada del ticket: "Tipología - Categoría - Subcategoría", sin la numeración de Zoho (como en el Informe de Gestión). */
export function motivoDe(tip: string, cat: string, sub: string): string {
  const c = sinNumero(cat), sc = sinNumero(sub);
  if (!tip && !c && !sc) return "Sin tipología";
  return [tip || "Sin tipología", c || "Sin categoría", sc].filter(Boolean).join(" - ");
}
const s = (v: unknown, n = 200) => (v == null ? "" : String(v)).trim().slice(0, n);
const GV = /@(geovictoria|geo-victoria)\.(com|pro|cl|co|mx|pe)$/i;
/** NIT escrito en el asunto: "Nit 9005055321", "NIT: 901.390.666-1". */
export function nitDeTexto(t: string): string {
  const m = t.match(/\bnit\b\s*[:.#]?\s*([\d.\s-]{6,16})/i);
  return m ? nitBase(m[1].replace(/[.\s]/g, "")) : "";
}

export function aTicket(t: T, cuenta: CuentaRef | null, via: TicketSoporte["via"]): TicketSoporte {
  const cf = t.cf ?? {};
  const correo = s(t.email || (t.contact as { email?: string } | undefined)?.email, 160).toLowerCase();
  const ct = t.contact as { firstName?: string; lastName?: string } | undefined;
  const as = t.assignee as { firstName?: string; lastName?: string } | null | undefined;
  const css = GV.test(correo);
  const abierto = s(t.statusType).toLowerCase() !== "closed";
  return {
    id: s(t.ticketNumber || t.id, 30), deskId: t.id, url: s(t.webUrl, 300), asunto: s(t.subject, 250), estado: abierto ? s(t.status, 40) : "Cerrado", abierto,
    vencido: abierto && String(t.isOverDue) === "true", prioridad: s(t.priority, 30), canal: s(t.channel, 30),
    departamento: s((t.department as { name?: string } | undefined)?.name, 60), creado: s(t.createdTime, 30), cerrado: abierto ? "" : s(t.closedTime, 30),
    asignado: as ? `${as.firstName ?? ""} ${as.lastName ?? ""}`.trim() : "", categoria: s(t.category, 80), sub: s(cf.cf_subcategoria_especifica || t.subCategory, 100),
    tipologia: s(cf.cf_tipologia, 40), motivo: motivoDe(s(cf.cf_tipologia, 40), s(t.category, 80), s(t.subCategory, 100)), correo, contacto: ct ? `${ct.firstName ?? ""} ${ct.lastName ?? ""}`.trim() : "",
    origen: css ? "css" : "cliente", creadoPor: css ? s(ct ? `${ct.firstName ?? ""} ${ct.lastName ?? ""}`.trim() : correo, 80) : "",
    nit: nitBase(s(cf.cf_rut_id_empresa || cf.cf_rut)) || nitDeTexto(s(t.subject)), gvId: s(cf.cf_id_geovictoria, 20), cuenta, via,
  };
}

/** Tickets de una búsqueda de Desk, del más nuevo al más viejo, hasta `desde`. */
async function buscar(param: string, desde: number, max = 500): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < Math.min(max, 1000); from += 100) {
    const d = await desk<{ data?: T[] }>(`/tickets/search?${param}&sortBy=-createdTime&limit=100&from=${from}`);
    const lista = d?.data ?? [];
    out.push(...lista.filter((x) => Date.parse(String(x.createdTime)) >= desde));
    if (lista.length < 100 || lista.some((x) => Date.parse(String(x.createdTime)) < desde)) break;
  }
  return out;
}

export type CuentaBusqueda = CuentaRef & { nit: string; emails: string[]; gvIds: string[] };

/** Tickets enviados a soporte por los contactos de una cuenta (por correo) o con su NIT. */
export async function ticketsDeCuentas(cuentas: CuentaBusqueda[], dias: number): Promise<TicketSoporte[]> {
  const desde = Date.now() - dias * 864e5;
  const out = new Map<string, TicketSoporte>();
  for (const c of cuentas) {
    const ref: CuentaRef = { crmId: c.crmId, name: c.name, kam: c.kam, css: c.css, segment: c.segment };
    const emails = [...new Set(c.emails.map((e) => e.trim().toLowerCase()).filter((e) => /@/.test(e) && !GV.test(e)))].slice(0, 60);
    for (let i = 0; i < emails.length; i += 10) {
      const q = `email=${encodeURIComponent(emails.slice(i, i + 10).join(","))}`;
      for (const t of await buscar(q, desde)) if (!out.has(t.id)) out.set(t.id, aTicket(t, ref, "correo"));
    }
    if (c.nit) for (const t of await buscar(`customField1=${encodeURIComponent(`cf_rut_id_empresa:${c.nit}`)}`, desde)) if (!out.has(t.id)) out.set(t.id, aTicket(t, ref, "nit"));
    for (const g of c.gvIds.slice(0, 5)) for (const t of await buscar(`customField1=${encodeURIComponent(`cf_id_geovictoria:${g}`)}`, desde, 300)) if (!out.has(t.id)) out.set(t.id, aTicket(t, ref, "id gv"));
  }
  return [...out.values()];
}

/** Datos de las cuentas del CRM (KAM, CSS, tipo de cliente) por id. */
export async function cuentasInfo(auth: ZohoAuth, ids: string[]): Promise<Map<string, CuentaRef>> {
  const out = new Map<string, CuentaRef>();
  const u = [...new Set(ids)];
  for (let i = 0; i < u.length; i += 100) {
    const d = await zohoApi<{ data?: { id: string; Account_Name?: string; KAM_Asociado?: string; CSS_Asignado?: string; Tipo_de_Cliente?: string }[] }>(auth, `/Accounts?ids=${u.slice(i, i + 100).join(",")}&fields=Account_Name,KAM_Asociado,CSS_Asignado,Tipo_de_Cliente`).catch(() => null);
    for (const a of d?.data ?? []) out.set(a.id, { crmId: a.id, name: s(a.Account_Name), kam: s(a.KAM_Asociado), css: s(a.CSS_Asignado), segment: s(a.Tipo_de_Cliente) });
  }
  return out;
}

/** Tickets creados por una persona de GeoVictoria (su correo es el del ticket), asociados a la cuenta por NIT. */
export async function ticketsCreadosPor(auth: ZohoAuth, email: string, dias: number, porGv: Record<string, CuentaRef>): Promise<TicketSoporte[]> {
  const desde = Date.now() - dias * 864e5;
  const vs = emailVariants(email).slice(0, 6);
  const crudos = await buscar(`email=${encodeURIComponent(vs.join(","))}`, desde, 800);
  const tickets = crudos.map((t) => aTicket(t, null, ""));
  const nits = await cuentasPorNits(auth, tickets.map((t) => t.nit).filter(Boolean));
  const info = await cuentasInfo(auth, [...nits.values()].map((c) => c.id));
  for (const t of tickets) {
    const c = t.nit ? nits.get(t.nit) : undefined;
    if (c && info.get(c.id)) { t.cuenta = info.get(c.id)!; t.via = "nit"; }
    else if (t.gvId && porGv[t.gvId]) { t.cuenta = porGv[t.gvId]; t.via = "id gv"; }
  }
  return tickets;
}
