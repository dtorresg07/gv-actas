import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { teamAuth } from "@/lib/integrations/zoho";
import { perUserMode, userAuth } from "@/lib/zoho/connection";
import { datosInforme } from "@/lib/informe";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/** Datos del Informe de Gestión de una cuenta (tickets de Zoho Desk en un rango de fechas). */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const u = new URL(req.url);
    const crmId = u.searchParams.get("crmId") ?? "";
    const desde = u.searchParams.get("desde") ?? "", hasta = u.searchParams.get("hasta") ?? "";
    if (!/^\d{5,25}$/.test(crmId)) throw new HttpError(400, "Elige una empresa.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || desde > hasta) throw new HttpError(400, "Revisa el rango de fechas.");
    if ((Date.parse(hasta) - Date.parse(desde)) / 864e5 > 400) throw new HttpError(400, "El rango puede ser de hasta 13 meses.");
    const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
    return Response.json(await datosInforme(auth, crmId, desde, hasta), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof Error && e.name === "DeskNotConnected") return Response.json({ error: "Zoho Desk no está conectado.", code: "desk_not_connected", activar: "/api/cartera/activar-desk" }, { status: 409 });
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: "Conecta tu Zoho CRM.", code: "zoho_not_connected" }, { status: 409 });
    const st = (e as { status?: number }).status;
    if (st === 404) return Response.json({ error: (e as Error).message }, { status: 404 });
    return errorResponse(e);
  }
}
