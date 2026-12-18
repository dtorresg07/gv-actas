import { z } from "zod";
import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { store, storeReady } from "@/lib/store";
import { LISTA_AVATARES } from "@/lib/avatares";

export const dynamic = "force-dynamic";
const KEY = (email: string) => `perfil:${email.toLowerCase()}`;
type Perfil = { avatar: string | null; preguntado?: boolean; at?: string };

/** Perfil de la persona (por ahora, su avatar). */
export async function GET() {
  try {
    const user = await requireUser();
    if (!storeReady()) return Response.json({ avatar: null, preguntado: null });
    const p = await store.getJSON<Perfil>(KEY(user.email)).catch(() => null);
    return Response.json({ avatar: p?.avatar ?? null, preguntado: !!p?.preguntado });
  } catch (e) { return errorResponse(e); }
}

const Body = z.object({ avatar: z.string().nullable() });
/** Guarda el avatar elegido (null = lo dejó para después). */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success || (p.data.avatar !== null && !(LISTA_AVATARES as string[]).includes(p.data.avatar))) throw new HttpError(400, "Avatar no válido.");
    if (storeReady()) {
      const prev = await store.getJSON<Perfil>(KEY(user.email)).catch(() => null);
      await store.setJSON(KEY(user.email), { avatar: p.data.avatar ?? prev?.avatar ?? null, preguntado: true, at: new Date().toISOString() });
    }
    return Response.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
