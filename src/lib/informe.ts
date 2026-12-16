/**
 * Informe de Gestión Cuentas: tickets del mes desde Zoho Analytics
 * (espacio "Informes de Zoho CRM", vista "Tickets por Cliente (CSS)").
 */
import { normEmpresa, filasInforme } from "./analytics";
import { desk } from "./desk";

export type TicketInforme = {
  id: string; numero: string; asunto: string; empresa: string;
  tipologia: string; categoria: string; subcategoria: string;
  canal: string; creado: string; cerrado: string; abierto: boolean; estado: string;
  primeraH: number | null; resolucionH: number | null; slaCumple: boolean | null;
  encuesta: boolean; csatPos: boolean; csatNeg: boolean; escalado: boolean; destinoEscalado: string;
};
export type DatosInforme = { empresas: string[]; mes: string; tickets: TicketInforme[]; avisos: string[] };

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v)).trim();
/** Quita la numeración y los códigos de Zoho: "01. Configuración" → "Configuración", "01 Asignación (C)" → "Asignación". */
export const sinNumero = (x: string) => x.replace(/^\s*\d+(\.\d+)*\s*[.\-)–:]*\s*/, "").replace(/\s*\([A-Z]{1,4}\)\s*$/, "").trim();
const num = (v: unknown): number | null => { const t = s(v).replace(",", "."); if (!t) return null; const n = Number(t); return isFinite(n) ? n : null; };
const uno = (v: unknown) => /^(1|true|si|sí|yes)$/i.test(s(v));
/** "2026-11-02 09:47:14" (hora Colombia) → ISO con -05:00 */
const fecha = (v: unknown) => { const m = s(v).match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(:\d{2})?)/); return m ? `${m[1]}T${m[2]}${m[3] ? "" : ":00"}-05:00` : ""; };

export function aTicket(r: Record<string, string>): TicketInforme {
  const tip = s(r["Tipología"]), cat = sinNumero(s(r["Categoría"])), sub = sinNumero(s(r["Sub Categoría"]));
  const estado = s(r["Estado"]);
  const abierto = !/cerrad|closed|resuelt/i.test(estado);
  const sla = s(r["Cumple SLA Primera Respuesta"]);
  return {
    id: s(r["ID Ticket"]), numero: s(r["Número Ticket"]), asunto: s(r["Asunto"]), empresa: s(r["Empresa"]),
    tipologia: tip && cat ? tip : "Sin tipología", categoria: cat, subcategoria: sub,
    canal: s(r["Canal"]) || "Sin canal", creado: fecha(r["Fecha Creación"]), cerrado: fecha(r["Fecha Cierre"]), abierto, estado,
    primeraH: num(r["Primera Respuesta (hrs hábiles)"]), resolucionH: abierto ? null : num(r["Resolución (hrs hábiles)"]),
    slaCumple: sla === "" ? null : uno(sla),
    encuesta: uno(r["Encuesta Contestada"]), csatPos: uno(r["CSAT Positivo"]), csatNeg: uno(r["CSAT Negativo"]),
    escalado: uno(r["Fue Escalado"]), destinoEscalado: /no escalado/i.test(s(r["Destino Escalado"])) ? "" : s(r["Destino Escalado"]),
  };
}

type DeskTk = { id: string; ticketNumber?: string; subject?: string; channel?: string; category?: string; subCategory?: string; statusType?: string; status?: string; createdTime?: string; closedTime?: string; isEscalated?: boolean; cf?: Record<string, string | null> };
const hrs = (v: unknown): number | null => { const m = s(v).match(/^(\d+):(\d{2})/); return m ? Number(m[1]) + Number(m[2]) / 60 : null; };
const aBogota = (iso?: string) => { if (!iso) return ""; const d = new Date(Date.parse(iso) - 5 * 3600e3); return isNaN(+d) ? "" : d.toISOString().slice(0, 19) + "-05:00"; };
/**
 * Tickets del mes que están en Zoho Desk pero no en la vista de Analytics (p. ej. asociados a otra cuenta en Desk
 * aunque el campo "Nombre de Cuenta Cliente" o el asunto nombran a la empresa).
 */
