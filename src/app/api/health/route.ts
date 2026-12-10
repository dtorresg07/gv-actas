import { store, storeReady } from "@/lib/store";
import { AiError, aiDisponible, aiJSON, geminiModelos } from "@/lib/ai";
import { redactarTicket } from "@/lib/ticketsAi";
import { bookingsActivo, probarBookings } from "@/lib/bookings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Estado público mínimo (sin datos): versión desplegada, base de datos y, con ?ia=1, si la IA de
 * redacción responde (una prueba mínima, como máximo una vez por minuto).
 */
export async function GET(req: Request) {
  let db: "ok" | "sin configurar" | "error" = storeReady() ? "ok" : "sin configurar";
  if (db === "ok") {
    try { await store.setJSON("health", { at: new Date().toISOString() }); if (!(await store.getJSON("health"))) db = "error"; }
    catch (e) { console.error("Health: base de datos", (e as Error).message); db = "error"; }
  }
  const out: Record<string, unknown> = { db, version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local", ia: aiDisponible(req) ? "configurada" : "no" };
  out.microsoft365 = process.env.CARTERA_MS_CLIENT_ID || process.env.AZURE_AD_CLIENT_ID ? "configurado" : "no";
  out.bookings = db === "ok" && (await bookingsActivo().catch(() => null)) ? "conectado" : "no";
  if (new URL(req.url).searchParams.get("bookings") === "1" && out.bookings === "conectado") out.pruebaBookings = await probarBookings().catch((e) => ({ error: (e as Error).message }));
  const modelo = new URL(req.url).searchParams.get("modelo")?.replace(/[^\w.\-/]/g, "").slice(0, 60) || undefined;
  if (new URL(req.url).searchParams.get("ia") === "1" && out.ia === "configurada" && db === "ok") {
    const last = modelo || new URL(req.url).searchParams.get("demo") === "1" ? null : await store.getJSON<{ at: number; r: unknown }>("health:ia").catch(() => null);
    if (last && Date.now() - last.at < 60000) out.prueba = last.r;
    else {
      let r: unknown;
      const t0 = Date.now();
      try {
        if (new URL(req.url).searchParams.get("demo") === "1") {
          // Caso de ejemplo fijo (sin datos reales) para revisar la calidad de la redacción.
          const demo = await redactarTicket("eh bueno el cliente esta muy molesto porque otra vez no le llega el reporte de horas extras al gerente desde el lunes y dice que si sigue asi va a cancelar. ya revisamos la configuracion del envio y esta activa. lo usan para pagar la nomina el viernes, necesitamos que revisen porque no se envia, el correo del gerente es gerente@ejemplo.com", "Empresa Demo", req);
          r = { estado: "ok", model: demo.model, campos: demo.campos, ms: Date.now() - t0 };
          throw null;
        }
        const { data, model } = await aiJSON<{ ok?: string }>({ system: "Responde solo con la herramienta.", user: "Di 'listo'.", maxTokens: 400,
          tool: { name: "respuesta", description: "Respuesta corta", schema: { type: "object", properties: { ok: { type: "string" } }, required: ["ok"] } }, ...(modelo ? { modelos: [modelo] } : {}) }, req);
        r = { estado: "ok", model, respuesta: data.ok, ms: Date.now() - t0 };
      } catch (e) { if (e === null) { /* demo lista */ } else r = { estado: "error", ms: Date.now() - t0, detalle: e instanceof AiError && e.detalle ? e.detalle : (e as Error).message }; }
      if ((r as { estado: string }).estado === "error") (r as Record<string, unknown>).modelos = await geminiModelos().catch((e) => [`error: ${(e as Error).message}`]);
      await store.setJSON("health:ia", { at: Date.now(), r }).catch(() => {});
      out.prueba = r;
    }
  }
  return Response.json(out);
}
