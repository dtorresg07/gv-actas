import { startFlow } from "@/lib/zoho/connection";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** "Entrar con Zoho": lleva a la autorización de Zoho con el usuario de cada persona. */
export async function GET(req: Request) {
  if (!config.zoho.clientId || !config.zoho.clientSecret) return Response.redirect(new URL("/login?error=ZohoNoConfigurado", req.url), 302);
  return Response.redirect(startFlow(req, "", "login"), 302);
}
