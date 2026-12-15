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
