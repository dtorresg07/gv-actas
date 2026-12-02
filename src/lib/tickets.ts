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
  nit: string;
  tipo: string;
  modulo: string;
  urgencia: string;
  resumen: string;
  relato: string;
  afectados: string;
  desde: string;
  pasos: string;
  esperado: string;
  evidencia: boolean;
  contactoNombre: string;
  contactoDato: string;
};

export const ticketVacio = (): Ticket => ({
  empresa: "", nit: "", tipo: "Error o falla", modulo: "", urgencia: "Media", resumen: "", relato: "",
  afectados: "", desde: "", pasos: "", esperado: "", evidencia: false, contactoNombre: "", contactoDato: "",
});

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
  return `Ticket | ${parts.join(" | ")} – ${resumenDe(t)}`.slice(0, 200);
}

export function ticketBody(t: Ticket, quien: { name: string; email: string }): string {
  const urg = URGENCIAS.find((u) => u.id === t.urgencia);
  const pasos = numerar(t.pasos);
  const L: string[] = [];
  L.push("Hola, equipo de Soporte:", "");
  L.push(`Necesitamos abrir un ticket para ${clean(t.empresa) || "el cliente indicado abajo"}. Esto es lo que pasa, en pocas palabras:`, "");
  L.push(`RESUMEN`, resumenDe(t), "");
  L.push("DATOS DEL CASO");
  L.push(`• Empresa: ${clean(t.empresa) || "Por indicar"}${clean(t.nit) ? ` (NIT/RUT ${clean(t.nit)})` : ""}`);
  L.push(`• Tipo de solicitud: ${t.tipo}`);
  if (t.modulo) L.push(`• Módulo o producto: ${t.modulo}`);
  L.push(`• Urgencia: ${t.urgencia}${urg ? ` — ${urg.hint}` : ""}`);
  if (clean(t.afectados)) L.push(`• ¿A quién afecta?: ${clean(t.afectados)}`);
  if (clean(t.desde)) L.push(`• ¿Desde cuándo?: ${clean(t.desde)}`);
  L.push("");
  if (clean(t.relato)) L.push("¿QUÉ ESTÁ PASANDO?", clean(t.relato), "");
  if (pasos.length) L.push("¿CÓMO SE PUEDE VER? (pasos)", ...pasos.map((p, i) => `${i + 1}. ${p}`), "");
  if (clean(t.esperado)) L.push("¿QUÉ NECESITAMOS O QUÉ DEBERÍA PASAR?", clean(t.esperado), "");
  L.push("EVIDENCIA", t.evidencia ? "Adjunto capturas o videos en este correo." : "Sin evidencia adjunta por ahora. Si la necesitan, la conseguimos.", "");
  if (clean(t.contactoNombre) || clean(t.contactoDato)) {
    L.push("CONTACTO DEL CLIENTE", [clean(t.contactoNombre), clean(t.contactoDato)].filter(Boolean).join(" · "), "");
  }
  L.push(`Quien reporta: ${quien.name} (${quien.email}), GeoVictoria.`, "");
  L.push("Gracias,", quien.name);
  return L.join("\n");
}

/** Lo que le falta al ticket para que Soporte lo entienda sin volver a preguntar. */
export function faltantes(t: Ticket): { campo: keyof Ticket; texto: string; importante: boolean }[] {
  const f: { campo: keyof Ticket; texto: string; importante: boolean }[] = [];
  if (!clean(t.empresa)) f.push({ campo: "empresa", texto: "¿De qué empresa es el caso?", importante: true });
  if (clean(t.relato).length < 25) f.push({ campo: "relato", texto: "Cuenta qué pasa con un poco más de detalle.", importante: true });
  if (!t.modulo) f.push({ campo: "modulo", texto: "Elige el módulo o producto.", importante: true });
  if (!clean(t.afectados)) f.push({ campo: "afectados", texto: "¿A quién afecta? (una persona, una sede, toda la empresa)", importante: false });
  if (!clean(t.desde)) f.push({ campo: "desde", texto: "¿Desde cuándo pasa?", importante: false });
  if (t.tipo === "Error o falla" && numerar(t.pasos).length === 0) f.push({ campo: "pasos", texto: "Agrega los pasos para ver el error.", importante: false });
  if (!clean(t.esperado)) f.push({ campo: "esperado", texto: "¿Qué necesitas que haga Soporte?", importante: false });
  return f;
}

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;
export const isEmail = (s: string) => EMAIL.test(s.trim());
/** Separa una lista pegada ("a@x.com; b@y.com, c@z.com") en correos válidos. */
export const parseEmails = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim().replace(/^<|>$/g, "").toLowerCase()).filter(isEmail);
