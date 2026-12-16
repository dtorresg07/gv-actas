import { pageUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { PageHero } from "@/components/PageHero";
import { InformeCuentas, SLIDE_CSS } from "@/components/InformeCuentas";

export const dynamic = "force-dynamic";
export const metadata = { title: "Informe de Gestión Cuentas · GeoVictoria" };

export default async function InformePage() {
  const user = await pageUser();
  return (
    <>
      <TopBar name={user.name} email={user.email} />
      <main className="container">
        <PageHero eyebrow="Customer Success" title="Informe de Gestión Cuentas" lead="Elige las empresas y el mes, y genera el informe de soporte con la marca GeoVictoria. Revisa cada diapositiva, ajusta lo que necesites y descárgalo en PowerPoint o PDF." />
        <style dangerouslySetInnerHTML={{ __html: SLIDE_CSS }} />
        <InformeCuentas />
      </main>
    </>
  );
}
