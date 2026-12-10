import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { teamAuth } from "@/lib/integrations/zoho";
import { perUserMode, userAuth } from "@/lib/zoho/connection";
import { contactosDeCuenta } from "@/lib/carteraZoho";

export const dynamic = "force-dynamic";

/** Contactos asociados a una cuenta de Zoho CRM (para el acta manual). */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const id = new URL(req.url).searchParams.get("cuenta") ?? "";
    if (!/^\d{5,25}$/.test(id)) throw new HttpError(400, "Cuenta inválida.");
    if (!config.zoho.clientId && !config.zoho.refreshToken) return Response.json({ contactos: [] });
    const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
    return Response.json({ contactos: await contactosDeCuenta(auth, id) });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: e.message, code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
