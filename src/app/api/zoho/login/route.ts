import { startFlow } from "@/lib/zoho/connection";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** "Entrar con Zoho": lleva a la autorización de Zoho con el usuario de cada persona. */
export async function GET(req: Request) {
  if (!config.zoho.clientId || !config.zoho.clientSecret) return Response.redirect(new URL("/login?error=ZohoNoConfigurado", req.url), 302);
  // consent=1: se piden los permisos otra vez para que Zoho entregue la conexión permanente al CRM.
  return Response.redirect(startFlow(req, "", "login", new URL(req.url).searchParams.get("consent") === "1"), 302);
}
