import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { canWriteCss } from "@/lib/config";
import { store } from "@/lib/store";
import type { RegistroCliente } from "@/lib/clientes";

export const dynamic = "force-dynamic";

/** Clientes registrados (solo grupo piloto). */
export async function GET() {
  try {
    const user = await requireUser();
    if (!canWriteCss(user.email)) throw new HttpError(403, "Sin permiso");
    const correos = await store.smembers("clientes:index");
    const regs = (await store.mgetJSON<RegistroCliente>(correos.map((c) => `cliente:${c}`))).filter(Boolean) as RegistroCliente[];
    regs.sort((a, b) => b.actualizado.localeCompare(a.actualizado));
    return Response.json({ registros: regs.map(({ ip: _ip, ...r }) => r) });
  } catch (e) { return errorResponse(e); }
}
