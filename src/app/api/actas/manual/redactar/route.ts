import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { AiError, aiDisponible } from "@/lib/ai";
import { redactarActaManual } from "@/lib/actaManualAi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** ¿Está disponible armar el acta con IA? */
export async function GET(req: Request) {
  try { await requireUser(); return Response.json({ ia: aiDisponible(req) }); }
  catch (e) { return errorResponse(e); }
}

const Body = z.object({
  relato: z.string().trim().min(20).max(15000),
  cliente: z.string().max(200).optional(),
  contactos: z.array(z.string().max(160)).max(100).optional(),
  equipo: z.array(z.string().max(160)).max(300).optional(),
});

/** Arma los campos del acta manual a partir de lo que la persona escribió o dictó. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (!aiDisponible(req)) throw new HttpError(501, "La redacción con IA no está activada en la app.");
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) throw new HttpError(400, "Cuéntanos un poco más de la reunión para poder armar el acta.");
    const hoy = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
    return Response.json(await redactarActaManual({ ...p.data, quien: user.name, hoy }, req));
  } catch (e) {
    if (e instanceof AiError) return Response.json({ error: e.message, code: "ai_unavailable" }, { status: 503 });
    return errorResponse(e);
  }
}
