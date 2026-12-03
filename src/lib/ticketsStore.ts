/**
 * Respaldo de los tickets del módulo "Generar tickets": cada ticket queda guardado como borrador
 * con su asunto, el correo completo, quién lo creó y cuándo. Lo ven los colaboradores de GeoVictoria.
 */
import { store, storeReady } from "./store";
import type { Ticket } from "./tickets";

export type EstadoTicket = "Borrador" | "Enviado";
export type TicketGuardado = {
  id: string;
  estado: EstadoTicket;
  asunto: string;
  cuerpo: string;
  para: string;
  cc: string[];
  adjuntos: { name: string; size: number }[];
  ticket: Partial<Ticket>;
  creadoAt: string;
  creadoPor: { name: string; email: string };
  actualizadoAt: string;
  actualizadoPor: string;
  historial: { at: string; por: string; accion: string }[];
};
export type TicketResumen = Pick<TicketGuardado, "id" | "estado" | "asunto" | "creadoAt" | "creadoPor" | "actualizadoAt"> & { empresa: string; urgencia: string; adjuntos: number };

const INDEX = "tickets:index";
const key = (id: string) => `ticket:${id}`;
export const newTicketId = () => `T${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

export const resumen = (t: TicketGuardado): TicketResumen => ({
  id: t.id, estado: t.estado, asunto: t.asunto, creadoAt: t.creadoAt, creadoPor: t.creadoPor, actualizadoAt: t.actualizadoAt,
  empresa: String(t.ticket?.empresa ?? ""), urgencia: String(t.ticket?.urgencia ?? ""), adjuntos: t.adjuntos?.length ?? 0,
});

export async function getTicket(id: string) {
  return storeReady() ? store.getJSON<TicketGuardado>(key(id)) : null;
}

export async function saveTicket(t: TicketGuardado) {
  await store.setJSON(key(t.id), t);
  await store.sadd(INDEX, t.id);
}

export async function listTickets(): Promise<TicketResumen[]> {
  if (!storeReady()) return [];
  const ids = await store.smembers(INDEX);
  const all = await store.mgetJSON<TicketGuardado>(ids.map(key));
  return all.filter((x): x is TicketGuardado => !!x).map(resumen).sort((a, b) => b.creadoAt.localeCompare(a.creadoAt));
}

/** Pasa al respaldo los tickets que ya se habían generado antes (solo guardaban asunto y fecha). */
export async function migrarAnteriores(user: { name: string; email: string }) {
  if (!storeReady()) return;
  const flag = `migr:tickets:${user.email.toLowerCase()}`;
  if (await store.getJSON(flag)) return;
  type Viejo = { at: string; asunto: string; empresa: string; urgencia: string; cc: string[] };
  const viejos = await store.list<Viejo>(`user:${user.email.toLowerCase()}:tickets`, 100).catch(() => []);
  for (const v of viejos) {
    const id = `M${new Date(v.at).getTime().toString(36).toUpperCase()}${user.email.slice(0, 3).toUpperCase()}`;
    if (await store.getJSON(key(id))) continue;
    await saveTicket({
      id, estado: "Borrador", asunto: v.asunto, cuerpo: "(Ticket generado antes del respaldo: solo se guardó el asunto.)",
      para: "soporte.co@geovictoria.com", cc: v.cc ?? [], adjuntos: [], ticket: { empresa: v.empresa, urgencia: v.urgencia },
      creadoAt: v.at, creadoPor: { name: user.name, email: user.email.toLowerCase() }, actualizadoAt: v.at, actualizadoPor: user.name,
      historial: [{ at: v.at, por: user.name, accion: "Generado (respaldo recuperado)" }],
    });
  }
  await store.setJSON(flag, { at: new Date().toISOString(), n: viejos.length });
}
