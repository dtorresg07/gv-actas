import { z } from "zod";
import { requireUser, errorResponse } from "@/lib/auth";
import { citasDelCliente } from "@/lib/bookings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({
  emails: z.array(z.string().trim().max(160)).max(3).default([]),
  telefono: z.string().trim().max(30).optional(),
});

/** Citas de Zoho Bookings del contacto que el colaborador está agendando en la Mesa (para tomar fecha y hora solas). */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) return Response.json({ error: "Datos inválidos" }, { status: 400 });
    const emails = [...p.data.emails, user.email].filter((e) => /@/.test(e));
    const citas = await citasDelCliente({ email: emails[0], emails, telefono: p.data.telefono });
    if (citas === null) return Response.json({ activo: false, citas: [] });
    return Response.json({ activo: true, citas });
  } catch (e) { return errorResponse(e); }
}
