import { z } from "zod";
import { citasDelCliente, leerPase } from "@/lib/bookings";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({ pase: z.string().min(20).max(2000) });
const ip = (req: Request) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "anon";

/** Citas de Zoho Bookings del cliente invitado (solo las suyas, con el pase que recibió al registrarse). */
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  const pase = p.success ? leerPase(p.data.pase) : null;
  if (!pase) return Response.json({ error: "Tu acceso venció. Vuelve a ingresar con el NIT." }, { status: 401 });
  const n = await store.incr(`rl:citas:${ip(req)}`, 600).catch(() => 0);
  if (n > 150) return Response.json({ error: "Demasiadas consultas." }, { status: 429 });
  try {
    const citas = await citasDelCliente({ email: pase.email, telefono: pase.telefono });
    if (citas === null) return Response.json({ activo: false, citas: [] });
    return Response.json({ activo: true, citas });
  } catch (e) {
    console.error("Citas Bookings:", e);
    return Response.json({ activo: true, citas: [], error: "No pudimos consultar Zoho Bookings." }, { status: 502 });
  }
}
