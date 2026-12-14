/**
 * Tickets a Soporte: arma un correo claro y en lenguaje sencillo para soporte.co@geovictoria.com
 * a partir de lo que el colaborador cuenta (escrito o dictado).
 */
export const SOPORTE = "soporte.co@geovictoria.com";

export const TIPOS_TICKET = [
  { id: "Error o falla", hint: "Algo dejó de funcionar o funciona mal." },
  { id: "Consulta", hint: "Una duda sobre cómo usar o configurar algo." },
  { id: "Cambio o configuración", hint: "Hay que ajustar, activar o cambiar algo." },
  { id: "Usuarios y accesos", hint: "Crear, bloquear o recuperar el acceso de alguien." },
] as const;

export const MODULOS = [
  "Asistencia y marcaciones", "Turnos y planificación", "Relojes y dispositivos de marcación", "App GeoVictoria (celular)",
  "Reportes", "Permisos, licencias y vacaciones", "Usuarios y accesos", "Integraciones, API o nómina", "Control de acceso", "Otro",
] as const;

export const URGENCIAS = [
  { id: "Baja", hint: "Es una consulta o mejora. La operación sigue normal." },
  { id: "Media", hint: "Afecta a algunas personas, pero se puede seguir trabajando." },
  { id: "Alta", hint: "Afecta a muchas personas, a la nómina o a un cierre próximo." },
  { id: "Urgente", hint: "La operación está detenida (por ejemplo, nadie puede marcar)." },
] as const;

export type Ticket = {
  empresa: string;
  /** Id de la empresa en Zoho CRM (módulo Cuentas), si se eligió de la lista. */
  zohoId: string;
  nit: string;
  tipo: string;
  modulo: string;
  urgencia: string;
  resumen: string;
  relato: string;
  afectados: string;
  desde: string;
  pasos: string;
  /** Solicitud concreta a Soporte. */
  esperado: string;
  /** Tickets, configuraciones o acuerdos previos relacionados. */
  antecedentes: string;
  /** Cómo debería funcionar la plataforma. */
  comportamientoEsperado: string;
  /** Qué ya se revisó y qué se encontró. */
  validaciones: string;
  /** Posibles causas a revisar (hipótesis por confirmar, propuestas por la IA). */
  hipotesis?: string;
  /** Cómo afecta al cliente: procesos, usuarios, reportes, liquidaciones. */
  impacto: string;
  /** Tiempo de respuesta que se necesita (opcional). */
  tiempoRespuesta: string;
  /** Lo que se pide incluir en la respuesta de Soporte (origen, trazabilidad, plan…). */
  pedir: string[];
  /** Riesgo de la cuenta: "Sin riesgo", "Cliente inconforme" o "Riesgo de cancelación". */
  riesgo: string;
  evidencia: boolean;
  contactoNombre: string;
  contactoDato: string;
};

export const RIESGOS = [
  { id: "Sin riesgo", hint: "El cliente está tranquilo." },
  { id: "Cliente inconforme", hint: "Hay molestia o reclamo: cuidemos la relación." },
  { id: "Riesgo de cancelación", hint: "El cliente mencionó irse o no renovar." },
] as const;

/** Lo que se le puede pedir a Soporte en su respuesta, según el caso. */
export const PEDIR = [
  { id: "origen", label: "Identificar el origen de la novedad" },
  { id: "trazabilidad", label: "Trazabilidad de los cambios" },
  { id: "usuario", label: "Usuario que hizo la modificación (si hay registro)" },
  { id: "fecha", label: "Fecha en que se produjo el cambio" },
  { id: "historico", label: "Validar la información histórica" },
  { id: "plan", label: "Plan de corrección" },
  { id: "tiempo", label: "Tiempo estimado de solución" },
] as const;

