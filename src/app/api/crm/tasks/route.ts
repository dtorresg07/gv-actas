import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { ActaSchema, compact } from "@/lib/acta/actaSchema";
import { applyTerms } from "@/lib/acta/verify";
import { getMeeting } from "@/lib/integrations/samu";
import { toCrmTasks } from "@/lib/integrations/zoho";
import type { Acta } from "@/lib/types";

export const dynamic = "force-dynamic";

const Body = z.object({
  acta: ActaSchema,
  /** Ids de los acuerdos a enviar. Los no verificados se rechazan: el usuario debe revisarlos primero. */
  taskIds: z.array(z.string()).min(1),
  /** Este endpoint solo devuelve la matriz (para revisar o integrar con otro CRM). */
  preview: z.boolean().default(true),
  /** Empresa de Zoho (módulo Cuentas) elegida en el buscador. */
  account: z.object({ id: z.string().regex(/^\d{1,25}$/), name: z.string().trim().min(1).max(200) }).optional(),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Datos inválidos");
    const { taskIds, preview, account } = parsed.data;
    if (!preview) throw new HttpError(410, "Los compromisos ahora se crean dentro de la gestión de acompañamiento.");
    const acta = applyTerms(compact(parsed.data.acta) as Acta);

    await getMeeting(user.email, acta.meetingId, user.name).catch((e) => {
      if (e instanceof Error && e.name === "SamuNotConnected") throw e;
      throw new HttpError(403, "Solo puedes enviar tareas de tus propias reuniones.");
    });
    acta.generadoPor = { nombre: user.name, email: user.email }; // dueño por defecto = usuario autenticado

    const selected = acta.acuerdos.filter((t) => taskIds.includes(t.id));

    const matriz = toCrmTasks(account ? { ...acta, cliente: account.name } : acta, selected);
    // Solo vista previa: la creación en Zoho va por /api/crm/gestion (actividades dentro de la gestión de acompañamiento).
    return Response.json({ matriz });
  } catch (e) {
    return errorResponse(e);
  }
}
