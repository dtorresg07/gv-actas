import { z } from "zod";
import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { store, storeReady } from "@/lib/store";

export const dynamic = "force-dynamic";
const Reloj = z.object({ serie: z.string().max(80), nombre: z.string().max(200), direccion: z.string().max(300).default(""), ultima: z.string().max(60).default(""), estado: z.enum(["Online", "Offline"]), grupos: z.string().max(4000).default(""), modelo: z.string().max(80).optional(), tipo: z.string().max(60).optional(), facial: z.string().max(20).optional(), acceso: z.string().max(20).optional(), firmware: z.string().max(80).optional(), zona: z.string().max(20).optional(), razon: z.string().max(600).optional(), dias: z.number().nullable().optional() });
const Body = z.object({ id: z.number().int().positive(), empresa: z.string().max(200), nit: z.string().max(40).default(""), pais: z.string().max(60).default(""), at: z.string().max(40), relojes: z.array(Reloj).max(3000) });
export type Consulta = z.infer<typeof Body> & { por: string; porEmail: string; guardado: string };
const IDX = "dispositivos:idx";
const KEY = (id: number) => `dispositivos:${id}`;

/** Lista de empresas consultadas (resumen) o el detalle de una (?id=). */
export async function GET(req: Request) {
  try {
    await requireUser();
    if (!storeReady()) return Response.json({ consultas: [] });
    const id = Number(new URL(req.url).searchParams.get("id"));
    if (id) { const c = await store.getJSON<Consulta>(KEY(id)); if (!c) throw new HttpError(404, "No hay consulta guardada de esa empresa."); return Response.json(c); }
    const ids = [...new Set(await store.list<number>(IDX, 500))];
    const todas = (await store.mgetJSON<Consulta>(ids.map(KEY))).filter(Boolean) as Consulta[];
    const consultas = todas.map(({ relojes, ...c }) => ({ ...c, total: relojes.length, online: relojes.filter((r) => r.estado === "Online").length }))
      .sort((a, b) => b.guardado.localeCompare(a.guardado));
    return Response.json({ consultas }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return errorResponse(e); }
}

/** Guarda lo que se leyó del Monitor de Relojes del portal. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) throw new HttpError(400, "Datos del portal no válidos.");
    const c: Consulta = { ...p.data, por: user.name, porEmail: user.email, guardado: new Date().toISOString() };
    if (storeReady()) { await store.setJSON(KEY(c.id), c); await store.push(IDX, c.id, 500); }
    return Response.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
