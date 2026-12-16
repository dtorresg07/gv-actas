import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions, sesionVerificada } from "./auth";
import { isAllowedEmail } from "./config";
import { colaboradorPermitido } from "./colaboradores";

/** Para páginas de servidor: usuario autenticado o redirección a /login. */
export async function pageUser() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email ?? "";
  if (!session || !isAllowedEmail(email) || !colaboradorPermitido(email) || !sesionVerificada((session as unknown as { via?: string }).via)) redirect("/login?error=SesionVencida");
  return {
    name: session.user?.name ?? email.split("@")[0],
    email,
    loginAt: (session as unknown as { loginAt?: number }).loginAt ?? 0,
  };
}
