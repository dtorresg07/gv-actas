import { requireUser } from "@/lib/auth";
import { puedeActualizar } from "@/lib/colaboradores";
import { perUserMode, startFlow } from "@/lib/zoho/connection";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Daniela, Clara o Lizeth autorizan (una vez) que el Informe de Gestión lea Zoho Analytics. */
export async function GET(req: Request) {
  let user;
  try { user = await requireUser(); } catch { return Response.redirect(new URL("/login", req.url), 302); }
  if (!puedeActualizar(user.email)) return new Response("Solo Daniela Torres, Clara Toro o Lizeth Pachón pueden activar la lectura de Zoho Analytics.", { status: 403 });
  if (!perUserMode()) return new Response("La conexión con Zoho no está habilitada en la app.", { status: 400 });
  return Response.redirect(startFlow(req, user.email, "analytics"), 302);
}
