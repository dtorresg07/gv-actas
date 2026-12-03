import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { getTicket, saveTicket } from "@/lib/ticketsStore";

export const dynamic = "force-dynamic";
const ID = /^[A-Z0-9]{6,24}$/;

/** Ticket completo (asunto, correo, copias, datos y quién lo creó). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    await requireUser();
    if (!ID.test(params.id)) throw new HttpError(400, "Ticket inválido");
    const t = await getTicket(params.id);
    if (!t) throw new HttpError(404, "No encontramos ese ticket.");
    return Response.json({ ticket: t });
  } catch (e) { return errorResponse(e); }
}

/** Marcar como enviado (o volver a borrador). Solo quien lo creó. */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser();
    const parsed = z.object({ estado: z.enum(["Borrador", "Enviado"]) }).safeParse(await req.json().catch(() => null));
    if (!parsed.success || !ID.test(params.id)) throw new HttpError(400, "Datos inválidos");
    const t = await getTicket(params.id);
    if (!t) throw new HttpError(404, "No encontramos ese ticket.");
    if (t.creadoPor.email !== user.email.toLowerCase()) throw new HttpError(403, "Solo quien creó el ticket puede cambiar su estado.");
    const now = new Date().toISOString();
    await saveTicket({ ...t, estado: parsed.data.estado, actualizadoAt: now, actualizadoPor: user.name, historial: [...t.historial, { at: now, por: user.name, accion: parsed.data.estado === "Enviado" ? "Marcado como enviado" : "Vuelto a borrador" }].slice(-30) });
    return Response.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
