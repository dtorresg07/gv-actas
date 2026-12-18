import { errorResponse, requireUser } from "@/lib/auth";
import { store, storeReady } from "@/lib/store";

export const dynamic = "force-dynamic";
const KEY = (email: string) => `tour:v1:${email.toLowerCase()}`;

/** ¿La persona ya vio el recorrido de bienvenida? (se guarda por usuario, no por navegador) */
export async function GET() {
  try {
    const user = await requireUser();
    if (!storeReady()) return Response.json({ visto: null });
    const v = await store.getJSON<{ at: string }>(KEY(user.email)).catch(() => null);
    return Response.json({ visto: !!v });
  } catch (e) { return errorResponse(e); }
}

/** Marca el recorrido como visto. */
export async function POST() {
  try {
    const user = await requireUser();
    if (storeReady()) await store.setJSON(KEY(user.email), { at: new Date().toISOString() }).catch(() => {});
    return Response.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