async function complementoDesk(empresas: string[], mes: string, ya: Set<string>): Promise<{ tickets: TicketInforme[]; error?: string }> {
  const [y, m] = mes.split("-").map(Number);
  const desde = new Date(Date.UTC(y, m - 1, 1, 5)).toISOString(), hasta = new Date(Date.UTC(y, m, 1, 4, 59, 59)).toISOString();
  const vistos = new Map<string, { t: DeskTk; empresa: string }>();
  try {
    for (const e of empresas) {
      const nombre = e.replace(/[*"]/g, "").slice(0, 90);
      for (const q of [`customField1=${encodeURIComponent(`cf_cuenta:*${nombre}*`)}`, `subject=${encodeURIComponent(`*${nombre}*`)}`]) {
        const r = await desk<{ data?: DeskTk[] }>(`/tickets/search?${q}&createdTimeRange=${desde},${hasta}&limit=100`).catch(() => null);
        for (const t of r?.data ?? []) if (!ya.has(t.id) && !ya.has(String(t.ticketNumber)) && !vistos.has(t.id)) vistos.set(t.id, { t, empresa: e });
      }
    }
  } catch (err) { return { tickets: [], error: (err as Error).message }; }
  const tickets: TicketInforme[] = [];
  for (const { t: base, empresa } of [...vistos.values()].slice(0, 60)) {
    const t = (await desk<DeskTk>(`/tickets/${base.id}`).catch(() => null)) ?? base;
    const met = await desk<{ firstResponseTime?: string; resolutionTime?: string }>(`/tickets/${base.id}/metrics`).catch(() => null);
    const cf = t.cf ?? {};
    const abierto = s(t.statusType) !== "Closed";
    const tip = s(cf.cf_tipologia), cat = sinNumero(s(t.category)), sub = sinNumero(s(t.subCategory));
    const escala = s(cf.cf_escala);
    const primeraH = hrs(met?.firstResponseTime);
    tickets.push({
      id: t.id, numero: s(t.ticketNumber), asunto: s(t.subject), empresa,
      tipologia: tip && cat ? tip : "Sin tipología", categoria: cat, subcategoria: sub,
      canal: s(t.channel) || "Sin canal", creado: aBogota(t.createdTime), cerrado: abierto ? "" : aBogota(t.closedTime), abierto, estado: s(t.status),
      primeraH, resolucionH: abierto ? null : hrs(met?.resolutionTime),
      slaCumple: primeraH === null ? null : s(cf.cf_no_cumple_pr) !== "true",
      encuesta: !!s(cf.cf_satisfaccion), csatPos: /satisf|bueno|excelente|positiv/i.test(s(cf.cf_satisfaccion)) && !/insatisf/i.test(s(cf.cf_satisfaccion)), csatNeg: /insatisf|malo|negativ/i.test(s(cf.cf_satisfaccion)),
      escalado: !!t.isEscalated || (!!escala && !/no escalado/i.test(escala)), destinoEscalado: escala && !/no escalado/i.test(escala) ? escala : "",
    });
  }
  return { tickets };
}

export async function datosInforme(empresas: string[], mes: string): Promise<DatosInforme> {
  const filas = await filasInforme(empresas, mes);
  const otraCuenta = filas.filter((r) => r.__cuentaDesk);
  const tickets = filas.map(aTicket).filter((t) => t.numero || t.id);
  const extra = await complementoDesk(empresas, mes, new Set(tickets.flatMap((t) => [t.id, t.numero])));
  tickets.push(...extra.tickets);
  tickets.sort((a, b) => b.creado.localeCompare(a.creado));
  const avisos: string[] = [];
  const sinTip = tickets.filter((t) => t.tipologia === "Sin tipología").length;
  if (sinTip) avisos.push(`${sinTip} ticket${sinTip === 1 ? "" : "s"} sin tipología o sin categoría: aparecen como "Sin tipología".`);
  const sinResp = tickets.filter((t) => t.primeraH === null).length;
  if (sinResp) avisos.push(`${sinResp} ticket${sinResp === 1 ? "" : "s"} sin tiempo de primera respuesta en Zoho Analytics.`);
  const encontradas = new Set(tickets.map((t) => normEmpresa(t.empresa)));
  const sinDatos = empresas.filter((e) => !encontradas.has(normEmpresa(e)));
  if (sinDatos.length && tickets.length) avisos.push(`Sin tickets en el mes para: ${sinDatos.join(", ")}.`);
  if (otraCuenta.length) avisos.push(`${otraCuenta.length === 1 ? "1 ticket está asociado" : `${otraCuenta.length} tickets están asociados`} en Zoho Desk a otra cuenta (${[...new Set(otraCuenta.map((r) => r.__cuentaDesk || "sin cuenta"))].join(", ")}): ${otraCuenta.map((r) => `#${r["Número Ticket"]}`).join(", ")}. Los incluimos porque el asunto nombra a la empresa; conviene corregir la cuenta en Desk.`);
  if (extra.tickets.length) avisos.push(`${extra.tickets.length === 1 ? "1 ticket no aparece" : `${extra.tickets.length} tickets no aparecen`} en Zoho Analytics porque en Zoho Desk ${extra.tickets.length === 1 ? "está asociado" : "están asociados"} a otra cuenta: ${extra.tickets.map((t) => `#${t.numero}`).join(", ")}. Los agregamos desde Desk (tiempos según Desk); conviene corregir la cuenta en Desk.`);
  if (extra.error) avisos.push("No pudimos revisar Zoho Desk para buscar tickets asociados a otra cuenta.");
  avisos.push("El informe no trae el correo del contacto: se usa la columna Canal.");
  return { empresas, mes, tickets, avisos };
}

/** Indicadores para el informe y para el registro en CSS Tareas. */
export function indicadores(tks: TicketInforme[]) {
  const conSla = tks.filter((t) => t.slaCumple !== null);
  const cumple = conSla.filter((t) => t.slaCumple).length;
  const cerrados = tks.filter((t) => !t.abierto).length;
  return { total: tks.length, cumple, conSla: conSla.length, cerrados, abiertos: tks.length - cerrados, encuestas: tks.filter((t) => t.encuesta).length,
    positivas: tks.filter((t) => t.csatPos).length, negativas: tks.filter((t) => t.csatNeg).length, escalados: tks.filter((t) => t.escalado).length };
}
