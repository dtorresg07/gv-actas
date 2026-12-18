import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { getActa, canOpen } from "@/lib/actas";
import { getTranscript, SamuError } from "@/lib/integrations/samu";
import { SamuNotConnected } from "@/lib/samu/connection";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
const ID = /^[a-f0-9]{24}$/;

/** Transcripción textual de la reunión (desde Samu, con el acceso de quien la pide). */
export async function GET(_req: Request, { params }: { params: { meetingId: string } }) {
  try {
    const user = await requireUser();
    if (!ID.test(params.meetingId)) throw new HttpError(400, "Reunión inválida");
    const g = await getActa(params.meetingId).catch(() => null);
    if (g && !canOpen(g, user.email)) throw new HttpError(403, "No tienes acceso a esta reunión.");
    const lineas = await getTranscript(params.meetingId, user.name, user.email);
    return Response.json({ lineas }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof SamuNotConnected) return Response.json({ error: "Conecta tu cuenta de Samu para ver la transcripción.", code: "samu_not_connected" }, { status: 409 });
    if (e instanceof SamuError) return Response.json({ error: e.status === 404 ? "Samu no tiene transcripción de esta reunión." : "No pudimos traer la transcripción desde Samu." }, { status: e.status === 404 ? 404 : 502 });
    return errorResponse(e);
  }
}
