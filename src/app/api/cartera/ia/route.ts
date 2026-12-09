import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { AiError, aiDisponible, aiJSON, ocultarDatos } from "@/lib/ai";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * IA de la cartera: contexto de la cuenta, actas a partir de notas, handover e ingesta de correos.
 * La página arma la instrucción completa; aquí solo se ejecuta y se devuelve el texto o el JSON pedido.
 */
export async function POST(req: Request) {
  try {
    await requireUser();
    if (!aiDisponible(req)) throw new HttpError(503, "La IA no está disponible en este momento.");
    const body = (await req.json().catch(() => null)) as { prompt?: unknown; json?: unknown } | null;
    const prompt = typeof body?.prompt === "string" ? body.prompt : "";
    if (!prompt.trim() || prompt.length > 120_000) throw new HttpError(400, "Instrucción vacía o demasiado larga.");
    const json = body?.json !== false;
    const system = "Eres el asistente de Customer Success de GeoVictoria. Respondes en español neutro, claro y concreto, sin inventar datos que no estén en lo que te entregan.";
    const tool = json
      ? { name: "responder_json", description: "Entrega la respuesta pedida como un JSON válido, en texto.", schema: { type: "object" as const, properties: { json: { type: "string", description: "El JSON completo pedido en la instrucción, como texto" } }, required: ["json"] } }
      : { name: "responder_texto", description: "Entrega el texto pedido.", schema: { type: "object" as const, properties: { texto: { type: "string", description: "El texto completo pedido en la instrucción" } }, required: ["texto"] } };
    // Correos y números largos (teléfonos, NIT) no salen hacia el servicio de IA: se reemplazan por marcadores y se restauran al volver.
    const oculto = ocultarDatos(prompt);
    const { data: raw0, model } = await aiJSON<{ json?: string; texto?: string }>({ system, user: oculto.texto, tool, maxTokens: 4000, timeoutMs: 50000 }, req);
    const data = { json: raw0.json != null ? oculto.restaurar(String(raw0.json)) : undefined, texto: raw0.texto != null ? oculto.restaurar(String(raw0.texto)) : undefined };
    if (json) {
      const raw = String(data.json ?? "").trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
      let result: unknown;
      try { result = JSON.parse(raw); } catch { throw new AiError("La IA respondió en un formato inesperado."); }
      return Response.json({ result, model });
    }
    return Response.json({ text: String(data.texto ?? ""), model });
  } catch (e) {
    if (e instanceof AiError) return Response.json({ error: e.message }, { status: 502 });
    return errorResponse(e);
  }
}
