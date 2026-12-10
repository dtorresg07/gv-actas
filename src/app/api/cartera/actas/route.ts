import { errorResponse, requireUser } from "@/lib/auth";
import { resumenActas } from "@/lib/actas";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Actas del Generador (título, cliente, fecha, cuenta de Zoho) para mostrarlas en cada cuenta de Cartera CS. */
export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ actas: await resumenActas(user.email) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return errorResponse(e); }
}
