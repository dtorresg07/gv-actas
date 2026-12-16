import { z } from "zod";
import { errorResponse, requireUser } from "@/lib/auth";
import { guardarCargo, leerCargos } from "@/lib/cargos";

export const dynamic = "force-dynamic";

/** Cargos del equipo GeoVictoria (nombre normalizado → cargo) para completar las actas. */
export async function GET() {
  try { await requireUser(); return Response.json({ cargos: await leerCargos() }, { headers: { "Cache-Control": "no-store" } }); }
  catch (e) { return errorResponse(e); }
}
const Body = z.object({ nombre: z.string().trim().min(3).max(120), cargo: z.string().trim().min(2).max(80) });
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) return Response.json({ error: "Datos inválidos" }, { status: 400 });
    await guardarCargo({ nombre: p.data.nombre, cargo: p.data.cargo, por: user.email, fuente: "acta" });
    return Response.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
