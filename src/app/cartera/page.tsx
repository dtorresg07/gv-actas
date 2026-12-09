import { pageUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cartera CS · GeoVictoria" };

/** Cartera CS: sección del panel lateral. La herramienta corre en /cartera-app (misma sesión y mismo dominio). */
export default async function CarteraPage() {
  const user = await pageUser();
  return (
    <>
      <TopBar name={user.name} email={user.email} section="Cartera CS" />
      <main className="cartera-frame">
        <iframe src="/cartera-app/index.html" title="Cartera CS" />
      </main>
    </>
  );
}
