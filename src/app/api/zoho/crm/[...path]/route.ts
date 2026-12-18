import { errorResponse, requireUser } from "@/lib/auth";
import { userAuth } from "@/lib/zoho/connection";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Puente al Zoho CRM de cada persona con la conexión que hizo al entrar con Zoho.
 * Así la Mesa de solicitudes no vuelve a pedir el ingreso a Zoho. Solo la API de CRM v8.
 */
async function puente(req: Request, { params }: { params: { path: string[] } }) {
  try {
    const user = await requireUser();
    const ruta = (params.path ?? []).map(encodeURIComponent).join("/");
    if (!ruta || params.path.some((p) => p === ".." || p === ".")) return Response.json({ error: "Ruta no válida." }, { status: 400 });
    let a;
    try { a = await userAuth(user.email); } catch { return Response.json({ code: "zoho_not_connected", error: "Conecta tu Zoho CRM." }, { status: 401 }); }
    const u = new URL(req.url);
    const headers: Record<string, string> = { Authorization: `Zoho-oauthtoken ${a.token}` };
    const ct = req.headers.get("content-type");
    if (ct) headers["Content-Type"] = ct;
    const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer();
    const r = await fetch(`${a.apiDomain}/crm/v8/${ruta}${u.search}`, { method: req.method, headers, body, cache: "no-store" });
    const out = new Headers();
    for (const h of ["content-type", "content-disposition"]) { const v = r.headers.get(h); if (v) out.set(h, v); }
    out.set("Cache-Control", "private, no-store");
    return new Response(r.status === 204 ? null : r.body, { status: r.status, headers: out });
  } catch (e) { return errorResponse(e); }
}
export { puente as GET, puente as POST, puente as PUT, puente as PATCH, puente as DELETE };
