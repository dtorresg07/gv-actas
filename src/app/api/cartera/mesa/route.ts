import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { teamAuth } from "@/lib/integrations/zoho";
import { perUserMode, userAuth } from "@/lib/zoho/connection";
import { solicitudesDeEmpresa } from "@/lib/carteraMesa";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

/** Solicitudes de reunión y de revisión de una empresa en la Mesa de solicitudes. */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const crmId = new URL(req.url).searchParams.get("crmId") ?? "";
    if (!/^\d{5,25}$/.test(crmId)) throw new HttpError(400, "Cuenta inválida.");
    const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
    return Response.json({ solicitudes: await solicitudesDeEmpresa(auth, crmId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: "Conecta tu Zoho CRM para ver las solicitudes.", code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
