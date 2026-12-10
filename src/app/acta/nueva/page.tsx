import { pageUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { ActaManual } from "@/components/ActaManual";

export const dynamic = "force-dynamic";
export const metadata = { title: "Acta manual · GeoVictoria" };

export default async function ActaManualPage() {
  const user = await pageUser();
  return (
    <>
      <TopBar name={user.name} email={user.email} />
      <main className="container">
        <ActaManual user={{ name: user.name, email: user.email }} />
      </main>
    </>
  );
}
