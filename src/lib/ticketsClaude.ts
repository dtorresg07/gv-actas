/**
 * "Mejorar con Claude": el colaborador abre claude.ai con su propia cuenta (también la gratuita),
 * Claude reescribe el ticket con un formato fijo y la respuesta se pega de vuelta aquí.
 * Antes de salir de la app se ocultan correos y números largos; al volver se restauran.
 */

export type CamposClaude = Partial<Record<
  "relato" | "esperado" | "desde" | "afectados" | "urgencia" | "pasos" | "comportamientoEsperado" | "validaciones" | "antecedentes" | "impacto" | "riesgo" | "tipo" | "resumen" | "hipotesis",
  string
>>;

/** Etiquetas del formato de respuesta, en el orden en que Claude debe escribirlas. */
export const ETIQUETAS: [keyof CamposClaude, string][] = [
  ["resumen", "TÍTULO"],
  ["relato", "RELATO"],
  ["esperado", "LO QUE NECESITO DE SOPORTE"],
  ["desde", "DESDE CUÁNDO"],
  ["afectados", "A QUIÉN AFECTA"],
  ["urgencia", "URGENCIA"],
  ["tipo", "TIPO"],
  ["pasos", "PASOS PARA VERLO"],
  ["comportamientoEsperado", "CÓMO DEBERÍA FUNCIONAR"],
  ["validaciones", "LO QUE YA SE REVISÓ"],
  ["hipotesis", "POSIBLES CAUSAS A REVISAR"],
  ["antecedentes", "ANTECEDENTES"],
  ["impacto", "IMPACTO"],
  ["riesgo", "RELACIÓN CON EL CLIENTE"],
];

const URG = ["Baja", "Media", "Alta", "Urgente"];
const TIPOS = ["Error o falla", "Consulta", "Cambio o configuración", "Usuarios y accesos"];

export function ocultar(texto: string): { texto: string; mapa: Record<string, string> } {
  const mapa: Record<string, string> = {};
  let nc = 0, nt = 0;
  let out = texto.replace(/[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}/gi, (m) => { const k = `[CORREO_${++nc}]`; mapa[k] = m; return k; });
  out = out.replace(/(?:\+?\d[\d\s().-]{6,}\d)/g, (m) => { if (m.replace(/\D/g, "").length < 7) return m; const k = `[NUMERO_${++nt}]`; mapa[k] = m.trim(); return k; });
  return { texto: out, mapa };
}
export const restaurar = (s: string, mapa: Record<string, string>) => s.replace(/\[(?:CORREO|NUMERO)_\d+\]/g, (k) => mapa[k] ?? k);

/** Prompt para claude.ai (máx. ~14.000 caracteres en el enlace). */
export function promptClaude(relato: string, empresa?: string): { prompt: string; mapa: Record<string, string> } {
  const { texto, mapa } = ocultar(relato.trim().slice(0, 6000));
  const formato = ETIQUETAS.map(([, l]) => `${l}: …`).join("\n");
  const prompt = `Eres parte del equipo Customer Success de GeoVictoria (software de asistencia y turnos). Ayúdame a convertir este relato en un ticket claro para el equipo de Soporte.

Cómo escribirlo:
- Español sencillo y cercano, frases cortas, sin muletillas ni relleno. Corrige ortografía y lo que el dictado haya escrito mal.
- No transcribas: analiza el caso y reescribe el relato con tus palabras y el vocabulario de la plataforma (marcaciones, turnos, Libro de asistencia, reportes, relojes, app). Cada dato va en una sola línea, sin repetirse.
- TÍTULO: síntoma + dónde ocurre, máximo 70 caracteres.
- POSIBLES CAUSAS A REVISAR: 1 a 3 hipótesis que Soporte debería revisar («Revisar si…»), sin afirmar que son la causa.
- Piensa en el objetivo del negocio: si hay molestia del cliente, dilo como riesgo de la relación; si es un error, arma un diagnóstico (pasos, comportamiento esperado y lo que ya se revisó).
- No inventes datos. Si algo no está en el relato, deja esa línea vacía.
- Deja tal cual los marcadores como [CORREO_1] o [NUMERO_1].
- No uses guiones largos ni frases de cierre.

Responde SOLO con estas líneas, en este orden y con estas etiquetas exactas (una etiqueta por línea; los PASOS pueden ir numerados en varias líneas):
${formato}

URGENCIA debe ser una de: ${URG.join(", ")}.
TIPO debe ser uno de: ${TIPOS.join(", ")}.
${empresa ? `\nEmpresa: ${empresa}\n` : ""}
Relato:
"""
${texto}
"""`;
  return { prompt, mapa };
}

export function enlaceClaude(prompt: string) {
  return `https://claude.ai/new?q=${encodeURIComponent(prompt.slice(0, 13500))}`;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** Lee la respuesta pegada de Claude (tolera **negritas**, viñetas y mayúsculas/minúsculas). */
export function leerRespuesta(texto: string, mapa: Record<string, string> = {}): CamposClaude {
  const etiquetas = ETIQUETAS.map(([k, l]) => [k, norm(l)] as const);
  const out: CamposClaude = {};
  let actual: keyof CamposClaude | null = null;
  const buf: Record<string, string[]> = {};
  for (const raw of String(texto ?? "").replace(/\r/g, "").split("\n")) {
    const limpio = raw.replace(/^\s*(?:[-*•#>]+\s*)?/, "").replace(/\*\*/g, "").replace(/__/g, "");
    const m = /^([^:]{3,40}):\s*(.*)$/.exec(limpio);
    const hit = m ? etiquetas.find(([, l]) => norm(m[1]) === l) : undefined;
    if (hit && m) { actual = hit[0]; buf[actual] = [m[2]]; continue; }
    if (actual) buf[actual].push(raw.replace(/\*\*/g, ""));
  }
  for (const [k, lines] of Object.entries(buf)) {
    const v = restaurar(lines.join("\n").replace(/^\s*(…|\.\.\.|-|n\/a|no aplica|ninguno|ninguna)\s*$/gim, "").trim(), mapa);
    if (v) (out as Record<string, string>)[k] = v;
  }
  if (out.urgencia) out.urgencia = URG.find((u) => norm(out.urgencia!).startsWith(norm(u))) ?? undefined;
  if (out.tipo) out.tipo = TIPOS.find((t) => norm(out.tipo!).startsWith(norm(t).slice(0, 8))) ?? undefined;
  for (const k of Object.keys(out) as (keyof CamposClaude)[]) if (!out[k]) delete out[k];
  return out;
}
