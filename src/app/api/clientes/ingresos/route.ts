import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { puedeActualizar } from "@/lib/colaboradores";
import { listarSesionesCliente } from "@/lib/ingresos";
import { storeReady } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Historial de ingresos de clientes (solo Daniela, Clara y Lizeth). */
export async function GET() {
  try {
    const user = await requireUser();
    if (!puedeActualizar(user.email)) throw new HttpError(403, "Este módulo solo está disponible para Daniela Torres, Clara Toro y Lizeth Pachón.");
    if (!storeReady()) return Response.json({ sesiones: [] });
    return Response.json({ sesiones: await listarSesionesCliente() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return errorResponse(e); }
}
