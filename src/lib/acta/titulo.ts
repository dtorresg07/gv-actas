/** Nombre por defecto del acta: "Acta de Reunión GeoVictoria - <empresa asociada>". */
export const TITULO_BASE = "Acta de Reunión GeoVictoria - ";
export const tituloActa = (empresa: string) => `${TITULO_BASE}${empresa.trim() || "Por definir"}`;
/** true = el título sigue siendo el de por defecto (se actualiza al asociar la empresa de Zoho). */
export const esTituloPorDefecto = (t: string) => t.startsWith(TITULO_BASE);
