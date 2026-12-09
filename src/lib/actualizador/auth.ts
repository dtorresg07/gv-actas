import { requireUser, HttpError } from "@/lib/auth";
import { canWriteCss, config } from "@/lib/config";
import { teamAuth } from "@/lib/integrations/zoho";
import { perUserMode, userAuth } from "@/lib/zoho/connection";

/** Acceso a Zoho para el Actualizador: el de la persona (su propia cuenta) o el token del equipo. */
export async function authActualizador(escribir: boolean) {
  const user = await requireUser();
  if (escribir && !canWriteCss(user.email)) throw new HttpError(403, "Por ahora solo el grupo piloto puede escribir contactos en Zoho CRM.");
  if (!config.zoho.clientId && !config.zoho.refreshToken) throw new HttpError(400, "Zoho CRM no está configurado en la app.");
  return { user, auth: perUserMode() ? await userAuth(user.email) : await teamAuth() };
}
