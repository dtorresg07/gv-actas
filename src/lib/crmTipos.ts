/**
 * Tipos de acta y cómo se registran en Zoho CRM (módulo CSS Tareas).
 * Valores de los campos validados en Zoho:
 *  - "Tipo de tarea" (Tipo_de_gesti_n): Gestión de acompañamiento, Capacitación, Presentación CSS (Kick Off), …
 *  - "Tipo de contacto" (Tipo_de_tareas): Reunión Online, Reunión presencial, …
 */
export const TIPOS_ACTA = ["Acta de seguimiento", "Acta de reunión", "Acta de capacitación"] as const;

export function tipoTareaCrm(tipoActa: string | undefined): string {
  const t = String(tipoActa ?? "").toLowerCase();
  if (/capacit/.test(t)) return "Capacitación";
  if (/kick/.test(t)) return "Presentación CSS (Kick Off)";
  return "Gestión de acompañamiento";
}
export const tipoContactoCrm = (presencial: boolean) => (presencial ? "Reunión presencial" : "Reunión Online");
export const urlTareaCss = (id: string) => `https://crm.zoho.com/crm/org685875245/tab/CustomModule83/${id}`;
