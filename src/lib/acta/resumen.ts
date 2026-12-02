import type { Acta } from "../types";

/** Resumen corto del acta para el campo Comentarios de la gestión en CSS Tareas. */
export function resumenActa(a: Acta): string {
  const temas = a.temas.slice(0, 6).map((t) => `- ${t.texto}`).join("\n");
  const acuerdos = (a.decisiones ?? []).slice(0, 4).map((t) => `- ${t.texto}`).join("\n");
  const compromisos = a.acuerdos.filter((t) => t.compromiso.trim()).slice(0, 6).map((t) => `- ${t.compromiso} (${t.responsable}, ${t.fecha})`).join("\n");
  return [
    `${a.tipo} · ${a.fecha}`,
    a.objetivo && `Objetivo: ${a.objetivo}`,
    temas && `Temas tratados:\n${temas}`,
    acuerdos && `Acuerdos:\n${acuerdos}`,
    compromisos && `Compromisos y próximos pasos (ver Tareas abiertas):\n${compromisos}`,
    a.link && `Grabación: ${a.link}`,
  ].filter(Boolean).join("\n\n");
}
