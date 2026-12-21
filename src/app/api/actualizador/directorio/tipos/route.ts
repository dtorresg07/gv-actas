import { z } from "zod";
import { errorResponse } from "@/lib/auth";
import { authActualizador } from "@/lib/actualizador/auth";
import { tiposDeCliente } from "@/lib/actualizador/zoho";
import { store, storeReady } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const Body = z.object({ ids: z.array(z.string().regex(/^\d{5,25}$/)).max(3000) });
const KEY = "dir:tipos:v1";

/** Tipo de cliente de cada cuenta (SMB, Enterprise o Sin tipo) para el Directorio. Caché de 6 horas. */
export async function POST(req: Request) {
  try {
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) return Response.json({ error: "Datos inválidos." }, { status: 400 });
    const { auth } = await authActualizador(false);
    const cache = storeReady() ? (await store.getJSON<{ at: number; t: Record<string, string> }>(KEY).catch(() => null)) : null;
    const t: Record<string, string> = cache && Date.now() - cache.at < 6 * 3600e3 ? { ...cache.t } : {};
    const faltan = p.data.ids.filter((id) => !(id in t));
    if (faltan.length) {
      Object.assign(t, await tiposDeCliente(auth, faltan));
      for (const id of faltan) if (!(id in t)) t[id] = "";
      if (storeReady()) await store.setJSON(KEY, { at: cache && Date.now() - cache.at < 6 * 3600e3 ? cache.at : Date.now(), t }).catch(() => {});
    }
    const tipos: Record<string, string> = {};
    for (const id of p.data.ids) tipos[id] = t[id] ?? "";
    return Response.json({ tipos });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: "Conecta tu Zoho CRM.", code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
