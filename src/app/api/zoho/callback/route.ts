import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import crypto from "node:crypto";
import { FLOW_COOKIE, cookieOpts, exchangeCode, finishFlow, loginConZoho, readZoho, saveZoho } from "@/lib/zoho/connection";
import { seal } from "@/lib/samu/seal";
import { isAllowedEmail } from "@/lib/config";
import { colaboradorPermitido, correoCanonico } from "@/lib/colaboradores";
import { guardarBookings } from "@/lib/bookings";
import { guardarDesk } from "@/lib/desk";
import { guardarAnalytics } from "@/lib/analytics";
import { unseal } from "@/lib/samu/seal";

const ZOHO_LOGIN_COOKIE = "gv_zl";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Página mínima que avisa a la pestaña del acta y se cierra (así no se pierde lo editado). */
function page(ok: boolean, msg: string) {
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Zoho</title>
<style>body{font-family:Nunito,system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#F5F7FA;color:#4E4E4E}div{background:#fff;padding:28px 32px;border-radius:12px;max-width:380px;text-align:center;box-shadow:0 2px 12px rgba(0,0,0,.06)}b{color:${ok ? "#0A8F5A" : "#B54708"}}</style></head>
<body><div><b>${ok ? "Zoho conectado" : "No se pudo conectar"}</b><p>${msg}</p></div>
<script>try{window.opener&&window.opener.postMessage({gvZoho:${ok ? "true" : "false"}},location.origin)}catch(e){}${ok ? "setTimeout(function(){window.close()},1200)" : ""}</script></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/** Regreso del "Entrar con Zoho": valida la cuenta, deja conectado su Zoho CRM y entrega un pase de un minuto para abrir la sesión. */
async function ingreso(req: Request, p: URLSearchParams, yaConsintio: boolean) {
  const a = (error: string) => Response.redirect(new URL(`/login?error=${error}`, req.url), 302);
  if (p.get("error")) return a(p.get("error") === "access_denied" ? "ZohoCancelado" : "ZohoError");
  if (!p.get("code")) return a("ZohoError");
  try {
    const z = await loginConZoho(req, p.get("code")!, p.get("accounts-server"));
    if (!isAllowedEmail(z.email)) return a("DominioNoPermitido");
    if (!colaboradorPermitido(z.email)) return a("NoAutorizado");
    const email = correoCanonico(z.email);
    if (z.conexion) saveZoho({ email, ...z.conexion }); // su Zoho CRM queda conectado de una vez para toda la app
    else if (!readZoho(email) && !yaConsintio) return Response.redirect(new URL("/api/zoho/login?consent=1", req.url), 302); // sin conexión guardada: se pide una vez el permiso permanente
    const nonce = crypto.randomBytes(16).toString("base64url");
    cookies().set(ZOHO_LOGIN_COOKIE, nonce, cookieOpts(120));
    const pase = seal({ email, name: z.name, nonce, exp: Date.now() + 60_000 }, "zoho-login");
    return Response.redirect(new URL(`/login?zt=${encodeURIComponent(pase)}`, req.url), 302);
  } catch (e) {
    console.error("Ingreso con Zoho:", e);
    return a("ZohoError");
  }
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const flujo = unseal<{ state: string; email: string; kind?: string; c?: boolean }>(cookies().get(FLOW_COOKIE)?.value, "zoho-flow");
  if (flujo?.kind === "login") {
    cookies().delete(FLOW_COOKIE);
    if (flujo.state !== q.get("state")) return Response.redirect(new URL("/login?error=ZohoVencido", req.url), 302);
    return ingreso(req, q, !!flujo.c);
  }
  let user;
  try { user = await requireUser(); } catch { return Response.redirect(new URL("/login", req.url), 302); }
  const p = new URL(req.url).searchParams;
  const flow = unseal<{ state: string; email: string; kind?: "crm" | "bookings" | "desk" | "analytics" }>(cookies().get(FLOW_COOKIE)?.value, "zoho-flow");
  cookies().delete(FLOW_COOKIE);

  if (p.get("error") === "no-configurado") return page(false, "La conexión con Zoho aún no está habilitada en la app.");
  if (p.get("error")) return page(false, p.get("error") === "access_denied" ? "Cancelaste la autorización. Puedes cerrar esta pestaña." : "Zoho no autorizó el acceso. Cierra esta pestaña e inténtalo de nuevo.");
  if (!flow || flow.state !== p.get("state") || flow.email !== user.email || !p.get("code")) return page(false, "El enlace venció. Cierra esta pestaña e inténtalo de nuevo.");
  try {
    if (flow.kind === "bookings") {
      const t = await exchangeCode(req, p.get("code")!, p.get("accounts-server"));
      await guardarBookings({ email: user.email, refreshToken: t.refreshToken, accountsUrl: t.accountsUrl, apiDomain: t.apiDomain });
      return page(true, "Listo: la Mesa ya puede leer las citas de Zoho Bookings. Cuando un cliente reserve, verá su fecha y hora sin escribirlas.");
    }
    if (flow.kind === "analytics") {
      const t = await exchangeCode(req, p.get("code")!, p.get("accounts-server"));
      await guardarAnalytics({ email: user.email, refreshToken: t.refreshToken, accountsUrl: t.accountsUrl });
      return page(true, "Listo: el Informe de Gestión Cuentas ya puede leer Zoho Analytics. Vuelve al informe y genéralo.");
    }
    if (flow.kind === "desk") {
      const t = await exchangeCode(req, p.get("code")!, p.get("accounts-server"));
      await guardarDesk({ email: user.email, refreshToken: t.refreshToken, accountsUrl: t.accountsUrl });
      return page(true, "Listo: Cartera CS ya puede leer los tickets de Zoho Desk. Vuelve a la cartera y pulsa «Tickets Desk».");
    }
    await finishFlow(req, user.email, p.get("code")!, p.get("accounts-server"));
    return page(true, "Ya puedes volver al acta y crear las tareas. Esta pestaña se cerrará sola.");
  } catch (e) {
    console.error("Callback Zoho:", e);
    return page(false, "No pudimos completar la conexión. Cierra esta pestaña e inténtalo de nuevo.");
  }
}
