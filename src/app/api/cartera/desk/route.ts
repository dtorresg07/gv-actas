import { z } from "zod";
import { errorResponse, requireUser } from "@/lib/auth";
import { deskActivo, ticketsDeCuenta } from "@/lib/desk";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const Body = z.object({
  cuentas: z.array(z.object({
    id: z.string().max(200), names: z.array(z.string().max(200)).max(10),
    gvIds: z.array(z.string().regex(/^\d{1,12}$/)).max(20), numeros: z.array(z.string().regex(/^\d{1,20}$/)).max(200),
  })).min(1).max(6),
});

/** Estado de la conexión con Zoho Desk. */
export async function GET() {
  try { await requireUser(); return Response.json({ activo: await deskActivo() }); } catch (e) { return errorResponse(e); }
}

/** Tickets de Zoho Desk de unas cuentas de la cartera (solo lectura; la página decide qué guardar). */
export async function POST(req: Request) {
  try {
    await requireUser();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) return Response.json({ error: "Datos inválidos." }, { status: 400 });
    const filas = [], errores: { id: string; error: string }[] = [];
    for (const c of p.data.cuentas) {
      try { filas.push(...(await ticketsDeCuenta(c))); }
      catch (e) {
        if (e instanceof Error && e.name === "DeskNotConnected") throw e;
        errores.push({ id: c.id, error: (e as Error).message.slice(0, 200) });
      }
    }
    return Response.json({ filas, errores });
  } catch (e) {
    if (e instanceof Error && e.name === "DeskNotConnected") return Response.json({ error: e.message, code: "desk_not_connected", activar: "/api/cartera/activar-desk" }, { status: 409 });
    return errorResponse(e);
  }
}
