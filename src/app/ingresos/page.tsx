import { redirect } from "next/navigation";
import { pageUser } from "@/lib/session";
import { puedeActualizar } from "@/lib/colaboradores";
import { TopBar } from "@/components/TopBar";
import { PageHero } from "@/components/PageHero";
import { IngresosClientes } from "@/components/IngresosClientes";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ingreso clientes · GeoVictoria" };

export default async function IngresosPage() {
  const user = await pageUser();
  if (!puedeActualizar(user.email)) redirect("/");
  return (
    <>
      <TopBar name={user.name} email={user.email} />
      <main className="container">
        <PageHero eyebrow="Control de uso" title="Ingreso clientes" lead="Cada vez que un cliente entra por «Soy cliente»: cuándo ingresó, si abrió la agenda y si agendó una sesión con su CSS o solo ingresó sin hacer ningún proceso." />
        <IngresosClientes />
      </main>
    </>
  );
}
