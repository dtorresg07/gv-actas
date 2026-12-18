import { authOptions, loginModeNow, accessKeyRequired } from "@/lib/auth";
import { config } from "@/lib/config";
import { LoginButtons } from "./LoginButtons";
import { RoleTabs } from "./RoleTabs";
import { ClienteAcceso } from "./ClienteAcceso";
import { YoTeAyudo } from "@/components/YoTeAyudo";
import { RobotSvg as Robot } from "@/components/Robot";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  DominioNoPermitido: "Este generador es solo para cuentas corporativas de GeoVictoria. Ingresa con tu correo de la empresa.",
  NoVerificado: "Tu correo aún no está verificado. Verifícalo con tu proveedor e intenta de nuevo.",
  ClaveIncorrecta: "La clave del equipo no es correcta.",
  NoAutorizado: "Tu correo no tiene acceso como colaborador. Si deberías tenerlo, escríbele a Daniela Torres (Customer Success).",
  CodigoRequerido: "Para entrar necesitas el código que te enviamos a tu correo de GeoVictoria.",
  SesionVencida: "Por seguridad, ahora el ingreso se confirma con tu usuario de Zoho. Vuelve a entrar.",
  CodigoInvalido: "El código no es correcto. Revísalo e intenta de nuevo.",
  CodigoVencido: "El código venció. Pide uno nuevo.",
  DemasiadosIntentos: "Hiciste demasiados intentos. Pide un código nuevo.",
  UsaZoho: "Ahora el ingreso es con tu usuario de Zoho.",
  ZohoCancelado: "Cancelaste el ingreso con Zoho. Vuelve a pulsar «Entrar con Zoho» cuando quieras.",
  ZohoError: "Zoho no confirmó tu ingreso. Intenta de nuevo; si sigue fallando, escríbele a Daniela Torres.",
  ZohoVencido: "El ingreso con Zoho venció. Vuelve a pulsar «Entrar con Zoho».",
  ZohoNoConfigurado: "El ingreso con Zoho aún no está habilitado en la app.",
  AccessDenied: "Este generador es solo para cuentas corporativas de GeoVictoria. Ingresa con tu correo de la empresa.",
};

export default function LoginPage({ searchParams }: { searchParams: { error?: string; zt?: string } }) {
  // Antes de inicializar NextAuth, el id/nombre personalizado vive en `options`.
  const providers = authOptions.providers.map((p) => {
    const o = (p as { options?: { id?: string; name?: string } }).options;
    return { id: o?.id ?? p.id, name: o?.name ?? p.name };
  });
  const error = searchParams.error && ERRORS[searchParams.error];
  const loginMode = loginModeNow();
  const domains = config.allowedDomains.map((d) => "@" + d).join(" o ");

  return (
    <main className="login">
      <section className="login-art" aria-hidden="true">
        <span className="ring a" /><span className="ring b" />
        <img className="logo" src="/brand/logo-full-white.svg" alt="" />
        <div className="login-bot"><Robot size={150} /></div>
        <div>
          <h2>Estamos aquí para ayudarte</h2>
        </div>
        <div className="tag"><YoTeAyudo size={20} /></div>
      </section>
      <section className="side-form">
        <div className="panel">
          <div className="eyebrow">Bienvenido a GeoVictoria</div>
          <h1>¿Cómo ingresas?</h1>
          <RoleTabs
            colaborador={<>
              <p>{loginMode === "zoho" ? "Entra con tu usuario de Zoho. Así confirmamos que eres tú y tu Zoho CRM queda conectado." : loginMode === "code" ? "Por seguridad, te enviamos un código a tu correo de GeoVictoria para confirmar que eres tú." : "Usa tu correo de GeoVictoria. Así vemos solo tus reuniones."}</p>
              {error && <div className="notice err" role="alert" style={{ marginBottom: 16, textAlign: "left" }}>{error}</div>}
              <LoginButtons providers={providers} domains={domains} mode={loginMode} keyRequired={accessKeyRequired()} pase={searchParams.zt} />
            </>}
            cliente={<ClienteAcceso />}
          />
        </div>
      </section>
    </main>
  );
}
