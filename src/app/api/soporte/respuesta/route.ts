import { z } from "zod";
import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { desk } from "@/lib/desk";
import { aiJSON, ocultarDatos } from "@/lib/ai";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const Body = z.object({ cliente: z.string().trim().max(200), deskIds: z.array(z.string().regex(/^\d{5,25}$/)).min(1).max(15) });
type Th = { id: string; direction?: string; createdTime?: string; summary?: string; isDescriptionThread?: boolean; visibility?: string };
const limpiar = (x: unknown) => String(x ?? "").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
const recortar = (x: string, n: number) => (x.length > n ? x.slice(0, n) + "…" : x);

async function contenido(ticketId: string, th: Th | undefined): Promise<string> {
  if (!th) return "";
  const d = await desk<{ plainText?: string; content?: string; summary?: string }>(`/tickets/${ticketId}/threads/${th.id}?include=plainText`).catch(() => null);
  // Se corta la parte citada de correos anteriores para quedarnos con lo nuevo.
  const t = limpiar(d?.plainText ?? d?.content ?? th.summary ?? "").split(/\n(?:El .{5,80} escribió:|On .{5,80} wrote:|De: .+\nEnviado:|-----Original Message-----)/)[0];
  return recortar(t, 2500);
}

/** Lo que pidió el cliente y lo que respondió Soporte en cada ticket, y una respuesta para el cliente redactada con IA. */
export async function POST(req: Request) {
  try {
    await requireUser();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) throw new HttpError(400, "Elige entre 1 y 15 tickets.");
    const casos = await Promise.all(p.data.deskIds.map(async (id) => {
      const t = await desk<Record<string, unknown>>(`/tickets/${id}`).catch(() => null);
      const ths = ((await desk<{ data?: Th[] }>(`/tickets/${id}/threads?limit=50&sortBy=sendDateTime`).catch(() => null))?.data ?? []).filter((x) => x.visibility !== "private");
      const primero = ths.find((x) => x.direction === "in");
      const salidas = ths.filter((x) => x.direction === "out");
      const solicitud = limpiar(t?.description) || (await contenido(id, primero));
      const respuesta = limpiar(t?.resolution) || (await contenido(id, salidas[salidas.length - 1]));
      return { id, numero: String(t?.ticketNumber ?? ""), asunto: String(t?.subject ?? ""), estado: String(t?.statusType ?? "") === "Closed" ? "Resuelto" : "En curso",
        solicitud: recortar(solicitud, 2500), respuesta: recortar(respuesta, 2500) };
    }));
    const oculto = ocultarDatos(casos.map((c, i) => `### Caso ${i + 1} · Ticket #${c.numero} · ${c.estado}\nAsunto: ${c.asunto}\nLo que pidió el cliente:\n${c.solicitud || "(sin texto)"}\nRespuesta de Soporte:\n${c.respuesta || "(Soporte aún no responde)"}`).join("\n\n"));
    const { data } = await aiJSON<{ casos?: { solicitud?: string; respuesta?: string; mensaje?: string }[] }>({
      system: `Eres Customer Success de GeoVictoria (plataforma de control de asistencia). Escribes al cliente ${p.data.cliente} el resultado de sus tickets de soporte.
Para cada caso, en el mismo orden:
- "solicitud": qué pidió el cliente, en 1 frase clara (sin saludos ni firmas).
- "respuesta": qué respondió o hizo Soporte, en 1 o 2 frases.
- "mensaje": lo que le decimos al cliente sobre el resultado, en 1 a 3 frases cálidas y concretas, en segunda persona del plural ("ustedes"). Si está resuelto, explica qué quedó hecho o qué deben hacer. Si está en curso, di qué falta y que seguimos pendientes. Si Soporte aún no responde, dilo sin culpar a nadie.
No inventes datos ni compromisos que no estén en el texto. No uses jerga interna (tipologías, SLA, escalamientos). Los marcadores [CORREO_n]/[NUMERO_n] son datos reales ocultos: cópialos tal cual.`,
      tool: { name: "respuestas", description: "Resumen y mensaje al cliente por ticket", schema: { type: "object", properties: { casos: { type: "array", items: { type: "object", properties: { solicitud: { type: "string" }, respuesta: { type: "string" }, mensaje: { type: "string" } }, required: ["solicitud", "respuesta", "mensaje"] } } }, required: ["casos"] } },
      user: oculto.texto, maxTokens: 4000,
    }, req);
    const r = (x: unknown) => oculto.restaurar(String(x ?? "")).trim();
    return Response.json({ casos: casos.map((c, i) => ({ id: c.id, numero: c.numero, estado: c.estado, solicitud: r(data.casos?.[i]?.solicitud) || c.solicitud.slice(0, 300), respuesta: r(data.casos?.[i]?.respuesta) || c.respuesta.slice(0, 300), mensaje: r(data.casos?.[i]?.mensaje) })) });
  } catch (e) {
    if (e instanceof Error && e.name === "DeskNotConnected") return Response.json({ error: "Zoho Desk no está conectado." }, { status: 409 });
    return errorResponse(e);
  }
}
