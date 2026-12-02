import { pageUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { ActaEditor } from "@/components/ActaEditor";

export const dynamic = "force-dynamic";

export default async function ActaPage({ params, searchParams }: { params: { meetingId: string }; searchParams: { nueva?: string } }) {
  const user = await pageUser();
  return (
    <>
      <TopBar name={user.name} email={user.email} />
      <main className="container">
        <ActaEditor meetingId={params.meetingId} nueva={searchParams.nueva === "1"} user={{ name: user.name, email: user.email }} />
      </main>
    </>
  );
}
