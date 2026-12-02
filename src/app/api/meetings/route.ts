import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { config } from "@/lib/config";
import { clearMeetingsCache, listMeetingsPage, SamuError, samuMode } from "@/lib/integrations/samu";
import { SamuNotConnected } from "@/lib/samu/connection";
import { McpRateLimited } from "@/lib/samu/mcp";
import { actasDe } from "@/lib/actas";

export const dynamic = "force-dynamic";

/** Reuniones del usuario conectado, por tandas (?offset=). ?fresh=1 ignora la memoria de 1 minuto. */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const params = new URL(req.url).searchParams;
    const offset = Math.max(0, Math.min(1000, Number(params.get("offset") ?? 0) || 0));
    if (params.get("fresh") === "1") clearMeetingsCache(user.email);
    const page = await listMeetingsPage(user.email, user.name, offset).catch((e) => {
      if (e instanceof SamuNotConnected) throw e;
      if (e instanceof McpRateLimited) throw new HttpError(429, "Samu.ai pidió esperar un momento. Toca Actualizar en un minuto.");
      if (e instanceof SamuError || samuMode() === "user") {
        console.error(e.message);
        throw new HttpError(502, e instanceof SamuError && (e.status === 401 || e.status === 403)
          ? "Samu.ai rechazó la clave de la API. Avísale a TI para que revise SAMU_API_KEY."
          : "No pudimos conectar con Samu.ai. Reintentamos en un minuto.");
      }
      throw e;
    });
    const hechas = await actasDe(user.email);
    const light = page.meetings.map(({ samuSummary, samuTasks, ...m }) => ({ ...m, hasSamuSummary: !!samuSummary, generada: hechas.has(m.id) }));
    return Response.json({ meetings: light, nextOffset: page.nextOffset, total: page.total ?? null, days: config.samu.recentDays, demo: samuMode() === "mock", mode: samuMode(), syncedAt: new Date().toISOString() });
  } catch (e) {
    if (e instanceof SamuNotConnected) return Response.json({ error: e.message, code: "samu_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
