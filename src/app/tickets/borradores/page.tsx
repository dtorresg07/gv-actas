import { pageUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { TicketDrafts } from "@/components/TicketDrafts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Borradores de tickets · GeoVictoria" };

export default async function BorradoresPage() {
  const user = await pageUser();
  return (
    <>
      <TopBar name={user.name} email={user.email} />
      <main className="container">
        <TicketDrafts user={{ name: user.name, email: user.email }} />
      </main>
    </>
  );
}
