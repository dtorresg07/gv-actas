/**
 * Informe de Gestión de una cuenta: tickets de Zoho Desk del cliente en un rango de fechas,
 * con tiempos de primera respuesta y resolución (horas hábiles, de las métricas de Desk).
 */
import { desk } from "./desk";
import { zohoApi, type ZohoAuth } from "./integrations/zoho";
import { contactosDeCuenta, nitBase } from "./actualizador/zoho";

export type TicketInforme = {
  id: string; numero: string; asunto: string; url: string;
  tipologia: string; categoria: string; subcategoria: string;
  canal: string; creado: string; cerrado: string; abierto: boolean; estado: string;
  primeraH: number | null; resolucionH: number | null; slaCumple: boolean | null;
  csat: string; escalado: boolean; razonSocial: string;
};
export type DatosInforme = { cuenta: { id: string; name: string; nit: string }; desde: string; hasta: string; tickets: TicketInforme[]; avisos: string[] };

type Raw = Record<string, unknown> & { cf?: Record<string, unknown>; contact?: { account?: { accountName?: string } } };
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v)).trim();
const GV = /@(geovictoria|geo-victoria)\.(com|pro)$/i;
/** Quita la numeración de Zoho: "1. Configuración" → "Configuración", "02 - Marcas" → "Marcas". */
export const sinNumero = (x: string) => x.replace(/^\s*\d+(\.\d+)*\s*[.\-)–:]*\s*/, "").replace(/\s*\([A-Z]{1,4}\)\s*$/, "").trim();
/** "11:05 hrs" → 11.083 */
const horas = (v: unknown): number | null => { const m = s(v).match(/^(\d+):(\d{2})/); return m ? +m[1] + +m[2] / 60 : null; };

async function buscar(param: string, rango: string, max = 1000): Promise<Raw[]> {
  const out: Raw[] = [];
  for (let from = 0; from < Math.min(max, 1000); from += 100) {
    const d = await desk<{ data?: Raw[] }>(`/tickets/search?${param}&createdTimeRange=${encodeURIComponent(rango)}&sortBy=-createdTime&limit=100&from=${from}`);
    const l = d?.data ?? [];
    out.push(...l);
    if (l.length < 100) break;
  }
  return out;
}

async function enLotes<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

export async function datosInforme(auth: ZohoAuth, crmId: string, desde: string, hasta: string): Promise<DatosInforme> {
  const avisos: string[] = [];
  const a = await zohoApi<{ data?: Record<string, unknown>[] }>(auth, `/Accounts/${crmId}?fields=Account_Name,RUT_Empresa,Subform_3`);
  const acc = a?.data?.[0];
  if (!acc) throw Object.assign(new Error("No encontramos la empresa en Zoho CRM."), { status: 404 });
  const name = s(acc.Account_Name);
  const nit = nitBase(s(acc.RUT_Empresa));
  const gvIds = (Array.isArray(acc.Subform_3) ? (acc.Subform_3 as Record<string, unknown>[]) : []).map((x) => s(x.Id_Empresa).replace(/\.0$/, "")).filter((x) => /^\d+$/.test(x));
  const emails = [...new Set((await contactosDeCuenta(auth, crmId).catch(() => [])).map((c) => c.correo.toLowerCase()).filter((e) => /@/.test(e) && !GV.test(e)))].slice(0, 60);
  const rango = `${desde}T00:00:00.000Z,${hasta}T23:59:59.999Z`;

  const crudos = new Map<string, Raw>();
  const add = (l: Raw[]) => l.forEach((t) => crudos.set(s(t.id), t));
  if (nit) add(await buscar(`customField1=${encodeURIComponent(`cf_rut_id_empresa:${nit}*`)}`, rango));
  for (const g of gvIds.slice(0, 5)) add(await buscar(`customField1=${encodeURIComponent(`cf_id_geovictoria:${g}`)}`, rango));
  for (let i = 0; i < emails.length; i += 10) add(await buscar(`email=${encodeURIComponent(emails.slice(i, i + 10).join(","))}`, rango));
  if (!nit) avisos.push("La cuenta no tiene NIT (RUT Empresa) en Zoho CRM: los tickets se buscaron solo por los correos de sus contactos y su ID GeoVictoria.");

  // Solo tickets del cliente: se excluyen los que abrió alguien de GeoVictoria.
  const lista = [...crudos.values()].filter((t) => !GV.test(s(t.email)));
  const tickets = await enLotes(lista, 6, async (t): Promise<TicketInforme> => {
    const m = await desk<Record<string, unknown>>(`/tickets/${s(t.id)}/metrics`).catch(() => null);
    const cf = t.cf ?? {};
    const tip = sinNumero(s(cf.cf_tipologia));
    const cat = sinNumero(s(t.category));
    const sub = sinNumero(s(t.subCategory) || s(cf.cf_subcategoria_especifica));
    const abierto = s(t.statusType).toLowerCase() !== "closed";
    const primera = horas(m?.firstResponseTime);
    const noCumple = s(cf.cf_no_cumple_pr).toLowerCase() === "true";
    return {
      id: s(t.id), numero: s(t.ticketNumber), asunto: s(t.subject), url: s(t.webUrl),
      tipologia: tip && cat ? tip : "Sin tipología", categoria: cat, subcategoria: sub,
      canal: s(t.channel) || "Sin canal", creado: s(t.createdTime), cerrado: s(t.closedTime), abierto, estado: s(t.status),
      primeraH: primera, resolucionH: abierto ? null : horas(m?.resolutionTime),
      slaCumple: primera === null && !noCumple ? null : !noCumple,
      csat: s(cf.cf_satisfaccion) || s(cf.cf_percepcion_del_cliente),
      escalado: t.isEscalated === true || /escal/i.test(s(t.status)) || s(cf.cf_escalado_al_sat) === "true" || !!s(cf.cf_conteo_escalado),
      razonSocial: s(t.contact?.account?.accountName) || name,
    };
  });
  tickets.sort((x, y) => y.creado.localeCompare(x.creado));
  const sinTip = tickets.filter((t) => t.tipologia === "Sin tipología").length;
  if (sinTip) avisos.push(`${sinTip} ticket${sinTip === 1 ? "" : "s"} sin tipología o sin categoría: aparecen como "Sin tipología".`);
  const sinResp = tickets.filter((t) => t.primeraH === null).length;
  if (sinResp) avisos.push(`${sinResp} ticket${sinResp === 1 ? "" : "s"} sin primera respuesta registrada en Desk.`);
  const razones = [...new Set(tickets.map((t) => t.razonSocial))];
  if (razones.length > 1) avisos.push(`Hay ${razones.length} razones sociales distintas en Desk: ${razones.join(", ")}.`);
  avisos.push("Desk no informa el correo de cada contacto en este informe: se usa la columna Canal.");
  return { cuenta: { id: crmId, name, nit }, desde, hasta, tickets, avisos };
}
