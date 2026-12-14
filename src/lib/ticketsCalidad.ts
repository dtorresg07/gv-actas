/** Controles de calidad de la redacción con IA: detectar cuando solo se transcribió el relato. */
const palabras = (s: string) => new Set(s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9ñ]{4,}/g) ?? []);
/** Qué tanto del texto nuevo son las mismas palabras del original (0 a 1). */
export function parecido(original: string, nuevo: string): number {
  const a = palabras(original), b = palabras(nuevo);
  if (!b.size) return 1;
  let comun = 0; b.forEach((w) => { if (a.has(w)) comun++; });
  return comun / b.size;
}
/** El resultado parece una transcripción: relato casi igual al original o sin ningún análisis. */
export function pareceTranscripcion(original: string, campos: Record<string, unknown>): boolean {
  const rel = String(campos.relato ?? "");
  const sinAnalisis = !String(campos.hipotesis ?? "").trim() && !(Array.isArray(campos.preguntas) && campos.preguntas.length) && !String(campos.esperado ?? "").trim();
  return original.length > 140 && (parecido(original, rel) > 0.9 && rel.length > original.length * 0.7 || sinAnalisis);
}

