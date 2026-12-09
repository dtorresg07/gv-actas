/**
 * Actualizador de datos: lee las filas del Excel y reconoce las columnas por su título,
 * aunque vengan con otro orden, tildes o mayúsculas.
 */

export type FilaContacto = {
  fila: number;          // número de fila en el Excel (para ubicar errores)
  razon: string;         // razón social / empresa
  nit: string;           // opcional
  nombre: string;
  correo: string;
  telefono: string;
  cargo: string;         // opcional
};

export type Campo = "razon" | "nit" | "nombre" | "apellido" | "correo" | "telefono" | "cargo";

const ALIAS: Record<Campo, string[]> = {
  razon: ["razon social", "razón social", "empresa", "cuenta", "cliente", "nombre empresa", "nombre de la empresa", "razon", "compania", "compañia"],
  nit: ["nit", "rut", "identificacion", "identificador", "documento empresa", "nit empresa"],
  nombre: ["nombre", "nombre contacto", "nombre del contacto", "contacto", "nombre completo", "nombres"],
  apellido: ["apellido", "apellidos"],
  correo: ["correo", "correo electronico", "email", "e-mail", "mail", "correo contacto"],
  telefono: ["telefono", "teléfono", "celular", "movil", "móvil", "tel", "whatsapp", "numero de contacto", "telefono contacto"],
  cargo: ["cargo", "puesto", "rol", "titulo"],
};

export const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Encuentra la fila de títulos (entre las 10 primeras) y a qué campo corresponde cada columna. */
export function detectarColumnas(rows: unknown[][]): { header: number; mapa: Partial<Record<Campo, number>> } | null {
  let best: { header: number; mapa: Partial<Record<Campo, number>>; score: number } | null = null;
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const mapa: Partial<Record<Campo, number>> = {};
    (rows[r] ?? []).forEach((cell, i) => {
      const h = norm(cell);
      if (!h) return;
      for (const campo of Object.keys(ALIAS) as Campo[]) {
        if (mapa[campo] !== undefined) continue;
        if (ALIAS[campo].some((a) => h === norm(a))) { mapa[campo] = i; return; }
      }
      // Coincidencia parcial ("Correo electrónico del contacto", "Razón social del cliente")
      for (const campo of Object.keys(ALIAS) as Campo[]) {
        if (mapa[campo] !== undefined) continue;
        if (ALIAS[campo].some((a) => norm(a).length > 3 && h.includes(norm(a)))) { mapa[campo] = i; return; }
      }
    });
    const score = Object.keys(mapa).length;
    if (mapa.razon !== undefined && (mapa.correo !== undefined || mapa.telefono !== undefined || mapa.nombre !== undefined) && (!best || score > best.score)) best = { header: r, mapa, score };
  }
  return best ? { header: best.header, mapa: best.mapa } : null;
}

const txt = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "")).replace(/\s+/g, " ").trim();
export const esCorreo = (s: string) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(s);

/** Convierte las filas del Excel en contactos (omite filas vacías). */
export function leerFilas(rows: unknown[][], mapa: Partial<Record<Campo, number>>, header: number): FilaContacto[] {
  const get = (r: unknown[], c?: number) => (c === undefined ? "" : txt(r[c]));
  const out: FilaContacto[] = [];
  rows.slice(header + 1).forEach((r, i) => {
    const nombre = [get(r, mapa.nombre), get(r, mapa.apellido)].filter(Boolean).join(" ");
    const f: FilaContacto = {
      fila: header + 2 + i,
      razon: get(r, mapa.razon), nit: get(r, mapa.nit).replace(/[^\dkK-]/g, ""),
      nombre, correo: get(r, mapa.correo).toLowerCase().replace(/^mailto:/, ""),
      telefono: get(r, mapa.telefono).replace(/\.0$/, ""), cargo: get(r, mapa.cargo),
    };
    if (!f.razon && !f.nombre && !f.correo && !f.telefono) return;
    out.push(f);
  });
  return out;
}

/** Problemas que impiden crear el contacto (se muestran antes de enviar). */
export function problemas(f: FilaContacto): string[] {
  const p: string[] = [];
  if (!f.razon && !f.nit) p.push("Falta la razón social");
  if (!f.nombre) p.push("Falta el nombre del contacto");
  if (!f.correo && !f.telefono) p.push("Falta correo o teléfono");
  if (f.correo && !esCorreo(f.correo)) p.push("El correo no es válido");
  if (f.telefono && f.telefono.replace(/\D/g, "").length < 7) p.push("El teléfono es muy corto");
  return p;
}

/** Zoho pide apellido: se separa el nombre completo en nombre y apellidos. */
export function partirNombre(nombre: string): { First_Name?: string; Last_Name: string } {
  const p = nombre.trim().split(/\s+/).filter(Boolean);
  if (p.length <= 1) return { Last_Name: p[0] ?? "Sin nombre" };
  if (p.length === 2) return { First_Name: p[0], Last_Name: p[1] };
  if (p.length === 3) return { First_Name: p[0], Last_Name: p.slice(1).join(" ") };
  return { First_Name: p.slice(0, 2).join(" "), Last_Name: p.slice(2).join(" ") };
}
