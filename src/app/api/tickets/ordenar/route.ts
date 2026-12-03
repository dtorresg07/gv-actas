import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { AiError, aiDisponible, aiJSON, ocultarDatos } from "@/lib/ai";
import { MODULOS, RIESGOS, TIPOS_TICKET, URGENCIAS } from "@/lib/tickets";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** ¿Está disponible redactar con IA? */
export async function GET(req: Request) {
  try { await requireUser(); return Response.json({ ia: aiDisponible(req) }); }
  catch (e) { return errorResponse(e); }
}

const Body = z.object({ relato: z.string().trim().min(10).max(6000), empresa: z.string().max(200).optional() });

const TOOL = {
  name: "ticket",
  description: "Campos del ticket de soporte, en español sencillo, sin inventar datos.",
  schema: {
    type: "object" as const,
    properties: {
      resumen: { type: "string", description: "Una frase corta (máx. 70 caracteres) que diga qué pasa, sin punto final." },
      empresa: { type: "string", description: "Empresa cliente si se menciona; vacío si no." },
      tipo: { type: "string", enum: TIPOS_TICKET.map((t) => t.id) },
      modulo: { type: "string", enum: [...MODULOS, ""] },
      urgencia: { type: "string", enum: URGENCIAS.map((u) => u.id) },
      relato: { type: "string", description: "Qué está pasando, reescrito en lenguaje cercano, claro y fácil de entender: frases cortas, ideas en orden (qué pasa, dónde, qué se ve en pantalla, qué ya se intentó). Sin muletillas ni repeticiones. Conserva todos los datos que dio la persona (nombres, cifras, correos, mensajes de error). Primera persona del plural cuando aplique." },
      afectados: { type: "string", description: "A quién afecta, si se dijo; vacío si no." },
      desde: { type: "string", description: "Desde cuándo pasa, si se dijo; vacío si no." },
      pasos: { type: "string", description: "Pasos para ver el problema, uno por línea, si se dijeron; vacío si no." },
      esperado: { type: "string", description: "Solicitud concreta a Soporte: qué debe revisar, corregir o confirmar. Vacío si no se dijo." },
      comportamientoEsperado: { type: "string", description: "Cómo debería funcionar la plataforma, si se dijo; vacío si no." },
      validaciones: { type: "string", description: "Qué ya revisó el colaborador y qué encontró, si se dijo; vacío si no." },
      antecedentes: { type: "string", description: "Tickets, configuraciones o acuerdos previos mencionados; vacío si no." },
      impacto: { type: "string", description: "Cómo afecta al cliente: procesos, usuarios, reportes, nómina o liquidaciones. Vacío si no se dijo." },
      riesgo: { type: "string", enum: RIESGOS.map((r) => r.id), description: "Relación con el cliente: inconforme si hay queja o molestia; riesgo de cancelación si mencionó irse, cancelar o no renovar." },
      contactoNombre: { type: "string", description: "Nombre del contacto del cliente si se dijo; vacío si no." },
      contactoDato: { type: "string", description: "Correo o teléfono del contacto si se dijo; vacío si no." },
    },
    required: ["resumen", "tipo", "urgencia", "relato"],
  },
};

/** Ordena lo que la persona contó (escrito o dictado) en los campos del ticket. Nunca inventa datos. */
/**
 * Instrucciones de redacción: la lógica de casos para Soporte del KAM de GeoVictoria y las reglas del
 * "humanizer" (quitar los vicios de la escritura de IA) para que el texto suene a una persona del equipo.
 */
