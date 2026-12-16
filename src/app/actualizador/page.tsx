import { pageUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { Directorio } from "@/components/Directorio";
import { puedeActualizar } from "@/lib/colaboradores";

export const dynamic = "force-dynamic";
export const metadata = { title: "Directorio · GeoVictoria" };

export default async function ActualizadorPage() {
  const user = await pageUser();
  return (
    <>
      <TopBar name={user.name} email={user.email} />
      <main className="container">
        <Directorio actualizador={puedeActualizar(user.email)} />
      </main>
    </>
  );
}
