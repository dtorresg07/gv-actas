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
  esperado: string;
  evidencia: boolean;
  contactoNombre: string;
  contactoDato: string;
};

export const ticketVacio = (): Ticket => ({
  empresa: "", zohoId: "", nit: "", tipo: "Error o falla", modulo: "", urgencia: "Media", resumen: "", relato: "",
  afectados: "", desde: "", pasos: "", esperado: "", evidencia: false, contactoNombre: "", contactoDato: "",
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
  return `Ticket | ${parts.join(" | ")} – ${resumenDe(t)}`.slice(0, 200);
}

export function ticketBody(t: Ticket, quien: { name: string; email: string }, archivos: string[] = []): string {
  const urg = URGENCIAS.find((u) => u.id === t.urgencia);
  const pasos = numerar(t.pasos);
  const L: string[] = [];
  L.push("Hola, equipo de Soporte:", "");
  L.push(`Necesitamos abrir un ticket para ${clean(t.empresa) || "el cliente indicado abajo"}. Esto es lo que pasa, en pocas palabras:`, "");
  L.push(`RESUMEN`, resumenDe(t), "");
  L.push("DATOS DEL CASO");
  L.push(`• Empresa: ${clean(t.empresa) || "Por indicar"}${clean(t.nit) ? ` (NIT/RUT ${clean(t.nit)})` : ""}`);
  if (/^\d{1,25}$/.test(t.zohoId)) L.push(`• Ficha en Zoho CRM: ${zohoAccountUrl(t.zohoId)}`);
  L.push(`• Tipo de solicitud: ${t.tipo}`);
  if (t.modulo) L.push(`• Módulo o producto: ${t.modulo}`);
  L.push(`• Urgencia: ${t.urgencia}${urg ? ` — ${urg.hint}` : ""}`);
  if (clean(t.afectados)) L.push(`• ¿A quién afecta?: ${clean(t.afectados)}`);
  if (clean(t.desde)) L.push(`• ¿Desde cuándo?: ${clean(t.desde)}`);
  L.push("");
  if (clean(t.relato)) L.push("¿QUÉ ESTÁ PASANDO?", clean(t.relato), "");
  if (pasos.length) L.push("¿CÓMO SE PUEDE VER? (pasos)", ...pasos.map((p, i) => `${i + 1}. ${p}`), "");
  if (clean(t.esperado)) L.push("¿QUÉ NECESITAMOS O QUÉ DEBERÍA PASAR?", clean(t.esperado), "");
  if (archivos.length) L.push("EVIDENCIA ADJUNTA", ...archivos.map((a) => `• ${a}`), "");
  else L.push("EVIDENCIA", t.evidencia ? "Adjunto capturas o videos en este correo." : "Sin evidencia adjunta por ahora. Si la necesitan, la conseguimos.", "");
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
