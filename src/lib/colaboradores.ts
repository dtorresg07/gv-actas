/**
 * Personas que pueden entrar como colaboradores (equipo Customer Success y KAM).
 * Se puede reemplazar con la variable COLABORADORES_PERMITIDOS (correos separados por coma).
 * Sin dependencias para poder usarse también en el middleware.
 */
const BASE = [
  "jlopez@geovictoria.com", "tceron@geovictoria.com", "falfonso@geovictoria.com", "dtorresg@geovictoria.com",
  "jruizm@geovictoria.com", "sguzman@geovictoria.com", "lpachon@geovictoria.com", "ctoro@geovictoria.com",
  "jcanas@geovictoria.com", "jcendales@geovictoria.com",
];
const lista = () => (process.env.COLABORADORES_PERMITIDOS ? process.env.COLABORADORES_PERMITIDOS.split(",") : BASE).map((e) => e.trim().toLowerCase()).filter(Boolean);
/** Compara solo la parte antes de la @ entre los dominios de GeoVictoria (.com, .pro, geo-victoria.com). */
const local = (e: string) => { const [u, d] = e.toLowerCase().trim().split("@"); return /^(geovictoria\.(com|pro)|geo-victoria\.com)$/.test(d ?? "") ? u : e.toLowerCase().trim(); };

export function colaboradorPermitido(email: string | null | undefined): boolean {
  if (!email) return false;
  const l = local(email);
  return lista().some((e) => local(e) === l);
}
