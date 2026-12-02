import { store, storeReady } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Estado público mínimo (sin datos): versión desplegada y si la base de datos responde. */
export async function GET() {
  let db: "ok" | "sin configurar" | "error" = storeReady() ? "ok" : "sin configurar";
  if (db === "ok") {
    try { await store.setJSON("health", { at: new Date().toISOString() }); if (!(await store.getJSON("health"))) db = "error"; }
    catch (e) { console.error("Health: base de datos", (e as Error).message); db = "error"; }
  }
  return Response.json({ db, version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local" });
}
