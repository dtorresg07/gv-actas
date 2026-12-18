/**
 * ¿El ingreso de colaboradores exige un código enviado al correo?
 * - LOGIN_MODE=code → sí.  - LOGIN_MODE=email → no (solo para emergencias).
 * - Sin LOGIN_MODE: sí, apenas está configurado el correo que envía los códigos (SMTP_USER y SMTP_PASS).
 * Sin dependencias para poder usarse también en el middleware.
 */
export function codigoActivo(): boolean {
  const m = (process.env.LOGIN_MODE ?? "").toLowerCase();
  if (m === "code") return true;
  if (m === "email") return false;
  return !!(process.env.SMTP_USER && process.env.SMTP_PASS);
}

/**
 * ¿Los colaboradores entran con su usuario de Zoho? Sí, por defecto, cuando la app tiene la conexión de Zoho
 * (ZOHO_CLIENT_ID y ZOHO_CLIENT_SECRET). LOGIN_MODE=email o LOGIN_MODE=code lo apagan.
 */
export function zohoLoginActivo(): boolean {
  const m = (process.env.LOGIN_MODE ?? "").toLowerCase();
  if (m === "zoho") return true;
  if (m === "email" || m === "code") return false;
  return !!(process.env.ZOHO_CLIENT_ID && process.env.ZOHO_CLIENT_SECRET);
}
/** Con Zoho o con código activos, solo valen sesiones verificadas (no las de solo correo). */
export const ingresoEstricto = () => codigoActivo() || zohoLoginActivo();
