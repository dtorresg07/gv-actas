import { pageUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { PageHero } from "@/components/PageHero";
import { Dispositivos } from "@/components/Dispositivos";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dispositivos por cliente · GeoVictoria" };

export default async function DispositivosPage() {
  const user = await pageUser();
  return (
    <>
      <TopBar name={user.name} email={user.email} />
      <main className="container">
        <PageHero eyebrow="Portal Clients" title="Dispositivos por cliente" lead="Busca la empresa por nombre o ID y trae del Monitor de Relojes del Portal Clients los seriales y nombres de sus relojes, con tu propio usuario de GeoVictoria." />
        <Dispositivos />
      </main>
    </>
  );
}
