/**
 * Personas que pueden entrar como colaboradores (equipo Customer Success y KAM).
 * Se puede reemplazar con la variable COLABORADORES_PERMITIDOS (correos separados por coma).
 * Sin dependencias para poder usarse también en el middleware.
 */
const BASE = [
  "jlopez@geovictoria.com", "tceron@geovictoria.com", "falfonso@geovictoria.com", "dtorresg@geovictoria.com",
  "jruizm@geovictoria.com", "sguzman@geovictoria.com", "lpachon@geovictoria.com", "ctoro@geovictoria.com",
  "jcanas@geovictoria.com", "jcendales@geovictoria.com", "nperezf@geovictoria.com",
];
const lista = () => (process.env.COLABORADORES_PERMITIDOS ? process.env.COLABORADORES_PERMITIDOS.split(",") : BASE).map((e) => e.trim().toLowerCase()).filter(Boolean);
/** Compara solo la parte antes de la @ entre los dominios de GeoVictoria (.com, .pro, geo-victoria.com). */
const local = (e: string) => { const [u, d] = e.toLowerCase().trim().split("@"); return /^(geovictoria\.(com|pro)|geo-victoria\.com)$/.test(d ?? "") ? u : e.toLowerCase().trim(); };

export function colaboradorPermitido(email: string | null | undefined): boolean {
  if (!email) return false;
  const l = local(email);
  return lista().some((e) => local(e) === l);
}

/** Quienes pueden usar el Actualizador de datos (cargar Excel y escribir contactos en Zoho CRM). */
const ACTUALIZADOR = ["dtorresg@geovictoria.com", "ctoro@geovictoria.com", "lpachon@geovictoria.com"];
export function puedeActualizar(email: string | null | undefined): boolean {
  if (!email) return false;
  const l = local(email);
  return (process.env.ACTUALIZADOR_PERMITIDOS ? process.env.ACTUALIZADOR_PERMITIDOS.split(",") : ACTUALIZADOR).some((e) => local(e.trim()) === l);
}

/** El correo como está en la lista (p. ej. el .com aunque Zoho entregue el .pro), para que la persona vea sus mismos datos. */
export function correoCanonico(email: string): string {
  const l = local(email);
  return lista().find((e) => local(e) === l) ?? email.toLowerCase().trim();
}
