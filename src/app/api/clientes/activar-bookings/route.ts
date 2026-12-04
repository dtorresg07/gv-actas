import { requireUser } from "@/lib/auth";
import { canWriteCss } from "@/lib/config";
import { perUserMode, startFlow } from "@/lib/zoho/connection";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Alguien del grupo piloto autoriza (una vez) que la Mesa lea las citas de Zoho Bookings. */
export async function GET(req: Request) {
  let user;
  try { user = await requireUser(); } catch { return Response.redirect(new URL("/login", req.url), 302); }
  if (!canWriteCss(user.email)) return new Response("Solo el grupo piloto puede activar la lectura de Zoho Bookings.", { status: 403 });
  if (!perUserMode()) return new Response("La conexión con Zoho no está habilitada en la app.", { status: 400 });
  return Response.redirect(startFlow(req, user.email, "bookings"), 302);
}
