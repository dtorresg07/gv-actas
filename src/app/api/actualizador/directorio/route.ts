import { z } from "zod";
import { errorResponse, requireUser } from "@/lib/auth";
import { storeReady, StoreUnavailable } from "@/lib/store";
import { leerDirectorio, registrarCarga } from "@/lib/actualizador/directorio";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const Fila = z.object({
  fila: z.number().int(), nombre: z.string().max(160), correo: z.string().max(160), telefono: z.string().max(40), cargo: z.string().max(120),
  razon: z.string().max(200), nit: z.string().max(30), cuentaId: z.string().regex(/^\d{5,25}$/).nullable(), cuenta: z.string().max(200),
  contactoId: z.string().regex(/^\d{5,25}$/).nullable(), estado: z.enum(["Nuevo", "Actualizado", "Sin cambios", "Con novedad"]), detalle: z.string().max(400),
});
const Body = z.object({ cargaId: z.string().regex(/^[A-Za-z0-9_-]{6,40}$/), archivo: z.string().max(200), filas: z.array(Fila).min(1).max(250) });

/** Directorio de administradores: todos los contactos cargados y el historial de cargas. */
export async function GET() {
  try {
    await requireUser();
    if (!storeReady()) throw new StoreUnavailable();
    return Response.json(await leerDirectorio(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof StoreUnavailable) return Response.json({ error: e.message }, { status: 503 });
    return errorResponse(e);
  }
}

/** Guarda el resultado de una carga del Actualizador en el directorio. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (!storeReady()) throw new StoreUnavailable();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) return Response.json({ error: "Datos inválidos." }, { status: 400 });
    const carga = await registrarCarga(user.name || user.email, p.data.archivo, p.data.cargaId, p.data.filas);
    return Response.json({ ok: true, carga });
  } catch (e) {
    if (e instanceof StoreUnavailable) return Response.json({ error: e.message }, { status: 503 });
    return errorResponse(e);
  }
}
