import { requireUser, errorResponse } from "@/lib/auth";
import { inbox, markSeen } from "@/lib/seguimiento";
import { StoreUnavailable, storeReady } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Compromisos abiertos a cargo de la persona y avisos de cambios de estado. */
export async function GET() {
  try {
    const user = await requireUser();
    if (!storeReady()) return Response.json({ activo: false, pendientes: [], avisos: [], noLeidos: 0 });
    return Response.json({ activo: true, ...(await inbox(user.email)) });
  } catch (e) {
    if (e instanceof StoreUnavailable) return Response.json({ activo: false, pendientes: [], avisos: [], noLeidos: 0 });
    return errorResponse(e);
  }
}

/** Marca los avisos como leídos. */
export async function POST() {
  try {
    const user = await requireUser();
    if (storeReady()) await markSeen(user.email);
    return Response.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
