/** Acta manual con IA: ordena lo que la persona escribió o dictó sobre una reunión presencial. */
import { aiJSON, ocultarDatos } from "./ai";

const persona = { type: "object" as const, properties: { nombre: { type: "string" }, rol: { type: "string", description: "Cargo o rol si se dijo; vacío si no." } }, required: ["nombre"] };

export const TOOL = {
  name: "acta_manual",
  description: "Campos del acta de una reunión presencial de GeoVictoria con un cliente, sin inventar datos.",
  schema: {
    type: "object" as const,
    properties: {
      tipo: { type: "string", enum: ["Acta de reunión", "Acta de seguimiento", "Acta de capacitación", "Acta de implementación", "Acta de kickoff"], description: "Tipo de reunión según lo contado. Si no es claro, Acta de reunión." },
      objetivo: { type: "string", description: "Para qué fue la reunión, en una o dos frases. Vacío si no se puede deducir." },
      fecha: { type: "string", description: "Fecha de la reunión en AAAA-MM-DD si se dijo (resuelve 'hoy', 'ayer', 'el martes' con la fecha de referencia); vacío si no." },
      horaInicio: { type: "string", description: "Hora de inicio HH:MM (24 h) si se dijo; vacío si no." },
      horaFin: { type: "string", description: "Hora de fin HH:MM (24 h) si se dijo, o calculada si se dijo la duración; vacío si no." },
      lugar: { type: "string", description: "Dirección, sede u oficina donde fue la reunión, si se dijo; vacío si no." },
      ciudad: { type: "string", description: "Ciudad si se dijo; vacío si no." },
      asistentesCliente: { type: "array", items: persona, description: "Personas del cliente que asistieron, tal como se nombraron." },
      asistentesGV: { type: "array", items: persona, description: "Personas de GeoVictoria que asistieron (aparte de quien relata, si se nombran)." },
      temas: { type: "array", items: { type: "string" }, description: "Temas tratados, uno por elemento, en frases claras de una o dos oraciones. Orden en que se trataron." },
      decisiones: { type: "array", items: { type: "string" }, description: "Lo que quedó definido o acordado (sin ser una tarea). Vacío si no hubo." },
      compromisos: {
        type: "array",
        description: "Tareas con responsable. Solo las que se mencionaron.",
        items: { type: "object" as const, properties: {
          compromiso: { type: "string", description: "Qué se hará, empezando con un verbo." },
          responsable: { type: "string", description: "Persona o área responsable tal como se nombró. Si no se dijo, 'Por definir'." },
          fecha: { type: "string", description: "Fecha límite AAAA-MM-DD si se dijo o se puede resolver; vacío si no." },
        }, required: ["compromiso", "responsable"] },
      },
      proximosPasos: { type: "string", description: "Siguiente paso general acordado, si se dijo; vacío si no." },
      proximaReunion: { type: "string", description: "Fecha de la próxima reunión AAAA-MM-DD si se dijo; vacío si no." },
      faltantes: { type: "array", items: { type: "string" }, description: "Datos importantes que no se dijeron y la persona debería completar (por ejemplo: fecha límite de un compromiso, lugar)." },
    },
    required: ["tipo", "temas", "compromisos"],
  },
};

const SYSTEM = `Eres el asistente de un Customer Success de GeoVictoria Colombia (control de asistencia, turnos y jornadas laborales). La persona acaba de tener una reunión presencial con un cliente y te cuenta, escrito o dictado, qué pasó. Tu trabajo es armar el acta: ordenar lo contado en los campos, sin inventar nada.

REGLAS
- Usa solo lo que la persona contó. Si un dato no se dijo, deja el campo vacío o la lista vacía. No completes con suposiciones.
- Separa bien: temas (lo que se habló), decisiones (lo que quedó definido) y compromisos (tareas con responsable y fecha).
- Cada compromiso empieza con un verbo ("Enviar", "Configurar", "Validar") y tiene un responsable. Si la persona dice "yo" o "me comprometí", el responsable es quien relata (usa el nombre que se te indica).
- Resuelve fechas relativas ("el viernes", "la otra semana", "en 15 días") con la fecha de referencia. Si no se puede, déjala vacía.
- Conserva nombres, cifras, sedes, módulos y fechas tal como se dijeron. Corrige palabras mal transcritas por el dictado.
- Si se nombra a alguien de los contactos o del equipo que te indico, escribe su nombre igual que en esa lista.

CÓMO ESCRIBIR
- Español de Colombia, ortografía y tildes correctas, frases cortas y claras, tono profesional y cercano.
- Sin muletillas del dictado (eh, bueno, pues, o sea, digamos).
- Sin rayas largas (— o –) como conectores, sin palabras infladas (crucial, fundamental, clave, potenciar, optimizar) y sin frases de relleno ("Cabe destacar que", "Es importante mencionar").
- Antes de responder, relee cada campo y quita lo que no haya dicho la persona.`;

export async function redactarActaManual(p: { relato: string; quien: string; hoy: string; cliente?: string; contactos?: string[]; equipo?: string[] }, req?: Request) {
  const oculto = ocultarDatos(p.relato);
  const contexto = [
    `Fecha de referencia (hoy): ${p.hoy}`,
    `Quien relata: ${p.quien}`,
    p.cliente ? `Cliente: ${p.cliente}` : "",
    p.contactos?.length ? `Contactos del cliente en el CRM: ${p.contactos.slice(0, 60).join(", ")}` : "",
    p.equipo?.length ? `Personas de GeoVictoria: ${p.equipo.slice(0, 400).join(", ")}` : "",
  ].filter(Boolean).join("\n");
  const { data, model } = await aiJSON<Record<string, unknown>>({
    system: SYSTEM, tool: { name: TOOL.name, description: TOOL.description, schema: TOOL.schema }, maxTokens: 6000, timeoutMs: 50000,
    user: `${contexto}\n\nRelato de la reunión (puede venir de un dictado). Los marcadores como [CORREO_1] o [NUMERO_1] son datos reales ocultos: cópialos tal cual donde correspondan.\n\n"""\n${oculto.texto}\n"""`,
  }, req);
  // Devuelve los datos reales en todos los textos
  const r = (v: unknown): unknown => typeof v === "string" ? oculto.restaurar(v) : Array.isArray(v) ? v.map(r) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r(x)])) : v;
  return { campos: r(data ?? {}) as Record<string, unknown>, model };
}
