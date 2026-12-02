import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { store, storeReady } from "@/lib/store";

export const dynamic = "force-dynamic";
type Registro = { at: string; asunto: string; empresa: string; urgencia: string; cc: string[] };
const key = (email: string) => `user:${email.toLowerCase()}:tickets`;

/** Últimos tickets que la persona preparó (para tener registro de lo enviado a Soporte). */
export async function GET() {
  try {
    const user = await requireUser();
    if (!storeReady()) return Response.json({ tickets: [] });
    return Response.json({ tickets: await store.list<Registro>(key(user.email), 10).catch(() => []) });
  } catch (e) { return errorResponse(e); }
}

const Body = z.object({ asunto: z.string().trim().min(1).max(200), empresa: z.string().max(200), urgencia: z.string().max(20), cc: z.array(z.string().email()).max(20) });

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Datos inválidos");
    if (storeReady()) await store.push(key(user.email), { ...parsed.data, at: new Date().toISOString() }, 30).catch(() => {});
    return Response.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
