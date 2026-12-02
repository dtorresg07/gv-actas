import { pageUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { TicketBuilder } from "@/components/TicketBuilder";

export const dynamic = "force-dynamic";
export const metadata = { title: "Generar tickets · GeoVictoria" };

export default async function TicketsPage() {
  const user = await pageUser();
  return (
    <>
      <TopBar name={user.name} email={user.email} />
      <main className="container">
        <TicketBuilder user={{ name: user.name, email: user.email }} />
      </main>
    </>
  );
}
