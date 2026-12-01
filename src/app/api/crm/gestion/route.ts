import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { ActaSchema, compact } from "@/lib/acta/actaSchema";
import { getMeeting } from "@/lib/integrations/samu";
import { createFollowUpTask, teamAuth } from "@/lib/integrations/zoho";
import { perUserMode, userAuth } from "@/lib/zoho/connection";
import type { Acta } from "@/lib/types";

export const dynamic = "force-dynamic";

const Body = z.object({
  acta: ActaSchema,
  account: z.object({ id: z.string().regex(/^\d{1,25}$/), name: z.string().trim().min(1).max(200) }),
});

/** Resumen corto del acta para el campo Comentarios de la tarea. */
function resumen(a: Acta): string {
  const temas = a.temas.slice(0, 6).map((t) => `- ${t.texto}`).join("\n");
  const acuerdos = (a.decisiones ?? []).slice(0, 4).map((t) => `- ${t.texto}`).join("\n");
  const compromisos = a.acuerdos.slice(0, 6).map((t) => `- ${t.compromiso} (${t.responsable}, ${t.fecha})`).join("\n");
  return [
    `${a.tipo} · ${a.fecha}`,
    a.objetivo && `Objetivo: ${a.objetivo}`,
    temas && `Temas tratados:\n${temas}`,
    acuerdos && `Acuerdos:\n${acuerdos}`,
    compromisos && `Compromisos:\n${compromisos}`,
    a.link && `Grabación: ${a.link}`,
  ].filter(Boolean).join("\n\n");
}

/** Crea automáticamente la tarea "Gestión de acompañamiento <empresa>" de la reunión (una vez por reunión). */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Datos inválidos");
    const acta = compact(parsed.data.acta) as Acta;
    const meeting = await getMeeting(user.email, acta.meetingId, user.name).catch((e) => {
      if (e instanceof Error && e.name === "SamuNotConnected") throw e;
      throw new HttpError(403, "Solo puedes registrar gestiones de tus propias reuniones.");
    });
    const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
    const resultado = await createFollowUpTask(auth, {
      meetingId: acta.meetingId, account: parsed.data.account, meetingIso: meeting.date,
      generadoPor: user.name, ownerEmail: user.email, comentarios: resumen(acta),
    });
    console.log("CSS Tareas (gestión):", user.email, resultado.status, resultado.detalle ?? "");
    return Response.json({ resultado });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: e.message, code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
