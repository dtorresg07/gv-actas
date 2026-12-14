import { errorResponse, requireUser } from "@/lib/auth";
import { config, emailVariants } from "@/lib/config";
import { teamAuth, zohoApi } from "@/lib/integrations/zoho";
import { perUserMode, userAuth } from "@/lib/zoho/connection";
import { deskActivo } from "@/lib/desk";
import { CSS_CARTERA } from "@/lib/carteraZoho";

export const dynamic = "force-dynamic";

/** Quién soy en Zoho CRM (mi nombre como CSS), la lista de CSS y si Zoho Desk está conectado. */
export async function GET() {
  try {
    const user = await requireUser();
    let nombre = "";
    if (config.zoho.clientId || config.zoho.refreshToken) {
      try {
        const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
        const vs = emailVariants(user.email);
        for (let page = 1; page <= 5 && !nombre; page++) {
          const d = await zohoApi<{ users?: { full_name?: string; email?: string }[]; info?: { more_records?: boolean } }>(auth, `/users?type=ActiveUsers&per_page=200&page=${page}`);
          nombre = d?.users?.find((u) => u.email && vs.includes(u.email.toLowerCase()))?.full_name ?? "";
          if (!d?.info?.more_records) break;
        }
      } catch (e) { if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ yo: { nombre: user.name, email: user.email }, css: CSS_CARTERA, desk: !!(await deskActivo().catch(() => null)), zoho: false }); }
    }
    return Response.json({ yo: { nombre: nombre || user.name, email: user.email }, css: CSS_CARTERA, desk: !!(await deskActivo().catch(() => null)), zoho: true });
  } catch (e) { return errorResponse(e); }
}
