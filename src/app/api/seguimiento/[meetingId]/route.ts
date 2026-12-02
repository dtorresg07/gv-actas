import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { ActaSchema, compact } from "@/lib/acta/actaSchema";
import { getMeeting } from "@/lib/integrations/samu";
import { canSee, getSeguimiento, saveSeguimiento } from "@/lib/seguimiento";
import { StoreUnavailable } from "@/lib/store";
import type { Acta } from "@/lib/types";

export const dynamic = "force-dynamic";
const ID = /^[a-f0-9]{24}$/;

function fail(e: unknown) {
  if (e instanceof StoreUnavailable) return Response.json({ error: e.message, code: "store_unavailable" }, { status: 503 });
  if (e instanceof Error && e.name === "SamuNotConnected") return Response.json({ error: e.message, code: "samu_not_connected" }, { status: 409 });
  return errorResponse(e);
}

/** Seguimiento guardado de una reunión (estados e historial de sus compromisos). */
export async function GET(_req: Request, { params }: { params: { meetingId: string } }) {
  try {
    const user = await requireUser();
    if (!ID.test(params.meetingId)) throw new HttpError(400, "Reunión inválida");
    const seg = await getSeguimiento(params.meetingId);
    if (!seg) return Response.json({ seguimiento: null });
    if (!canSee(seg, user.email)) await getMeeting(user.email, params.meetingId, user.name).catch(() => { throw new HttpError(403, "No tienes acceso a esta reunión."); });
    return Response.json({ seguimiento: seg });
  } catch (e) { return fail(e); }
}

const Body = z.object({ acta: ActaSchema });

/** Activa o actualiza el seguimiento con los compromisos del acta (conserva estados e historial). */
export async function PUT(req: Request, { params }: { params: { meetingId: string } }) {
  try {
    const user = await requireUser();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success || parsed.data.acta.meetingId !== params.meetingId) throw new HttpError(400, "Datos inválidos");
    const meeting = await getMeeting(user.email, params.meetingId, user.name).catch((e) => {
      if (e instanceof Error && e.name === "SamuNotConnected") throw e;
      throw new HttpError(403, "No tienes acceso a esta reunión en Samu.");
    });
    const seg = await saveSeguimiento(compact(parsed.data.acta) as Acta, meeting, user);
    return Response.json({ seguimiento: seg });
  } catch (e) { return fail(e); }
}
