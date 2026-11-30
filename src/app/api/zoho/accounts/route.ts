import { requireUser, errorResponse } from "@/lib/auth";
import { config } from "@/lib/config";
import { searchAccounts, teamAuth } from "@/lib/integrations/zoho";
import { perUserMode, userAuth } from "@/lib/zoho/connection";

export const dynamic = "force-dynamic";

/** Buscador de empresas de Zoho para asociarlas a las tareas de CSS Tareas. */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 80);
    if (!config.zoho.clientId && !config.zoho.refreshToken) return Response.json({ cuentas: [] });
    const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
    return Response.json({ cuentas: await searchAccounts(auth, q) });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: e.message, code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
