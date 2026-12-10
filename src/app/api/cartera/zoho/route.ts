import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { teamAuth } from "@/lib/integrations/zoho";
import { perUserMode, userAuth } from "@/lib/zoho/connection";
import { CSS_CARTERA, cuentasDeCss } from "@/lib/carteraZoho";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** Cuentas de Zoho CRM de las CSS de la cartera (solo lectura; la página decide qué guardar). */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    if (!config.zoho.clientId && !config.zoho.refreshToken) throw new HttpError(400, "Zoho CRM no está configurado en la app.");
    const crmId = new URL(req.url).searchParams.get("crmId") ?? "";
    if (crmId && !/^\d{5,25}$/.test(crmId)) throw new HttpError(400, "Cuenta inválida.");
    const pedidas = new URL(req.url).searchParams.get("css")?.split("|").map((x) => x.trim()).filter(Boolean);
    const css = pedidas?.length ? pedidas.slice(0, 10) : CSS_CARTERA;
    const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
    const cuentas = await cuentasDeCss(auth, css, crmId || undefined);
    return Response.json({ css, cuentas, at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: "Conecta tu Zoho CRM para traer las cuentas.", code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
