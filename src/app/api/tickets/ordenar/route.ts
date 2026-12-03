import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { config } from "@/lib/config";
import { MODULOS, TIPOS_TICKET, URGENCIAS } from "@/lib/tickets";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * IA para redactar tickets: con clave de Anthropic, o por el AI Gateway de Vercel
 * (AI_GATEWAY_API_KEY, o TICKETS_AI_GATEWAY=on para usar el token OIDC del proyecto).
 */
function aiClient(req: Request): { client: Anthropic; model: string } | null {
  if (config.anthropic.apiKey) return { client: new Anthropic({ apiKey: config.anthropic.apiKey }), model: config.anthropic.model };
  const gwKey = process.env.AI_GATEWAY_API_KEY || (process.env.TICKETS_AI_GATEWAY === "on" ? req.headers.get("x-vercel-oidc-token") ?? process.env.VERCEL_OIDC_TOKEN : undefined);
  if (!gwKey) return null;
  return { client: new Anthropic({ apiKey: gwKey, baseURL: "https://ai-gateway.vercel.sh" }), model: process.env.TICKETS_AI_MODEL || "anthropic/claude-haiku-4.5" };
}

/** ¿Está disponible redactar con IA? */
export async function GET(req: Request) {
  try { await requireUser(); return Response.json({ ia: !!aiClient(req) }); }
  catch (e) { return errorResponse(e); }
}

const Body = z.object({ relato: z.string().trim().min(10).max(6000), empresa: z.string().max(200).optional() });

const TOOL = {
  name: "ticket",
  description: "Campos del ticket de soporte, en español sencillo, sin inventar datos.",
  input_schema: {
    type: "object" as const,
    properties: {
      resumen: { type: "string", description: "Una frase corta (máx. 70 caracteres) que diga qué pasa." },
      empresa: { type: "string", description: "Empresa cliente si se menciona; vacío si no." },
      tipo: { type: "string", enum: TIPOS_TICKET.map((t) => t.id) },
      modulo: { type: "string", enum: [...MODULOS, ""] },
      urgencia: { type: "string", enum: URGENCIAS.map((u) => u.id) },
      relato: { type: "string", description: "Qué está pasando, reescrito en lenguaje cercano, claro y fácil de entender: frases cortas, ideas en orden (qué pasa, dónde, qué se ve en pantalla, qué ya se intentó). Sin muletillas ni repeticiones. Conserva todos los datos que dio la persona (nombres, cifras, correos, mensajes de error). Primera persona del plural cuando aplique." },
      afectados: { type: "string", description: "A quién afecta, si se dijo; vacío si no." },
      desde: { type: "string", description: "Desde cuándo pasa, si se dijo; vacío si no." },
      pasos: { type: "string", description: "Pasos para ver el problema, uno por línea, si se dijeron; vacío si no." },
      esperado: { type: "string", description: "Qué necesita la persona o qué debería pasar; vacío si no se dijo." },
      contactoNombre: { type: "string", description: "Nombre del contacto del cliente si se dijo; vacío si no." },
      contactoDato: { type: "string", description: "Correo o teléfono del contacto si se dijo; vacío si no." },
    },
    required: ["resumen", "tipo", "urgencia", "relato"],
  },
};

/** Ordena lo que la persona contó (escrito o dictado) en los campos del ticket. Nunca inventa datos. */
export async function POST(req: Request) {
  try {
    await requireUser();
    const ai = aiClient(req);
    if (!ai) throw new HttpError(501, "La redacción con IA no está activada.");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Cuéntanos un poco más para poder ordenarlo.");
    const res = await ai.client.messages.create({
      model: ai.model, max_tokens: 1500, temperature: 0.2,
      system: "Eres parte del equipo de GeoVictoria (control de asistencia y turnos). Un colaborador te cuenta, escrito o dictado por voz, un problema o solicitud de un cliente. Organiza sus ideas y mejora la redacción para que Soporte lo entienda a la primera: lenguaje cercano, amable y fácil de entender, frases cortas, sin tecnicismos innecesarios. Corrige errores de dictado y puntuación. No inventes nada: si un dato no se dijo, déjalo vacío. Urgencia: Urgente solo si la operación está detenida; Alta si afecta a muchas personas, nómina o un cierre; Media si afecta a algunas; Baja si es consulta o mejora.",
      tools: [TOOL], tool_choice: { type: "tool", name: TOOL.name },
      messages: [{ role: "user", content: `${parsed.data.empresa ? `Empresa indicada: ${parsed.data.empresa}\n` : ""}Relato del colaborador:\n${parsed.data.relato}` }],
    });
    const block = res.content.find((b) => b.type === "tool_use");
    if (!block || block.type !== "tool_use") throw new HttpError(502, "No pudimos ordenar el relato. Intenta de nuevo.");
    return Response.json({ campos: block.input });
  } catch (e) { return errorResponse(e); }
}
