import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { teamAuth } from "@/lib/integrations/zoho";
import { perUserMode, userAuth } from "@/lib/zoho/connection";
import { cuentasDeCss } from "@/lib/carteraZoho";
import { nitBase } from "@/lib/actualizador/zoho";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** Cuentas de un CSS en Zoho CRM, con los correos de sus contactos, su NIT, KAM y tipo de cliente. */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const css = (new URL(req.url).searchParams.get("css") ?? "").trim();
    if (!css || css.length > 80) throw new HttpError(400, "Elige un CSS.");
    const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
    const cuentas = await cuentasDeCss(auth, [css]);
    return Response.json({ cuentas: cuentas.map((c) => ({
      crmId: c.crmId, name: c.name, kam: c.kam, css: c.css, segment: c.segment, nit: nitBase(c.nit), gvIds: c.gvIds,
      emails: [...new Set(c.contactos.map((x) => x.email).filter(Boolean))],
    })) });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: "Conecta tu Zoho CRM.", code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