/** Qué pedir por defecto: en un error, el origen, el plan y el tiempo; si algo cambió, también la trazabilidad. */
export function pedirSugerido(t: Pick<Ticket, "tipo" | "relato">): string[] {
  if (t.tipo !== "Error o falla" && t.tipo !== "Cambio o configuración") return [];
  const base = ["origen", "plan", "tiempo"];
  if (/\b(cambi\w*|modific\w*|desapareci\w*|borr\w*|elimin\w*|se perdi\w*|ya no (?:aparece|está|sale))\b/i.test(t.relato)) base.push("trazabilidad", "usuario", "fecha", "historico");
  return base;
}

export const ticketVacio = (): Ticket => ({
  empresa: "", zohoId: "", nit: "", tipo: "Error o falla", modulo: "", urgencia: "Media", resumen: "", relato: "",
  afectados: "", desde: "", pasos: "", esperado: "", antecedentes: "", comportamientoEsperado: "", validaciones: "", impacto: "",
  tiempoRespuesta: "", pedir: [], riesgo: "Sin riesgo", evidencia: false, contactoNombre: "", contactoDato: "",
});

/** Ficha de la empresa en Zoho CRM de GeoVictoria. */
export const zohoAccountUrl = (id: string) => `https://crm.zoho.com/crm/org685875245/tab/Accounts/${id}`;

