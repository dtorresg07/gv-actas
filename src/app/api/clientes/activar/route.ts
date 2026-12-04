import { requireUser } from "@/lib/auth";
import { canWriteCss } from "@/lib/config";
import { delegadaActiva, guardarDelegada } from "@/lib/clientes";
import { readZoho } from "@/lib/zoho/connection";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function page(ok: boolean, title: string, msg: string) {
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Búsqueda de clientes</title>
<style>body{font-family:Nunito,system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#F5F7FA;color:#4E4E4E}div{background:#fff;padding:28px 32px;border-radius:12px;max-width:440px;text-align:center;box-shadow:0 2px 12px rgba(0,0,0,.06)}b{color:${ok ? "#0A8F5A" : "#B54708"}}a{color:#0081b3}</style></head>
<body><div><b>${title}</b><p>${msg}</p></div></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/**
 * Un usuario del grupo piloto con Zoho conectado deja activa la búsqueda de empresas por NIT para los clientes.
 * La app solo usa esta conexión para buscar Cuentas por NIT (lectura).
 */
export async function GET(req: Request) {
  let user;
  try { user = await requireUser(); } catch { return Response.redirect(new URL("/login", req.url), 302); }
  if (!canWriteCss(user.email)) return page(false, "Sin permiso", "Solo el grupo piloto puede activar la búsqueda de clientes.");
  const c = readZoho(user.email);
  if (!c) return page(false, "Primero conecta Zoho", `Abre <a href="/api/zoho/connect" target="_blank">Conectar Zoho</a>, autoriza, y vuelve a abrir esta página.`);
  await guardarDelegada({ email: c.email, refreshToken: c.refreshToken, accountsUrl: c.accountsUrl, apiDomain: c.apiDomain });
  const a = await delegadaActiva();
  return page(true, "Búsqueda por NIT activa", `Los clientes ya pueden encontrar su empresa en Zoho CRM con su NIT. Se usa la conexión de ${a?.email ?? user.email} solo para buscar cuentas.`);
}
