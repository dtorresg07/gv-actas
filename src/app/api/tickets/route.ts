import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { storeReady } from "@/lib/store";
import { SOPORTE } from "@/lib/tickets";
import { getTicket, listTickets, migrarAnteriores, newTicketId, resumen, saveTicket, type TicketGuardado } from "@/lib/ticketsStore";

export const dynamic = "force-dynamic";

/** Respaldo de tickets: todos los borradores del equipo, del más nuevo al más antiguo. */
export async function GET() {
  try {
    const user = await requireUser();
    if (!storeReady()) return Response.json({ tickets: [], store: false });
    await migrarAnteriores(user).catch((e) => console.error("Tickets: migración", (e as Error).message));
    return Response.json({ tickets: await listTickets(), store: true });
  } catch (e) { return errorResponse(e); }
}

const Body = z.object({
  id: z.string().regex(/^[A-Z0-9]{6,24}$/).optional(),
  asunto: z.string().trim().min(1).max(250),
  cuerpo: z.string().max(20000),
  cc: z.array(z.string().email()).max(30),
  adjuntos: z.array(z.object({ name: z.string().max(200), size: z.number().nonnegative() })).max(30).default([]),
  ticket: z.record(z.unknown()),
  accion: z.string().max(60).default("Guardado como borrador"),
});

/** Crea o actualiza el respaldo de un ticket (queda como borrador). */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (!storeReady()) return Response.json({ error: "Falta conectar la base de datos de la app.", code: "store_unavailable" }, { status: 503 });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Datos inválidos");
    const b = parsed.data;
    const now = new Date().toISOString();
    const prev = b.id ? await getTicket(b.id) : null;
    // Solo quien creó el ticket lo actualiza; si otra persona lo usa como base, se crea uno nuevo.
    const own = prev && prev.creadoPor.email === user.email.toLowerCase();
    const t: TicketGuardado = {
      id: own ? prev.id : newTicketId(),
      estado: own ? prev.estado : "Borrador",
      asunto: b.asunto, cuerpo: b.cuerpo, para: SOPORTE, cc: b.cc, adjuntos: b.adjuntos,
      ticket: b.ticket as TicketGuardado["ticket"],
      creadoAt: own ? prev.creadoAt : now,
      creadoPor: own ? prev.creadoPor : { name: user.name, email: user.email.toLowerCase() },
      actualizadoAt: now, actualizadoPor: user.name,
      historial: [...(own ? prev.historial : []), { at: now, por: user.name, accion: b.accion }].slice(-30),
    };
    await saveTicket(t);
    return Response.json({ id: t.id, ticket: resumen(t) });
  } catch (e) { return errorResponse(e); }
}
