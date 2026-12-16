import { z } from "zod";
import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { desk } from "@/lib/desk";
import { aiJSON, ocultarDatos } from "@/lib/ai";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const Body = z.object({ cliente: z.string().trim().max(200), deskIds: z.array(z.string().regex(/^\d{5,25}$/)).min(1).max(15) });
type Th = { id: string; direction?: string; createdTime?: string; summary?: string; isDescriptionThread?: boolean; visibility?: string; attachmentCount?: string | number; status?: string };
type Adj = { id: string; name: string; size?: string | number; href?: string };
export type AdjuntoSoporte = { nombre: string; tam: number; ruta: string; fecha: string };
/** Ruta interna /tickets/... a partir del href de Desk, para descargarlo por /api/soporte/adjunto. */
const rutaAdj = (href: string | undefined, tid: string, thid: string, aid: string) => {
  const m = String(href ?? "").match(/\/tickets\/\d+\/(?:threads\/\d+\/)?attachments\/\d+\/content/);
  return m ? m[0] : `/tickets/${tid}/threads/${thid}/attachments/${aid}/content`;
};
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
      // La solución: el campo Resolución de Desk y la última respuesta de Soporte (la del cierre).
      const ultima = await contenido(id, salidas[salidas.length - 1]);
      const resol = limpiar(t?.resolution);
      const respuesta = [resol && `Resolución registrada: ${resol}`, ultima && `Última respuesta de Soporte al cliente: ${ultima}`].filter(Boolean).join("\n");
      // Documentos que dejó Soporte: adjuntos de sus respuestas (de la más reciente a la más antigua).
      const adjuntos: AdjuntoSoporte[] = [];
      for (const th of salidas.slice(-6).reverse()) {
        if (!Number(th.attachmentCount ?? 0)) continue;
        const d = await desk<{ attachments?: Adj[] }>(`/tickets/${id}/threads/${th.id}`).catch(() => null);
        for (const a of d?.attachments ?? []) if (!adjuntos.some((x) => x.nombre === a.name)) adjuntos.push({ nombre: a.name, tam: Number(a.size ?? 0), ruta: rutaAdj(a.href, id, th.id, a.id), fecha: th.createdTime ?? "" });
      }
      return { id, numero: String(t?.ticketNumber ?? ""), asunto: String(t?.subject ?? ""), estado: String(t?.statusType ?? "") === "Closed" ? "Resuelto" : "En curso",
        solicitud: recortar(solicitud, 2500), respuesta: recortar(respuesta, 3500), adjuntos };
    }));
    const oculto = ocultarDatos(casos.map((c, i) => `### Caso ${i + 1} · Ticket #${c.numero} · ${c.estado}\nAsunto: ${c.asunto}\nLo que pidió el cliente:\n${c.solicitud || "(sin texto)"}\nRespuesta y solución de Soporte:\n${c.respuesta || "(Soporte aún no responde)"}${c.adjuntos.length ? `\nDocumentos que dejó Soporte: ${c.adjuntos.map((a) => a.nombre).join(", ")}` : ""}`).join("\n\n"));
    const { data } = await aiJSON<{ casos?: { solicitud?: string; respuesta?: string; mensaje?: string }[] }>({
      system: `Eres Customer Success de GeoVictoria (plataforma de control de asistencia). Escribes al cliente ${p.data.cliente} el resultado de sus tickets de soporte.
Para cada caso, en el mismo orden:
- "solicitud": qué pidió el cliente, en 1 frase clara (sin saludos ni firmas).
- "respuesta": la solución que dio Soporte, en 1 o 2 frases (uso interno).
- "mensaje": la solución explicada para el cliente, en palabras simples y en segunda persona del plural ("ustedes"), de 2 a 4 frases. Lee la resolución y la última respuesta de Soporte y tradúcelas: qué se encontró, qué se hizo y, si el cliente debe hacer algo, los pasos concretos en la plataforma (por ejemplo «En Reportes > Asistencia, elijan…»). Si hay documentos de Soporte, menciona que los adjuntamos y para qué sirven. Si está en curso, di qué falta y que seguimos pendientes. Si Soporte aún no responde, dilo sin culpar a nadie.
No inventes datos ni compromisos que no estén en el texto. No uses jerga interna (tipologías, SLA, escalamientos). Los marcadores [CORREO_n]/[NUMERO_n] son datos reales ocultos: cópialos tal cual.`,
      tool: { name: "respuestas", description: "Resumen y mensaje al cliente por ticket", schema: { type: "object", properties: { casos: { type: "array", items: { type: "object", properties: { solicitud: { type: "string" }, respuesta: { type: "string" }, mensaje: { type: "string" } }, required: ["solicitud", "respuesta", "mensaje"] } } }, required: ["casos"] } },
      user: oculto.texto, maxTokens: 4000,
    }, req);
    const r = (x: unknown) => oculto.restaurar(String(x ?? "")).trim();
    return Response.json({ casos: casos.map((c, i) => ({ id: c.id, numero: c.numero, estado: c.estado, solicitud: r(data.casos?.[i]?.solicitud) || c.solicitud.slice(0, 300), respuesta: r(data.casos?.[i]?.respuesta) || c.respuesta.slice(0, 300), mensaje: r(data.casos?.[i]?.mensaje), adjuntos: c.adjuntos })) });
  } catch (e) {
    if (e instanceof Error && e.name === "DeskNotConnected") return Response.json({ error: "Zoho Desk no está conectado." }, { status: 409 });
    return errorResponse(e);
  }
}
