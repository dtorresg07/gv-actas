import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { ActaSchema, compact } from "@/lib/acta/actaSchema";
import { applyTerms } from "@/lib/acta/verify";
import { resumenActa } from "@/lib/acta/resumen";
import { esTituloPorDefecto, tituloActa } from "@/lib/acta/titulo";
import { canWriteCss } from "@/lib/config";
import { findGestion, syncGestion, toCrmTasks, teamAuth } from "@/lib/integrations/zoho";
import { canOpen, getActa, markGestion, reunionDe } from "@/lib/actas";
import { perUserMode, userAuth } from "@/lib/zoho/connection";
import type { Acta } from "@/lib/types";

export const dynamic = "force-dynamic";

const Body = z.object({
  acta: ActaSchema,
  account: z.object({ id: z.string().regex(/^\d{1,25}$/), name: z.string().trim().min(1).max(200) }),
  /** Compromisos a agregar como actividades abiertas. Sin este campo: todos los revisados. */
  taskIds: z.array(z.string()).optional(),
});

/**
 * Registra la "Gestión de acompañamiento <empresa>" de la reunión (una vez por reunión) y le agrega
 * los compromisos y próximos pasos como actividades abiertas dentro de ese registro.
 */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (!canWriteCss(user.email)) throw new HttpError(403, "Por ahora solo el grupo piloto puede crear registros en CSS Tareas.");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Datos inválidos");
    const { account, taskIds } = parsed.data;
    const acta = applyTerms(compact(parsed.data.acta) as Acta);
    const meeting = await reunionDe(user, acta.meetingId).catch((e) => {
      if (e instanceof Error && e.name === "SamuNotConnected") throw e;
      throw new HttpError(403, "Solo puedes registrar gestiones de tus propias reuniones.");
    });
    acta.generadoPor = { nombre: user.name, email: user.email }; // dueño por defecto = usuario autenticado
    if (esTituloPorDefecto(acta.titulo)) acta.titulo = tituloActa(account.name);

    const valid = acta.acuerdos.filter((t) => t.compromiso.trim());
    // En el acta manual todo lo escribió la persona: todos los compromisos van al CRM.
    const manual = meeting.platformShort === "Presencial";
    const selected = taskIds ? valid.filter((t) => taskIds.includes(t.id)) : valid.filter((t) => manual || t.verificada);
    const blocked = manual ? [] : selected.filter((t) => !t.verificada);
    if (blocked.length) throw new HttpError(422, `Revisa primero los compromisos marcados: ${blocked.map((t) => t.id).join(", ")}.`);
    const pendientes = taskIds || manual ? [] : valid.filter((t) => !t.verificada).map((t) => t.id);

    const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
    const { gestion, actividades } = await syncGestion(auth, {
      meetingId: acta.meetingId, account, meetingIso: meeting.date,
      generadoPor: user.name, ownerEmail: user.email, comentarios: resumenActa(acta),
      tipoActa: acta.tipo, presencial: !!acta.lugar || manual,
      tasks: toCrmTasks({ ...acta, cliente: account.name }, selected),
    });
    if (gestion.id) await markGestion(acta.meetingId, { id: gestion.id, empresa: account, por: user.name, at: new Date().toISOString() }).catch(() => {});
    console.log("CSS Tareas (gestión):", user.email, gestion.status, gestion.detalle ?? "",
      JSON.stringify(actividades.map((r) => ({ id: r.externalId.split(":")[1], status: r.status, detalle: r.detalle }))));
    return Response.json({ resultado: gestion, actividades, pendientes });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: e.message, code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}

/**
 * ¿Esta reunión ya tiene su gestión registrada? Primero lo que guardó la app; si no, se pregunta a Zoho.
 * Así el registro no se dispara dos veces aunque el acta se vuelva a generar.
 */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const meetingId = new URL(req.url).searchParams.get("meetingId") ?? "";
    if (!/^[a-f0-9]{24}$/.test(meetingId)) throw new HttpError(400, "Reunión inválida");
    const g = await getActa(meetingId);
    const local = g && canOpen(g, user.email) ? g.gestion : undefined;
    if (!canWriteCss(user.email)) return Response.json({ gestion: local ? { id: local.id, empresa: local.empresa, actividades: [], por: local.por, at: local.at } : null });
    const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
    const z = await findGestion(auth, meetingId).catch(() => null);
    if (!z && !local) return Response.json({ gestion: null });
    return Response.json({ gestion: {
      id: z?.id ?? local!.id,
      empresa: z?.empresa?.name ? z.empresa : local?.empresa,
      actividades: z?.actividades ?? [],
      por: local?.por, at: local?.at,
    } });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ gestion: null, code: "zoho_not_connected" });
    return errorResponse(e);
  }
}
