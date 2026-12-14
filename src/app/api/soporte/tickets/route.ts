import { z } from "zod";
import { errorResponse, requireUser } from "@/lib/auth";
import { teamAuth } from "@/lib/integrations/zoho";
import { perUserMode, userAuth } from "@/lib/zoho/connection";
import { ticketsCreadosPor, ticketsDeCuentas } from "@/lib/soporte";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const Ref = z.object({ crmId: z.string().max(30), name: z.string().max(200), kam: z.string().max(80), css: z.string().max(80), segment: z.string().max(60) });
const Body = z.discriminatedUnion("modo", [
  z.object({ modo: z.literal("cuentas"), dias: z.number().int().min(7).max(400), cuentas: z.array(Ref.extend({ nit: z.string().max(20), emails: z.array(z.string().max(160)).max(200), gvIds: z.array(z.string().regex(/^\d{1,12}$/)).max(20) })).min(1).max(5) }),
  z.object({ modo: z.literal("mios"), dias: z.number().int().min(7).max(400), porGv: z.record(Ref).optional() }),
]);

/** Tickets de Zoho Desk: de las cuentas indicadas (enviados por el cliente) o creados por mí. Solo lectura. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) return Response.json({ error: "Datos inválidos." }, { status: 400 });
    if (p.data.modo === "cuentas") return Response.json({ tickets: await ticketsDeCuentas(p.data.cuentas, p.data.dias) });
    const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
    return Response.json({ tickets: await ticketsCreadosPor(auth, user.email, p.data.dias, p.data.porGv ?? {}) });
  } catch (e) {
    if (e instanceof Error && e.name === "DeskNotConnected") return Response.json({ error: "Zoho Desk no está conectado.", code: "desk_not_connected", activar: "/api/cartera/activar-desk" }, { status: 409 });
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: "Conecta tu Zoho CRM.", code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
