/**
 * IA para redactar: con clave propia de Anthropic o, en Vercel, por el AI Gateway con el token OIDC
 * del proyecto (sin clave). Prueba varios modelos en orden y devuelve un objeto JSON validado por el llamador.
 */
import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config";

type Schema = { type: "object"; properties: Record<string, unknown>; required?: string[] };
export type AiRequest = { system: string; user: string; tool: { name: string; description: string; schema: Schema }; maxTokens?: number; modelos?: string[]; timeoutMs?: number };

const GATEWAY = "https://ai-gateway.vercel.sh/v1";
// Del más capaz para redactar en español al más económico; si uno no está disponible, se prueba el siguiente.
const MODELOS = (process.env.TICKETS_AI_MODELS || "anthropic/claude-haiku-4.5,google/gemini-2.5-flash,openai/gpt-4.1-mini,google/gemini-2.5-flash-lite").split(",").map((m) => m.trim()).filter(Boolean);

// Groq: gratis con límites de uso y sin guardar los datos por defecto. Se activa con GROQ_API_KEY.
const GROQ = "https://api.groq.com/openai/v1";
const GROQ_MODELOS = (process.env.GROQ_MODELS || "openai/gpt-oss-120b,llama-3.3-70b-versatile,openai/gpt-oss-20b").split(",").map((m) => m.trim()).filter(Boolean);

// Gemini (Google AI Studio): plan gratis con clave GEMINI_API_KEY, por su endpoint compatible con OpenAI.
const GEMINI = "https://generativelanguage.googleapis.com/v1beta/openai";
const GEMINI_MODELOS = (process.env.GEMINI_MODELS || "gemini-flash-latest,gemini-3.5-flash,gemini-3.8-flash,gemini-flash-lite-latest,gemini-3.5-flash-lite").split(",").map((m) => m.trim()).filter(Boolean);

function gatewayToken(req?: Request): string | undefined {
  if (process.env.TICKETS_AI === "off") return undefined;
  return process.env.AI_GATEWAY_API_KEY || req?.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN || undefined;
}

export function aiDisponible(req?: Request): boolean {
  if (process.env.TICKETS_AI === "off") return false;
  return !!config.anthropic.apiKey || !!process.env.GEMINI_API_KEY || !!process.env.GROQ_API_KEY || !!gatewayToken(req);
}

export class AiError extends Error {
  detalle: string;
  constructor(msg: string, detalle = "") { super(msg); this.detalle = detalle; }
}

/** Devuelve los argumentos que el modelo entregó a la herramienta (el JSON estructurado) y el modelo usado. */
export async function aiJSON<T>(r: AiRequest, req?: Request): Promise<{ data: T; model: string }> {
  if (config.anthropic.apiKey) {
    const res = await new Anthropic({ apiKey: config.anthropic.apiKey }).messages.create({
      model: config.anthropic.model, max_tokens: r.maxTokens ?? 2000, temperature: 0.3, system: r.system,
      tools: [{ name: r.tool.name, description: r.tool.description, input_schema: r.tool.schema }], tool_choice: { type: "tool", name: r.tool.name },
      messages: [{ role: "user", content: r.user }],
    });
    const b = res.content.find((x) => x.type === "tool_use");
    if (!b || b.type !== "tool_use") throw new AiError("La IA no devolvió el resultado esperado.");
    return { data: b.input as T, model: config.anthropic.model };
  }
  const gemini = process.env.GEMINI_API_KEY;
  const groq = process.env.GROQ_API_KEY;
  const token = gemini || groq || gatewayToken(req);
  if (!token) throw new AiError("La IA no está disponible.");
  const base = gemini ? GEMINI : groq ? GROQ : GATEWAY;
  let last = "";
  for (const model of r.modelos ?? (gemini ? GEMINI_MODELOS : groq ? GROQ_MODELOS : MODELOS)) {
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model, temperature: 0.3, max_tokens: r.maxTokens ?? 2000, ...(gemini ? { reasoning_effort: "low" } : {}),
          messages: [{ role: "system", content: r.system }, { role: "user", content: r.user }],
          tools: [{ type: "function", function: { name: r.tool.name, description: r.tool.description, parameters: r.tool.schema } }],
          // Gemini acepta "required" (obliga a usar una herramienta); los demás, la herramienta por nombre.
          tool_choice: gemini ? "required" : { type: "function", function: { name: r.tool.name } },
        }),
        signal: AbortSignal.timeout(r.timeoutMs ?? 25000),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: { message?: string; type?: string }; choices?: { message?: { content?: string; tool_calls?: { function?: { arguments?: string } }[] } }[] };
      if ((res.status === 503 || res.status === 429) && !r.modelos) { /* saturado: pasa al siguiente modelo */ }
      if (!res.ok) { last += `${model}: ${res.status} ${(d.error?.message ?? JSON.stringify(d).slice(0, 160))}`.trim() + " | "; if (res.status === 401) break; continue; }
      const msg = d.choices?.[0]?.message;
      const raw = msg?.tool_calls?.[0]?.function?.arguments ?? msg?.content ?? "";
      const json = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
      return { data: JSON.parse(json) as T, model };
    } catch (e) { last += `${model}: ${(e as Error).message} | `; }
  }
  console.error("IA: sin modelo disponible.", last);
  throw new AiError("La IA no respondió en este momento.", last.slice(0, 900));
}

/**
 * Antes de enviar a un servicio externo: cambia correos y números largos (teléfonos, NIT, cédulas) por marcadores ([CORREO_1], [NUMERO_1])
 * y devuelve la función para restaurarlos en la respuesta.
 */
export function ocultarDatos(texto: string): { texto: string; restaurar: (s: string) => string } {
  const mapa = new Map<string, string>();
  let nc = 0, nt = 0;
  let out = texto.replace(/[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}/gi, (m) => { const k = `[CORREO_${++nc}]`; mapa.set(k, m); return k; });
  out = out.replace(/(?:\+?\d[\d\s().-]{6,}\d)/g, (m) => { if (m.replace(/\D/g, "").length < 7) return m; const k = `[NUMERO_${++nt}]`; mapa.set(k, m.trim()); return k; });
  return { texto: out, restaurar: (s: string) => s.replace(/\[(?:CORREO|NUMERO)_\d+\]/g, (k) => mapa.get(k) ?? k) };
}

/** Modelos de Gemini disponibles para la clave configurada (diagnóstico). */
export async function geminiModelos(): Promise<string[]> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return [];
  const res = await fetch(`${GEMINI}/models`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10000) });
  const d = (await res.json().catch(() => ({}))) as { data?: { id: string }[] };
  return (d.data ?? []).map((m) => m.id.replace(/^models\//, "")).filter((id) => /flash|pro/.test(id) && !/image|tts|audio|live|embedding/.test(id));
}
