import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { McpRateLimited } from "@/lib/samu/mcp";
import { getMeeting, getTranscript, samuMode } from "@/lib/integrations/samu";
import { generateActa, usesAI } from "@/lib/acta/generate";
import { SamuNotConnected } from "@/lib/samu/connection";
import { saveActa } from "@/lib/actas";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const Body = z.object({ meetingId: z.string().regex(/^[a-f0-9]{24}$/) });

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Reunión inválida");

    // getMeeting confirma que la reunión es del usuario antes de leer la transcripción.
    const meeting = await getMeeting(user.email, parsed.data.meetingId, user.name).catch((e) => {
      if (e instanceof SamuNotConnected) throw e;
      if (e instanceof McpRateLimited) throw new HttpError(429, "Samu.ai pidió esperar un momento. Intenta de nuevo en un minuto.");
      throw new HttpError(404, "No encontramos esa reunión en tu Samu o no tienes acceso a ella. Revisa el enlace.");
    });
    // Con IA se lee la transcripción completa; con el resumen de Samu no hace falta.
    const lines = !usesAI() && samuMode() !== "mock" ? [] : await getTranscript(meeting.id, user.name, user.email).catch((e) => {
      if (e instanceof SamuNotConnected) throw e;
      throw new HttpError(502, "No pudimos leer la transcripción en Samu.ai. Intenta de nuevo en un minuto.");
    });
    const acta = await generateActa(meeting, lines, user);
    const { samuSummary, samuTasks, ...light } = meeting;
    // Se guarda para poder verla después sin generarla otra vez (si la base de datos está conectada).
    const guardada = await saveActa(acta, light, user, { nueva: true }).catch((e) => { console.error("Acta: no se pudo guardar", (e as Error).message); return null; });
    return Response.json({ acta, meeting: light, guardada });
  } catch (e) {
    if (e instanceof SamuNotConnected) return Response.json({ error: e.message, code: "samu_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
