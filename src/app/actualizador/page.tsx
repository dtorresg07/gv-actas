import { pageUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { ActualizadorDatos } from "@/components/ActualizadorDatos";

export const dynamic = "force-dynamic";
export const metadata = { title: "Actualizador de datos · GeoVictoria" };

export default async function ActualizadorPage() {
  const user = await pageUser();
  return (
    <>
      <TopBar name={user.name} email={user.email} />
      <main className="container">
        <ActualizadorDatos />
      </main>
    </>
  );
}
