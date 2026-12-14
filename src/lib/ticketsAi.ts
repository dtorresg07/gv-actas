/** Redacción de tickets con IA: lógica de casos del KAM de GeoVictoria + reglas del humanizer. */
import { aiJSON, ocultarDatos } from "./ai";
import { parecido, pareceTranscripcion } from "./ticketsCalidad";
import { MODULOS, PEDIR, RIESGOS, TIPOS_TICKET, URGENCIAS } from "./tickets";

export const TOOL = {
  name: "ticket",
  description: "Campos del ticket de soporte, en español sencillo, sin inventar datos.",
  schema: {
    type: "object" as const,
    properties: {
      resumen: { type: "string", description: "Título técnico del caso (máx. 70 caracteres, sin punto final): síntoma + dónde ocurre. Ej.: «Reporte de horas extras programado no llega al gerente». No copies la primera frase del relato." },
      empresa: { type: "string", description: "Empresa cliente si se menciona; vacío si no." },
      tipo: { type: "string", enum: TIPOS_TICKET.map((t) => t.id) },
      modulo: { type: "string", enum: [...MODULOS, ""] },
      urgencia: { type: "string", enum: URGENCIAS.map((u) => u.id) },
      relato: { type: "string", description: "Comportamiento actual REESCRITO por ti (no copiado): qué falla, en qué módulo o pantalla de GeoVictoria, a quién y desde cuándo, y qué se ve (mensajes de error entre comillas). 2 a 4 frases en lenguaje técnico de soporte. Solo los hechos del problema: NO repitas aquí validaciones, impacto, riesgo, antecedentes ni la solicitud. Conserva nombres, cifras, fechas y marcadores [CORREO_n]/[NUMERO_n]." },
      afectados: { type: "string", description: "A quién afecta, si se dijo; vacío si no." },
      desde: { type: "string", description: "Desde cuándo pasa, si se dijo; vacío si no." },
      pasos: { type: "string", description: "Pasos para ver el problema, uno por línea, si se dijeron; vacío si no." },
      esperado: { type: "string", description: "Solicitud concreta a Soporte: qué debe revisar, corregir o confirmar. Vacío si no se dijo." },
      comportamientoEsperado: { type: "string", description: "Cómo debería funcionar la plataforma, si se dijo; vacío si no." },
      validaciones: { type: "string", description: "Qué ya revisó el colaborador y qué encontró, si se dijo; vacío si no." },
      antecedentes: { type: "string", description: "Tickets, configuraciones o acuerdos previos mencionados. Si la persona dice que pasa otra vez o que no es la primera vez, escribe: El cliente indica que no es la primera vez que ocurre. Vacío si no hay nada de esto." },
      impacto: { type: "string", description: "Cómo afecta al cliente (procesos, usuarios, reportes, nómina, liquidaciones), contado tal como lo dijo la persona, sin exagerar ni suponer consecuencias. Si hay riesgo de cancelación, menciónalo aquí en una frase neutra. Vacío si no se dijo." },
      riesgo: { type: "string", enum: RIESGOS.map((r) => r.id), description: "Relación con el cliente: inconforme si hay queja o molestia; riesgo de cancelación si mencionó irse, cancelar o no renovar." },
      hipotesis: { type: "string", description: "Entre 1 y 3 posibles causas que Soporte debería revisar, una por línea, redactadas como hipótesis («Revisar si…», «Validar que…»). Basadas en cómo funciona una plataforma de asistencia (configuración, turnos asignados, permisos del usuario, sincronización del reloj o la app, filtros del reporte, integraciones). Nunca afirmes que esa es la causa. Vacío si el caso es una consulta o una solicitud simple." },
      preguntas: { type: "array", items: { type: "string" }, description: "Hasta 4 datos concretos que faltan y que Soporte probablemente pedirá antes de investigar (por ejemplo: un ejemplo de colaborador afectado con su documento, la fecha exacta de una marcación, el nombre del reporte, una captura del error). Escríbelos como preguntas cortas al colaborador. Lista vacía si no falta nada importante." },
      pedir: { type: "array", items: { type: "string", enum: PEDIR.map((p) => p.id) }, description: "Qué pedir a Soporte en su respuesta según el caso: en un error, origen, plan y tiempo; si algo cambió o desapareció, también trazabilidad, usuario, fecha e historico. Lista vacía en consultas." },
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
Tu trabajo es ANALIZAR y ESTRUCTURAR el caso, no transcribirlo ni solo corregir la ortografía. Un buen resultado se nota porque Soporte puede empezar a investigar sin devolver el ticket: el título dice el síntoma, el relato está reescrito con vocabulario de la plataforma, cada dato está en su campo, hay hipótesis a revisar y quedan identificados los datos que faltan.
Entiende qué necesita el cliente y qué quiere lograr el KAM.
- Si es un error de plataforma, estructúralo para facilitar el diagnóstico: comportamiento esperado, comportamiento actual, validaciones ya hechas, impacto y solicitud concreta.
- Si hay una queja o molestia, identifica el riesgo con el cliente (inconforme o riesgo de cancelación) y deja la emoción fuera de la descripción técnica: va como impacto en la relación.
- Si es una solicitud (crear usuarios, cambiar una configuración), deja claro qué se pide, para quién y con qué datos.
- No asumas que el error es de Soporte o de la plataforma sin evidencia: pide investigar el origen. Diferencia hechos de hipótesis.
- No inventes datos ni prometas nada en nombre de otras áreas. Si un dato no se dijo, deja el campo vacío y, si Soporte lo va a necesitar, ponlo en "preguntas".
- Reparte la información: cada idea va en UN solo campo (problema → relato; lo revisado → validaciones; consecuencias → impacto; lo que se pide → esperado). No la repitas.
- Traduce el lenguaje coloquial al de la plataforma: "no le cuentan las horas" → las horas no se calculan en el Libro de asistencia; "el aparato" → el reloj o dispositivo de marcación; "no le sale" → no aparece en el reporte o en la pantalla correspondiente.
- La solicitud ("esperado") debe ser accionable y específica: qué revisar, en qué cuenta o usuario, y qué resultado se espera.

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

Antes de responder, compara tu "relato" con el texto original: si se parece frase por frase, vuelve a escribirlo desde cero con tus palabras y en orden lógico. Relee cada campo y corrige cualquiera de estos vicios. El resultado debe sonar a una persona del equipo de GeoVictoria escribiendo a un compañero de Soporte.

CRITERIOS DE URGENCIA
Urgente solo si la operación está detenida (por ejemplo, nadie puede marcar). Alta si afecta a muchas personas, la nómina, una liquidación o un cierre próximo, o si hay riesgo de cancelación. Media si afecta a algunas personas. Baja si es una consulta o mejora.`;


/** Redacta el ticket con IA a partir del relato (correos y números se ocultan antes de enviar). */
export async function redactarTicket(relato: string, empresa: string | undefined, req?: Request) {
  const oculto = ocultarDatos(relato);
  const user = `${empresa ? `Empresa indicada: ${empresa}\n` : ""}Relato del colaborador (puede venir de un dictado). Los marcadores como [CORREO_1] o [NUMERO_1] son datos reales ocultos: cópialos tal cual donde correspondan.\n"""\n${oculto.texto}\n"""`;
  const pedirIA = (extra = "") => aiJSON<Record<string, unknown>>({
    system: SYSTEM, tool: { name: TOOL.name, description: TOOL.description, schema: TOOL.schema }, maxTokens: 3000, user: user + extra,
  }, req);
  let { data, model } = await pedirIA();
  let revisado = false;
  // Segunda pasada si la primera solo transcribió: se le pide analizar y reescribir.
  if (pareceTranscripcion(oculto.texto, data ?? {})) {
    try {
      const r = await pedirIA(`\n\nUn primer intento devolvió casi el mismo texto del colaborador, sin análisis:\n"""\n${String(data?.relato ?? "")}\n"""\nEso no sirve. Reescribe el relato con tus palabras y vocabulario de la plataforma, separa la información en sus campos y propone hipótesis y preguntas de datos faltantes.`);
      data = r.data; model = r.model; revisado = true;
    } catch { /* se queda con el primer intento */ }
  }
  const allowed = new Set(Object.keys(TOOL.schema.properties));
  const ids = new Set<string>(PEDIR.map((p) => p.id));
  const campos: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    if (!allowed.has(k)) continue;
    if (typeof v === "string") campos[k] = oculto.restaurar(v);
    else if (k === "preguntas" && Array.isArray(v)) campos[k] = v.filter((x) => typeof x === "string" && x.trim()).slice(0, 4).map((x) => oculto.restaurar(x as string));
    else if (k === "pedir" && Array.isArray(v)) campos[k] = v.filter((x) => typeof x === "string" && ids.has(x));
  }
  return { campos, model, revisado, parecido: Math.round(parecido(relato, String(campos.relato ?? "")) * 100) };
}