const clean = (s: string) => s.replace(/\s+\n/g, "\n").replace(/[ \t]+/g, " ").trim();
const firstSentence = (s: string, max = 70) => {
  const t = clean(s).split(/(?<=[.!?])\s|\n/)[0] ?? "";
  return t.length > max ? `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : t.replace(/[.]$/, "");
};
/** Convierte líneas sueltas ("primero...", "- ...", "1) ...") en una lista numerada. */
export function numerar(s: string): string[] {
  return clean(s).split(/\n+/).map((l) => l.replace(/^\s*(\d+[.)-]|[-•*])\s*/, "").trim()).filter(Boolean);
}

/** Resumen del caso para el asunto: el que escribió la persona o la primera frase del relato. */
export const resumenDe = (t: Ticket) => clean(t.resumen) || firstSentence(t.relato) || "Solicitud de soporte";

export function ticketSubject(t: Ticket): string {
  const parts = [t.urgencia === "Urgente" ? "URGENTE" : "", t.tipo, clean(t.empresa) || "Empresa por indicar", t.modulo].filter(Boolean);
  return `Ticket | ${parts.join(" | ")}: ${resumenDe(t)}`.slice(0, 200);
}

/**
 * Correo para Soporte con la estructura de casos de GeoVictoria: contexto, antecedentes, comportamiento
 * esperado y actual, validaciones, impacto, solicitud y prioridad. Técnico, claro y sin asumir culpables.
 */
export function ticketBody(t: Ticket, quien: { name: string; email: string }, archivos: string[] = []): string {
  const urg = URGENCIAS.find((u) => u.id === t.urgencia);
  const pasos = numerar(t.pasos);
  const empresa = clean(t.empresa) || "el cliente indicado";
  const esError = t.tipo === "Error o falla";
  const L: string[] = [];
  let n = 0;
  const sec = (titulo: string, ...lineas: string[]) => { const ls = lineas.filter((x) => x.trim()); if (ls.length) L.push(`${++n}. ${titulo}`, ...ls, ""); };

  L.push("Hola, equipo de Soporte:", "");
  L.push(`Les escribo para abrir un caso de ${empresa}. Este es el detalle:`, "");
  const resumenLargo = clean(t.resumen) || (clean(t.relato).split(/(?<=[.!?])\s+|\n/)[0] ?? "").replace(/[.]$/, "") || "Solicitud de soporte";
  L.push("RESUMEN", `${resumenLargo}.`, "");
  L.push("DATOS DEL CASO");
  L.push(`• Empresa: ${clean(t.empresa) || "Por indicar"}${clean(t.nit) ? ` (NIT/RUT ${clean(t.nit)})` : ""}`);
  if (/^\d{1,25}$/.test(t.zohoId)) L.push(`• Ficha en Zoho CRM: ${zohoAccountUrl(t.zohoId)}`);
  L.push(`• Tipo de solicitud: ${t.tipo}`);
  if (t.modulo) L.push(`• Módulo o producto: ${t.modulo}`);
  if (clean(t.afectados)) L.push(`• ¿A quién afecta?: ${clean(t.afectados)}`);
  if (clean(t.desde)) L.push(`• ¿Desde cuándo?: ${clean(t.desde)}`);
  L.push("");

  sec("CONTEXTO", `${clean(t.empresa) ? `Cliente ${clean(t.empresa)}` : "Cliente por indicar"}${t.modulo ? `, módulo ${t.modulo}` : ""}${clean(t.desde) ? `. La novedad se presenta ${clean(t.desde).charAt(0).toLowerCase()}${clean(t.desde).slice(1)}` : ""}.`);
  sec("ANTECEDENTES", clean(t.antecedentes));
  sec("COMPORTAMIENTO ESPERADO", clean(t.comportamientoEsperado));
  sec(esError ? "COMPORTAMIENTO ACTUAL" : "DETALLE DE LA SOLICITUD", clean(t.relato), ...(pasos.length ? ["Pasos para verlo:", ...pasos.map((p, i) => `${i + 1}) ${p}`)] : []));
  sec("VALIDACIONES REALIZADAS", clean(t.validaciones));
  sec("POSIBLES CAUSAS A REVISAR (hipótesis por confirmar)", ...numerar(t.hipotesis ?? "").map((h) => `• ${h.replace(/[.]?$/, ".")}`));
  const riesgo = t.riesgo && t.riesgo !== "Sin riesgo" ? `Relación con el cliente: ${t.riesgo === "Riesgo de cancelación" ? "hay riesgo de cancelación, por lo que agradecemos darle prioridad" : "el cliente está inconforme y estamos acompañándolo de cerca"}.` : "";
  sec("IMPACTO", clean(t.impacto), clean(t.afectados) && !clean(t.impacto).includes(clean(t.afectados)) ? `Afecta a: ${clean(t.afectados)}.` : "", riesgo);
  const pedir = PEDIR.filter((p) => t.pedir?.includes(p.id)).map((p) => `• ${p.label}.`);
  sec("SOLICITUD",
    clean(t.esperado),
    esError ? "Solicitamos una investigación técnica que permita identificar el origen de la novedad." : "",
    ...(pedir.length ? ["En su respuesta, por favor incluyan:", ...pedir] : []));
  sec("PRIORIDAD", `${t.urgencia}${urg ? `. ${urg.hint}` : ""}`, clean(t.tiempoRespuesta) ? `Tiempo de respuesta requerido: ${clean(t.tiempoRespuesta)}.` : "");

  if (archivos.length) L.push("EVIDENCIA ADJUNTA", ...archivos.map((a) => `• ${a}`), "");
  else L.push("EVIDENCIA", t.evidencia ? "Adjunto capturas o videos en este correo." : "Sin evidencia adjunta por ahora. Si la necesitan, la conseguimos.", "");
  if (clean(t.contactoNombre) || clean(t.contactoDato)) {
    L.push("CONTACTO DEL CLIENTE", [clean(t.contactoNombre), clean(t.contactoDato)].filter(Boolean).join(" · "), "");
  }
  L.push(`Quien reporta: ${quien.name} (${quien.email}), GeoVictoria.`, "");
  L.push("Quedo pendiente de sus comentarios. Gracias,", quien.name);
  return L.join("\n");
}

/**
 * Siguiente paso con el cliente: el objetivo no es solo radicar el ticket, sino cuidar la relación.
 * Devuelve recomendaciones para el KAM y un mensaje listo para el cliente, sin prometer lo que depende de otras áreas.
 */
export function siguientePaso(t: Ticket): { titulo: string; acciones: string[]; mensaje: string } | null {
  const riesgo = t.riesgo || "Sin riesgo";
  const esError = t.tipo === "Error o falla";
  if (riesgo === "Sin riesgo" && !esError && t.urgencia !== "Alta" && t.urgencia !== "Urgente") return null;
  const saludo = clean(t.contactoNombre) ? `Hola, ${clean(t.contactoNombre).split(/[ ,]/)[0]}:` : "Hola:";
  const tema = t.modulo ? `con ${t.modulo.toLowerCase()}` : "que nos reportaron";
  const acciones: string[] = [];
  if (riesgo === "Riesgo de cancelación") {
    acciones.push("Llama al cliente hoy: escucha el problema de fondo antes de hablar de soluciones.", "Avísale a tu líder del riesgo de cancelación y del ticket radicado.", "Agenda un seguimiento con fecha y registra el compromiso en CSS Tareas.");
  } else if (riesgo === "Cliente inconforme") {
    acciones.push("Confírmale al cliente que el caso quedó escalado y que tú lo acompañas.", "Define cuándo le darás la próxima noticia y cúmplelo, aunque aún no haya solución.");
  } else {
    acciones.push("Confírmale al cliente que el caso quedó radicado con Soporte.", "Haz seguimiento al ticket y avísale apenas haya novedad.");
  }
  if (t.urgencia === "Urgente" || t.urgencia === "Alta") acciones.push("Si el impacto es en nómina o en un cierre, revisa con el cliente una alternativa temporal mientras Soporte responde.");
  const mensaje = [
    saludo, "",
    `Gracias por contarnos lo que está pasando ${tema}. Ya escalamos el caso a nuestro equipo de Soporte con toda la información para que lo revisen${t.urgencia === "Urgente" || t.urgencia === "Alta" ? " con prioridad" : ""}.`,
    riesgo === "Sin riesgo" ? "Te mantengo al tanto de cada avance." : "Entiendo lo importante que es esto para tu operación. Voy a estar pendiente del caso y te mantengo al tanto de cada avance.",
    "Si notas algo nuevo mientras tanto, cuéntame y lo sumamos al caso.", "",
    "Un saludo,",
  ].join("\n");
  return { titulo: riesgo === "Riesgo de cancelación" ? "Cuida esta cuenta: hay riesgo de cancelación" : riesgo === "Cliente inconforme" ? "El cliente está inconforme: acompáñalo" : "Siguiente paso con el cliente", acciones, mensaje };
}

/** Lo que le falta al ticket para que Soporte lo entienda sin volver a preguntar. */
export function faltantes(t: Ticket): { campo: keyof Ticket; texto: string; importante: boolean }[] {
  const f: { campo: keyof Ticket; texto: string; importante: boolean }[] = [];
  if (String(t.nit ?? "").replace(/\D/g, "").length < 6) f.push({ campo: "nit", texto: "Escribe el NIT de la empresa para traer su cuenta de Zoho CRM.", importante: true });
  if (!clean(t.empresa)) f.push({ campo: "empresa", texto: "¿De qué empresa es el caso?", importante: true });
  if (clean(t.relato).length < 25) f.push({ campo: "relato", texto: "Cuenta qué pasa con un poco más de detalle.", importante: true });
  if (!t.modulo) f.push({ campo: "modulo", texto: "Elige el módulo o producto.", importante: true });
  if (!clean(t.afectados)) f.push({ campo: "afectados", texto: "¿A quién afecta? (una persona, una sede, toda la empresa)", importante: false });
  if (!clean(t.desde)) f.push({ campo: "desde", texto: "¿Desde cuándo pasa?", importante: false });
  if (t.tipo === "Error o falla" && numerar(t.pasos).length === 0) f.push({ campo: "pasos", texto: "Agrega los pasos para ver el error.", importante: false });
  if (!clean(t.esperado)) f.push({ campo: "esperado", texto: "¿Qué necesitas que haga Soporte?", importante: false });
  if (t.tipo === "Error o falla" && !clean(t.comportamientoEsperado)) f.push({ campo: "comportamientoEsperado", texto: "¿Cómo debería funcionar?", importante: false });
  if (t.tipo === "Error o falla" && !clean(t.validaciones)) f.push({ campo: "validaciones", texto: "¿Qué ya revisaste? (ayuda al diagnóstico)", importante: false });
  if (!clean(t.impacto)) f.push({ campo: "impacto", texto: "¿Cómo afecta al cliente? (nómina, reportes, usuarios)", importante: false });
  return f;
}

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;
export const isEmail = (s: string) => EMAIL.test(s.trim());
/** Separa una lista pegada ("a@x.com; b@y.com, c@z.com") en correos válidos. */
export const parseEmails = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim().replace(/^<|>$/g, "").toLowerCase()).filter(isEmail);

// ---------- Borrador .eml con adjuntos (se abre en Outlook de escritorio listo para enviar) ----------
export type Adjunto = { name: string; type: string; base64: string };

const b64utf8 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = ""; bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
};
const wrap76 = (s: string) => s.replace(/.{1,76}/g, "$&\r\n").trimEnd();
const encWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64utf8(s)}?=`);
const safeName = (n: string) => n.replace(/["\\\r\n]/g, "_").slice(0, 120) || "adjunto";

/** Correo sin enviar (X-Unsent) con el texto del ticket y la evidencia adjunta. */
export function buildEml(m: { to: string[]; cc: string[]; subject: string; text: string; attachments: Adjunto[] }, boundary = `gv_${Math.random().toString(36).slice(2)}`): string {
  const head = [
    "MIME-Version: 1.0",
    "X-Unsent: 1",
    `To: ${m.to.join(", ")}`,
    ...(m.cc.length ? [`Cc: ${m.cc.join(", ")}`] : []),
    `Subject: ${encWord(m.subject)}`,
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
  ];
  const parts = [
    [`--${boundary}`, 'Content-Type: text/plain; charset="utf-8"', "Content-Transfer-Encoding: base64", "", wrap76(b64utf8(m.text.replace(/\r?\n/g, "\r\n")))].join("\r\n"),
    ...m.attachments.map((a) => {
      const n = safeName(a.name);
      return [`--${boundary}`, `Content-Type: ${a.type || "application/octet-stream"}; name="${encWord(n)}"`, "Content-Transfer-Encoding: base64",
        `Content-Disposition: attachment; filename="${encWord(n)}"`, "", wrap76(a.base64)].join("\r\n");
    }),
  ];
  return `${head.join("\r\n")}\r\n\r\n${parts.join("\r\n")}\r\n--${boundary}--\r\n`;
}

// ---------- Organizar y mejorar la redacción del relato (sin IA) ----------
const MULETILLAS = /(^|[.,;!?]\s*)(?:(?:eh+|em+|mm+|ehm+|bueno|pues|entonces|o sea|digamos|este|ajá|aja|listo|vale)\s*,\s*)+/gi;
const MULETILLAS_SUELTAS = /\b(?:eh+|ehm+|em+|mm+|hmm+)\b[,.]?\s*/gi;
const ARRANQUES = /^(?:(?:hola|buenas|bueno|pues|entonces|o sea|mira|miren|oye|eh)[\s,]+)*(?:(?:resulta que|lo que pasa es que|lo que sucede es que|el tema es que|te cuento que|les cuento que|pasa que)\s+)?/i;
const NOMBRES: [RegExp, string][] = [[/\bgeo ?victoria\b/gi, "GeoVictoria"], [/\bsamu\b/gi, "Samu"], [/\bzoho\b/gi, "Zoho"], [/\bnomina\b/gi, "nómina"], [/\bmarcacion(es)?\b/gi, "marcación$1"], [/\bsin conexion\b/gi, "sin conexión"]];

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Limpia muletillas del dictado, repeticiones, espacios y puntuación. */
export function limpiarTexto(s: string): string {
  let t = s.replace(/\s+/g, " ").trim();
  t = t.replace(MULETILLAS_SUELTAS, "").replace(MULETILLAS, "$1").trim();
  t = t.replace(/\b(\p{L}+)(\s+\1\b)+/giu, "$1"); // "que que" → "que"
  for (const [re, rep] of NOMBRES) t = t.replace(re, rep);
  // Espacio tras coma o punto y coma; el punto se respeta (correos, sitios web, decimales).
  t = t.replace(/\s+([,.;:!?])/g, "$1").replace(/([,;!?])(?=\p{L})/gu, "$1 ").replace(/\s{2,}/g, " ").trim();
  return t;
}

// Conectores donde suele empezar una idea nueva al dictar sin puntos.
const CORTES = /\s*,\s+(?=(?:ellos|ellas|ella|él|nos|les|ya|son|es|también|necesit\p{L}*|quisi\p{L}*|se llama|su correo)\s)|\s*,?\s+(?=(?:y entonces|entonces|además|y también|y luego|luego|y ahora|y cuando|por favor|se llama|y su|y (?:dice|dicen|comenta|comentan|menciona|mencionan|amenaza)|y (?:necesit|requer|quisi|quer|son|es|era|nos|les|me|ya|tampoco|no)\p{L}*)\s)/iu;

/** Parte el texto en frases cortas (el dictado suele venir sin puntos). */
export function frases(s: string): string[] {
  const base = limpiarTexto(s).split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
  const out: string[] = [];
  for (const f of base) {
    if (f.split(" ").length <= 10) { out.push(f); continue; }
    const parts = f.split(CORTES).map((p) => p.trim()).filter((p) => p && !/^(?:y|e|pero|entonces|luego)$/i.test(p));
    // Une trozos muy cortos con el anterior para no dejar frases sueltas.
    const merged: string[] = [];
    for (const p of parts) {
      if (merged.length && p.split(" ").length < 5) merged[merged.length - 1] += ` ${p}`;
      else merged.push(p);
    }
    out.push(...merged);
  }
  return out.map((f, i) => {
    let x = f.replace(/^(?:y entonces|entonces|y luego|y ahora|y también|y)\s+/i, "").replace(/[,;:]\s*$/, "").trim();
    if (i === 0) x = x.replace(ARRANQUES, "");
    x = x.replace(/([^,])\s+pero\s+/gi, "$1, pero ").replace(/^pero\s+/i, "Aunque ").replace(/^por favor,? que\s+/i, "Por favor, ");
    x = capital(x);
    return /[.!?…]$/.test(x) ? x : `${x}.`;
  }).filter((x) => x.length > 2);
}

const RE_DESDE = /\b(?:(?:desde|a partir de)\s+(?:ayer|hoy|anoche|esta mañana|esta semana|la semana pasada|el mes pasado|el (?:lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)|el \d{1,2}(?: de \p{L}+)?|hace (?:\d+|un|una|dos|tres|unos|unas) \p{L}+)(?:\s+(?:en|por) la (?:mañana|tarde|noche))?|hace (?:\d+|un|una|dos|tres|unos|unas) (?:días?|semanas?|horas?|meses?))/iu;
const RE_CUANTOS = /\b(?:(?:como|unas?|unos|aproximadamente|más de|mas de|cerca de)\s+)?(\d+)\s+(personas|colaboradores|trabajadores|usuarios|empleados|operarios|sedes|sucursales)\b/iu;
const RE_TODOS = /\b(tod[oa]s? (?:los|las|la) (?:colaboradores|trabajadores|usuarios|empleados|personas|empresa|sedes|sucursales))\b/iu;
const RE_LUGAR = /\b((?:la|una) (?:sede|sucursal|planta|tienda|bodega|oficina)(?: (?:de )?[\p{L}\d]+)?)\b/iu;
const RE_PIDE = /\b(necesit\w*|requer\w*|requier\w*|quisi[eé]ramos|queremos|quiero|solicit\w*|nos ayudan?|ayúd\w*|por favor|que (?:se )?(?:pueda|puedan|revise[n]?|corrija[n]?|active[n]?|habilite[n]?|cree[n]?))\b/i;
const RE_URGENTE = /\b(nadie puede|no (?:pueden|puede) (?:marcar|entrar|ingresar|trabajar)|operaci[oó]n detenida|todo (?:está|esta) (?:caído|caido|detenido)|urgente)\b/i;
const RE_ALTA = /\b(n[oó]mina|cierre|liquidaci[oó]n|pago|toda la empresa|todas las sedes|\d{2,}\s+(?:personas|colaboradores|trabajadores|empleados))\b/i;

export type Mejora = {
  relato: string; esperado?: string; desde?: string; afectados?: string; urgencia?: string;
  antecedentes?: string; comportamientoEsperado?: string; validaciones?: string; impacto?: string; riesgo?: string; tipo?: string;
  cambios: string[];
};

const RE_VALIDA = /\b(revis[eé]|revisamos|valid[eé]|validamos|verifiqu[eé]|verificamos|ya prob[eé]|ya probamos|probamos|confirm[eé]|confirmamos|intentamos|reinici\w+|borramos la cach[eé]|actualizamos)\b/i;
const RE_DEBERIA = /\b(deber[ií]a|tendr[ií]a que|se espera que|antes funcionaba|normalmente|lo normal es|lo correcto es)\b/i;
const RE_ANTECEDE = /\b(ticket|caso anterior|ya se hab[ií]a reportado|ya lo hab[ií]amos reportado|la vez pasada|el mes pasado se|se acord[oó]|se configur[oó]|en la implementaci[oó]n)\b/i;
const RE_IMPACTO = /\b(n[oó]mina|liquidaci[oó]n|pago|reporte|reportes|cierre|facturaci[oó]n|horas extras|no pueden trabajar|auditor[ií]a)\b/i;
const RE_CANCELA = /\b(cancelar|cancelaci[oó]n|retirar(?:se|nos)?|irse|irnos|no (?:van|vamos) a renovar|cambiar de proveedor|otro proveedor|terminar el contrato)\b/i;
const RE_INCONFORME = /\b(molest[oa]s?|inconforme|insatisfech[oa]s?|reclamo|queja|bravo|enojad[oa]|cansad[oa]s? de|otra vez|de nuevo|siempre pasa|no es la primera vez)\b/i;

/**
 * Ordena lo que la persona contó: limpia el dictado, arma frases cortas y claras, separa lo que se
 * pide a Soporte y detecta desde cuándo pasa, a quién afecta y qué tan urgente parece.
 */
export function mejorarRelato(texto: string, actual: Partial<Ticket> = {}): Mejora {
  const fs = frases(texto);
  const problema: string[] = [];
  const pide: string[] = [];
  for (const f of fs) (RE_PIDE.test(f) && !/\bno\b.*\b(pueden|puede|funciona|carga|deja)\b/i.test(f) ? pide : problema).push(f);
  // Si todo el relato es una solicitud (por ejemplo, crear un usuario), se deja completo como relato.
  const hayProblema = problema.some((f) => /\b(no|nadie|error|falla|fall[oó]|problema|sale|aparece|dej[oó] de|deja de|lento|ca[ií]d[oa])\b/i.test(f));
  if (!problema.length || !hayProblema) { problema.splice(0, problema.length, ...fs); pide.length = 0; }
  const relatoTxt = problema.join(" ");
  const cambios: string[] = ["Ordenamos las ideas en frases cortas y claras."];
  const m: Mejora = { relato: relatoTxt, cambios };
  if (pide.length && !String(actual.esperado ?? "").trim()) { m.esperado = pide.join(" "); cambios.push("Pasamos lo que necesitas a «¿Qué necesitas que haga Soporte?»."); }
  else if (pide.length) m.relato = fs.join(" ");
  const desde = texto.match(RE_DESDE)?.[0];
  if (desde && !String(actual.desde ?? "").trim()) { m.desde = capital(desde.trim()); cambios.push(`Detectamos desde cuándo pasa: «${m.desde}».`); }
  const cuantos = texto.match(RE_CUANTOS);
  const afecta = [texto.match(RE_LUGAR)?.[1], texto.match(RE_TODOS)?.[1], cuantos ? `${/como|unas?|unos|aproximadamente|cerca/i.test(cuantos[0]) ? "unas " : ""}${cuantos[1]} ${cuantos[2]}` : ""]
    .filter(Boolean).map((x) => String(x).replace(/^la /i, "")).join(", ");
  if (afecta && !String(actual.afectados ?? "").trim()) { m.afectados = capital(afecta); cambios.push(`Detectamos a quién afecta: «${m.afectados}».`); }
  // Ideas que van en su propio punto del caso (validaciones, comportamiento esperado, antecedentes, impacto).
  const mover = (re: RegExp, campo: "validaciones" | "comportamientoEsperado" | "antecedentes" | "impacto", nombre: string) => {
    if (String(actual[campo] ?? "").trim()) return;
    // La primera frase es el problema principal: el impacto se busca en lo que sigue.
    const hits = frases(m.relato).filter((f, i) => re.test(f) && (campo !== "impacto" || i > 0));
    if (!hits.length || hits.length === frases(m.relato).length) return;
    m[campo] = hits.join(" ");
    m.relato = frases(m.relato).filter((f) => !hits.includes(f)).join(" ");
    cambios.push(`Separamos ${nombre}.`);
  };
  mover(RE_VALIDA, "validaciones", "lo que ya revisaste en «Validaciones realizadas»");
  mover(RE_DEBERIA, "comportamientoEsperado", "cómo debería funcionar en «Comportamiento esperado»");
  mover(RE_ANTECEDE, "antecedentes", "los antecedentes del caso");
  mover(RE_IMPACTO, "impacto", "el impacto para el cliente");
  // Para Soporte, la molestia del cliente va como impacto en la relación, no dentro de la descripción técnica.
  const QUEJA = /^el cliente (?:está|esta|se encuentra|anda) (?:muy |bastante )?(?:molesto|inconforme|bravo|enojado|preocupado)\s+(?:porque|ya que|pues)\s+/i;
  if (QUEJA.test(m.relato)) {
    const repetido = /\b(otra vez|de nuevo|nuevamente)\b/i.test(m.relato.replace(QUEJA, ""));
    m.relato = capital(m.relato.replace(QUEJA, "").replace(/^(?:otra vez|de nuevo|nuevamente)\s+/i, ""));
    if (repetido && !String(actual.antecedentes ?? "").trim() && !m.antecedentes) { m.antecedentes = "El cliente indica que no es la primera vez que ocurre."; cambios.push("Anotamos en antecedentes que no es la primera vez."); }
    if ((actual.riesgo ?? "Sin riesgo") === "Sin riesgo" && !RE_CANCELA.test(texto)) m.riesgo = "Cliente inconforme";
  }
  // Objetivo detrás del ticket: si hay queja o riesgo de cancelación, hay que cuidar la relación.
  if ((actual.riesgo ?? "Sin riesgo") === "Sin riesgo") {
    if (RE_CANCELA.test(texto)) {
      m.riesgo = "Riesgo de cancelación"; cambios.push("Detectamos riesgo de cancelación: te sugerimos cómo cuidar la cuenta.");
      // A Soporte le llega como impacto en la relación, no como parte del error.
      const fr = frases(m.relato);
      if (fr.length > 1) m.relato = fr.filter((f) => !RE_CANCELA.test(f)).join(" ");
    }
    else if (m.riesgo || RE_INCONFORME.test(texto)) { m.riesgo = "Cliente inconforme"; cambios.push("El cliente parece inconforme: te sugerimos cómo acompañarlo."); }
  }
  if (/\b(no (?:funciona|carga|deja|aparece|llega|sale)|error|falla|se cay[oó])\b/i.test(texto) && actual.tipo && actual.tipo !== "Error o falla") { m.tipo = "Error o falla"; cambios.push("Por lo que cuentas, parece un error o falla."); }
  const urg = RE_URGENTE.test(texto) ? "Urgente" : RE_ALTA.test(texto) || m.riesgo === "Riesgo de cancelación" ? "Alta" : undefined;
  if (urg && urg !== actual.urgencia) { m.urgencia = urg; cambios.push(`Sugerimos urgencia ${urg}. Cámbiala si no corresponde.`); }
  return m;
}
