import { pageUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { SoporteTickets } from "@/components/SoporteTickets";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tickets de soporte · GeoVictoria" };

export default async function SoportePage() {
  const user = await pageUser();
  return (
    <>
      <TopBar name={user.name} email={user.email} />
      <main className="container">
        <SoporteTickets />
      </main>
    </>
  );
}
