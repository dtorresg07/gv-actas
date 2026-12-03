import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { AiError, aiDisponible } from "@/lib/ai";
import { redactarTicket } from "@/lib/ticketsAi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** ¿Está disponible redactar con IA? */
export async function GET(req: Request) {
  try { await requireUser(); return Response.json({ ia: aiDisponible(req) }); }
  catch (e) { return errorResponse(e); }
}

const Body = z.object({ relato: z.string().trim().min(10).max(6000), empresa: z.string().max(200).optional() });

export async function POST(req: Request) {
  try {
    await requireUser();
    if (!aiDisponible(req)) throw new HttpError(501, "La redacción con IA no está activada.");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Cuéntanos un poco más para poder ordenarlo.");
    return Response.json(await redactarTicket(parsed.data.relato, parsed.data.empresa, req));
  } catch (e) {
    if (e instanceof AiError) return Response.json({ error: e.message, code: "ai_unavailable" }, { status: 503 });
    return errorResponse(e);
  }
}
