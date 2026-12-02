import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { changeEstado } from "@/lib/seguimiento";
import { StoreUnavailable } from "@/lib/store";
import { ESTADOS } from "@/lib/types";

export const dynamic = "force-dynamic";
const Body = z.object({ estado: z.enum(ESTADOS), nota: z.string().trim().max(300).optional() });

/** Cambia el estado de un compromiso (queda en el historial y se avisa al resto del equipo). */
export async function PATCH(req: Request, { params }: { params: { meetingId: string; id: string } }) {
  try {
    const user = await requireUser();
    if (!/^[a-f0-9]{24}$/.test(params.meetingId) || !/^[A-Za-z0-9]{1,10}$/.test(params.id)) throw new HttpError(400, "Compromiso inválido");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Estado inválido");
    const seg = await changeEstado(params.meetingId, params.id, parsed.data.estado, user, parsed.data.nota || undefined);
    return Response.json({ seguimiento: seg });
  } catch (e) {
    if (e instanceof StoreUnavailable) return Response.json({ error: e.message, code: "store_unavailable" }, { status: 503 });
    const status = (e as { status?: number }).status;
    if (status) return Response.json({ error: (e as Error).message }, { status });
    return errorResponse(e);
  }
}
