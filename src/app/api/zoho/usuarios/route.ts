import { errorResponse, requireUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { teamAuth, zohoApi } from "@/lib/integrations/zoho";
import { perUserMode, userAuth } from "@/lib/zoho/connection";

export const dynamic = "force-dynamic";

/** Personas de GeoVictoria (usuarios activos de Zoho CRM) para elegir asistentes. */
export async function GET() {
  try {
    const user = await requireUser();
    if (!config.zoho.clientId && !config.zoho.refreshToken) return Response.json({ usuarios: [] });
    const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
    const out: { nombre: string; email: string; rol: string }[] = [];
    for (let page = 1; page <= 3; page++) {
      const d = await zohoApi<{ users?: { full_name?: string; email?: string; role?: { name?: string }; profile?: { name?: string } }[]; info?: { more_records?: boolean } }>(auth, `/users?type=ActiveUsers&per_page=200&page=${page}`).catch(() => null);
      for (const u of d?.users ?? []) if (u.full_name && u.email) out.push({ nombre: u.full_name, email: u.email.toLowerCase(), rol: u.role?.name ?? "" });
      if (!d?.info?.more_records) break;
    }
    return Response.json({ usuarios: out.sort((a, b) => a.nombre.localeCompare(b.nombre)) }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ usuarios: [] });
    return errorResponse(e);
  }
}
