import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { ActaSchema, compact } from "@/lib/acta/actaSchema";
import { canOpen, getActa, saveActa } from "@/lib/actas";
import { storeReady } from "@/lib/store";
import type { Acta } from "@/lib/types";

export const dynamic = "force-dynamic";
const ID = /^[a-f0-9]{24}$/;

/** Acta ya generada de la reunión (la última versión guardada), si existe. */
export async function GET(_req: Request, { params }: { params: { meetingId: string } }) {
  try {
    const user = await requireUser();
    if (!ID.test(params.meetingId)) throw new HttpError(400, "Reunión inválida");
    const g = await getActa(params.meetingId);
    if (!g) return Response.json({ guardada: null, store: storeReady() });
    if (!canOpen(g, user.email)) throw new HttpError(403, "No tienes acceso a esta acta.");
    return Response.json({ guardada: g, store: true });
  } catch (e) { return errorResponse(e); }
}

const Body = z.object({ acta: ActaSchema });

/** Guarda los cambios hechos en el acta (autoguardado del editor). */
export async function PUT(req: Request, { params }: { params: { meetingId: string } }) {
  try {
    const user = await requireUser();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success || parsed.data.acta.meetingId !== params.meetingId) throw new HttpError(400, "Datos inválidos");
    if (!storeReady()) return Response.json({ error: "Falta conectar la base de datos de la app.", code: "store_unavailable" }, { status: 503 });
    const g = await getActa(params.meetingId);
    if (!g) throw new HttpError(404, "El acta aún no está guardada.");
    if (!canOpen(g, user.email)) throw new HttpError(403, "No tienes acceso a esta acta.");
    const saved = await saveActa(compact(parsed.data.acta) as Acta, g.meeting, user);
    return Response.json({ actualizadaAt: saved?.actualizadaAt });
  } catch (e) { return errorResponse(e); }
}
