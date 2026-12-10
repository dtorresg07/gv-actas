import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { canWriteCss } from "@/lib/config";
import { storeReady, StoreUnavailable } from "@/lib/store";
import { aiDisponible } from "@/lib/ai";
import { aplicarOps, leerCartera, validarOps } from "@/lib/cartera";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Toda la cartera (cualquier persona de GeoVictoria con sesión puede verla). */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    if (!storeReady()) throw new StoreUnavailable();
    const data = await leerCartera();
    return Response.json({
      data,
      user: { email: user.email.toLowerCase(), name: user.name },
      canWrite: canWriteCss(user.email),
      ia: aiDisponible(req),
      // Inicio de sesión con Microsoft en el navegador (lectura de correo y Teams). Requiere registrar /cartera como SPA en Entra ID.
      ms: (process.env.CARTERA_MS_CLIENT_ID || process.env.AZURE_AD_CLIENT_ID) ? { clientId: (process.env.CARTERA_MS_CLIENT_ID || process.env.AZURE_AD_CLIENT_ID)!, tenantId: process.env.CARTERA_MS_TENANT_ID || process.env.AZURE_AD_TENANT_ID || "organizations" } : null,
      at: new Date().toISOString(),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof StoreUnavailable) return Response.json({ error: e.message }, { status: 503 });
    return errorResponse(e);
  }
}

/** Escrituras en lote: solo el equipo CSS autorizado (CSS_WRITERS). */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (!canWriteCss(user.email)) throw new HttpError(403, "Tu usuario puede ver la cartera, pero no editarla.");
    const body = (await req.json().catch(() => null)) as { ops?: unknown } | null;
    let ops;
    try { ops = validarOps(body?.ops); } catch (e) { throw new HttpError(400, (e as Error).message); }
    await aplicarOps(ops);
    return Response.json({ ok: true, n: ops.length });
  } catch (e) {
    if (e instanceof StoreUnavailable) return Response.json({ error: e.message }, { status: 503 });
    return errorResponse(e);
  }
}
