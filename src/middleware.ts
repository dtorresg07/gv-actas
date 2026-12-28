import { withAuth } from "next-auth/middleware";
import { ingresoEstricto } from "./lib/loginMode";
import { colaboradorPermitido } from "./lib/colaboradores";

/**
 * Bloquea toda la app (páginas y APIs) salvo /login y /api/auth.
 * Re-valida el dominio del token por si cambia la configuración de dominios.
 */
const allowed = (process.env.ALLOWED_EMAIL_DOMAINS ?? "geovictoria.com,geovictoria.pro,geo-victoria.com")
  .split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);

export default withAuth({
  pages: { signIn: "/login" },
  callbacks: {
    authorized: ({ token }) => {
      const email = (token?.email as string | undefined)?.toLowerCase() ?? "";
      if (!allowed.includes(email.split("@")[1] ?? "")) return false;
      if (!colaboradorPermitido(email)) return false;
      // Con el código por correo activo, las sesiones abiertas sin verificar (solo correo) dejan de valer.
      const via = (token?.via as string | undefined) ?? "";
      return !ingresoEstricto() || (!!via && via !== "email-only" && via !== "desconocido");
    },
  },
});

export const config = {
  // /mesa es pública: la Mesa de solicitudes tiene su propio acceso (Zoho o invitado por NIT).
  matcher: ["/((?!login|api/auth|api/zoho/login|api/zoho/callback|api/health|api/publico|_next/static|_next/image|fonts|brand|favicon.ico|mesa|dispositivos/portal.js).*)"],
};
