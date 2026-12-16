import { z } from "zod";
import { errorResponse } from "@/lib/auth";
import { authActualizador } from "@/lib/actualizador/auth";
import { aplicarCambios } from "@/lib/actualizador/zoho";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const Cambio = z.object({
  fila: z.number().int(), accion: z.enum(["crear", "actualizar"]),
  cuentaId: z.string().regex(/^\d{5,25}$/), contactoId: z.string().regex(/^\d{5,25}$/).optional(),
  nombre: z.string().trim().min(1).max(160), correo: z.string().trim().max(160).default(""),
  telefono: z.string().trim().max(40).default(""), cargo: z.string().trim().max(120).default(""),
}).refine((c) => c.accion === "crear" || !!c.contactoId, "Falta el contacto a actualizar");
const Body = z.object({ cambios: z.array(Cambio).min(1).max(100) });

/** Crea o actualiza en Zoho CRM los contactos confirmados por la persona. */
export async function POST(req: Request) {
  try {
    const { auth, user } = await authActualizador(true, true);
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) return Response.json({ error: p.error.issues[0]?.message ?? "Datos inválidos." }, { status: 400 });
    const resultados = await aplicarCambios(auth, p.data.cambios);
    console.log("Actualizador:", user.email, resultados.filter((r) => r.ok).length, "ok de", resultados.length);
    return Response.json({ resultados });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: e.message, code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
