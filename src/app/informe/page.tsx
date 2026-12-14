import { pageUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { PageHero } from "@/components/PageHero";

export const dynamic = "force-dynamic";
export const metadata = { title: "Informe de Gestión Cuentas · GeoVictoria" };

export default async function InformePage() {
  const user = await pageUser();
  return (
    <>
      <TopBar name={user.name} email={user.email} />
      <main className="container">
        <PageHero eyebrow="Customer Success" title="Informe de Gestión Cuentas" lead="El resumen de la gestión de cada cuenta de la cartera, en un solo lugar." />
        <section className="card obra" role="status">
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 20h20" /><path d="M5 20 12 4l7 16" /><path d="M8.5 13h7" /></svg>
          <span className="soon-badge">En construcción</span>
          <h2>Estamos construyendo esta sección</h2>
          <p>El Informe de Gestión Cuentas está a cargo de <b>Clara Toro</b>. Muy pronto vas a encontrarlo aquí.</p>
          <p className="muted">Si tienes ideas de lo que debería incluir, escríbele a Clara.</p>
        </section>
      </main>
    </>
  );
}
