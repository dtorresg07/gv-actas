import { z } from "zod";
import { buscarCuentaPorNit, soloDigitos } from "@/lib/clientes";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({ nit: z.string().trim().min(5).max(25) });
const ip = (req: Request) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "anon";

/** Busca la empresa del cliente en Zoho CRM por su NIT (público, con límite de intentos). */
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  const nit = p.success ? soloDigitos(p.data.nit) : "";
  if (nit.length < 6 || nit.length > 15) return Response.json({ error: "Escribe el NIT de tu empresa, solo números (sin dígito de verificación también sirve)." }, { status: 400 });
  const n = await store.incr(`rl:nit:${ip(req)}`, 600).catch(() => 0);
  if (n > 15) return Response.json({ error: "Hiciste muchas búsquedas seguidas. Espera unos minutos e intenta de nuevo." }, { status: 429 });
  try {
    const { cuentas, fuente } = await buscarCuentaPorNit(nit, new URL(req.url).origin);
    return Response.json({ cuentas: cuentas.slice(0, 5).map((c) => ({ id: c.id ?? null, name: c.name, css: c.css ?? null, kam: c.kam ?? null })), fuente });
  } catch (e) {
    console.error("Búsqueda por NIT:", e);
    return Response.json({ error: "No pudimos consultar el CRM en este momento. Intenta de nuevo en unos minutos." }, { status: 502 });
  }
}
