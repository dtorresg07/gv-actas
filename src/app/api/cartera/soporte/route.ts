import { z } from "zod";
import { errorResponse, requireUser } from "@/lib/auth";
import { ticketsDeCuentas } from "@/lib/soporte";
import { nitBase } from "@/lib/actualizador/zoho";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const Body = z.object({
  crmId: z.string().max(30).default(""), name: z.string().trim().min(1).max(200), kam: z.string().max(80).default(""), css: z.string().max(80).default(""),
  segment: z.string().max(60).default(""), nit: z.string().max(30).default(""),
  emails: z.array(z.string().max(160)).max(200).default([]), gvIds: z.array(z.string().regex(/^\d{1,12}$/)).max(20).default([]),
  dias: z.number().int().min(7).max(730).default(365),
});

/** Tickets de una cuenta de la Cartera con el mismo cruce del módulo Tickets de soporte (correo, NIT e ID GV). */
export async function POST(req: Request) {
  try {
    await requireUser();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) return Response.json({ error: "Datos inválidos." }, { status: 400 });
    const c = p.data;
    const tickets = await ticketsDeCuentas([{ crmId: c.crmId, name: c.name, kam: c.kam, css: c.css, segment: c.segment, nit: nitBase(c.nit), emails: c.emails, gvIds: c.gvIds }], c.dias);
    return Response.json({ tickets }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof Error && e.name === "DeskNotConnected") return Response.json({ error: "Zoho Desk no está conectado.", code: "desk_not_connected", activar: "/api/cartera/activar-desk" }, { status: 409 });
    return errorResponse(e);
  }
}