const SYSTEM = `Eres el asistente de un Key Account Manager (KAM) SMB de GeoVictoria Colombia, empresa de control de asistencia, turnos y jornadas laborales. Un colaborador te cuenta, escrito o dictado por voz (con errores de dictado, muletillas e ideas desordenadas), un caso de un cliente que debe escalar a Soporte.

OBJETIVO
No te limites a corregir el texto: entiende qué necesita el cliente y qué quiere lograr el KAM.
- Si es un error de plataforma, estructúralo para facilitar el diagnóstico: comportamiento esperado, comportamiento actual, validaciones ya hechas, impacto y solicitud concreta.
- Si hay una queja o molestia, identifica el riesgo con el cliente (inconforme o riesgo de cancelación) y deja la emoción fuera de la descripción técnica: va como impacto en la relación.
- Si es una solicitud (crear usuarios, cambiar una configuración), deja claro qué se pide, para quién y con qué datos.
- No asumas que el error es de Soporte o de la plataforma sin evidencia: pide investigar el origen. Diferencia hechos de hipótesis.
- No inventes datos ni prometas nada en nombre de otras áreas. Si un dato no se dijo, deja el campo vacío.

CÓMO ESCRIBIR (para Soporte: técnico, estructurado, preciso, pero cercano y fácil de entender)
- Español de Colombia, con ortografía, tildes y puntuación correctas. Corrige las palabras mal transcritas por el dictado.
- Frases cortas y claras, en orden lógico. Varía el largo: unas cortas y otras un poco más largas.
- Conserva todos los datos que dio la persona: nombres, cifras, fechas, correos, sedes y mensajes de error (estos últimos entre comillas).
- Usa verbos simples (es, tiene, no llega, no carga) y di quién hace qué. Evita la voz pasiva cuando esconde al actor.
- Primera persona del plural cuando hable el equipo ("revisamos", "necesitamos").

EVITA ESTOS VICIOS DE TEXTO ESCRITO POR IA
- Contrastes de relleno: "no es X, sino Y", "no solo X, sino también Y". Di la idea directamente.
- Frases de cierre que repiten la idea o la dramatizan ("Esto es clave.", "Así de simple.").
- Introducciones que anuncian en vez de decir ("Cabe destacar que", "Es importante mencionar que", "A continuación").
- Enumeraciones de tres elementos forzadas para sonar completo.
- Rayas o guiones largos (— o –) como conectores: usa punto, coma o dos puntos.
- Palabras infladas: crucial, fundamental, clave, vital, robusto, integral, potenciar, optimizar, garantizar, impactar de manera significativa, en el marco de, a nivel de.
- Exageraciones, tono de venta, emojis, negritas o mayúsculas para enfatizar.
- Muletillas del dictado: eh, bueno, pues, o sea, digamos, este, resulta que, lo que pasa es que.

Antes de responder, relee cada campo y corrige cualquiera de estos vicios. El resultado debe sonar a una persona del equipo de GeoVictoria escribiendo a un compañero de Soporte.

CRITERIOS DE URGENCIA
Urgente solo si la operación está detenida (por ejemplo, nadie puede marcar). Alta si afecta a muchas personas, la nómina, una liquidación o un cierre próximo, o si hay riesgo de cancelación. Media si afecta a algunas personas. Baja si es una consulta o mejora.`;

export async function POST(req: Request) {
  try {
    await requireUser();
    if (!aiDisponible(req)) throw new HttpError(501, "La redacción con IA no está activada.");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Cuéntanos un poco más para poder ordenarlo.");
    // Correos y teléfonos no salen de la app: se reemplazan por marcadores y se restauran en la respuesta.
    const oculto = ocultarDatos(parsed.data.relato);
    const { data, model } = await aiJSON<Record<string, unknown>>({
      system: SYSTEM, tool: { name: TOOL.name, description: TOOL.description, schema: TOOL.schema },
      user: `${parsed.data.empresa ? `Empresa indicada: ${parsed.data.empresa}\n` : ""}Relato del colaborador (puede venir de un dictado). Los marcadores como [CORREO_1] o [NUMERO_1] son datos reales ocultos: cópialos tal cual donde correspondan.\n"""\n${oculto.texto}\n"""`,
    }, req);
    // Solo campos de texto conocidos; nada que no esté en el esquema.
    const allowed = new Set(Object.keys(TOOL.schema.properties));
    const campos = Object.fromEntries(Object.entries(data ?? {}).filter(([k, v]) => allowed.has(k) && typeof v === "string").map(([k, v]) => [k, oculto.restaurar(v as string)]));
    return Response.json({ campos, model });
  } catch (e) {
    if (e instanceof AiError) return Response.json({ error: e.message, code: "ai_unavailable" }, { status: 503 });
    return errorResponse(e);
  }
}
