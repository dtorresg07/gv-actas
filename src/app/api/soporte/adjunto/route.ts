import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { deskArchivo } from "@/lib/desk";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Descarga un documento que Soporte adjuntó en un ticket (Zoho Desk), con la conexión de la app. */
export async function GET(req: Request) {
  try {
    await requireUser();
    const u = new URL(req.url);
    const ruta = u.searchParams.get("ruta") ?? "";
    const nombre = (u.searchParams.get("nombre") ?? "adjunto").replace(/[\r\n"\\/]/g, "_").slice(0, 150);
    const r = await deskArchivo(ruta).catch((e: Error) => { if (e.name === "DeskNotConnected") throw e; throw new HttpError(400, e.message); });
    if (!r.ok || !r.body) throw new HttpError(r.status === 404 ? 404 : 502, "No pudimos descargar el adjunto desde Zoho Desk.");
    return new Response(r.body, { headers: {
      "Content-Type": r.headers.get("content-type") ?? "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nombre)}`,
      "Cache-Control": "private, no-store",
    } });
  } catch (e) {
    if (e instanceof Error && e.name === "DeskNotConnected") return Response.json({ error: "Zoho Desk no está conectado." }, { status: 409 });
    return errorResponse(e);
  }
}
