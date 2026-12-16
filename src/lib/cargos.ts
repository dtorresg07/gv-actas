/** Cargos del equipo GeoVictoria para las actas: se aprenden de lo que el equipo escribe y se reutilizan. */
import { store, storeReady } from "./store";

export type Cargo = { nombre: string; cargo: string; email?: string; por: string; at: string; fuente: "acta" | "teams" };
const KEY = "equipo:cargos";
export const claveNombre = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 2).join(" ");

/** Cargos oficiales del equipo (lista entregada por Customer Success). Prevalecen sobre lo aprendido de las actas. */
const OFICIALES: { nombres: string; apellidos: string; email: string; area: string; cargo: string }[] = [
  { nombres: "Juliana", apellidos: "López Aragón", email: "jlopez@geovictoria.com", area: "SMB", cargo: "KAM" },
  { nombres: "Tatiana", apellidos: "Ceron", email: "tceron@geovictoria.com", area: "Enterprise", cargo: "KAM" },
  { nombres: "Fernando", apellidos: "Alfonso Hernández", email: "falfonso@geovictoria.com", area: "Enterprise", cargo: "KAM" },
  { nombres: "Daniela", apellidos: "Torres Garzón", email: "dtorresg@geovictoria.com", area: "Enterprise", cargo: "CSS" },
  { nombres: "Juan Guillermo", apellidos: "Ruiz", email: "jruizm@geovictoria.com", area: "SMB", cargo: "Líder SMB" },
  { nombres: "Sofía", apellidos: "Guzmán", email: "sguzman@geovictoria.com", area: "Enterprise", cargo: "KAM" },
  { nombres: "Lizeth", apellidos: "Pachón", email: "lpachon@geovictoria.com", area: "SMB", cargo: "CSS" },
  { nombres: "Clara Isabel", apellidos: "Toro Carreño", email: "ctoro@geovictoria.com", area: "Enterprise", cargo: "CSS" },
  { nombres: "Juan David", apellidos: "Cañas", email: "jcanas@geovictoria.com", area: "Enterprise", cargo: "KAM" },
  { nombres: "Jonathan", apellidos: "Cendales Herrera", email: "jcendales@geovictoria.com", area: "SMB", cargo: "KAM" },
];
/** "KAM Enterprise", "CSS SMB", "Líder SMB" (sin repetir el área si ya está en el cargo). */
const cargoCompleto = (o: (typeof OFICIALES)[number]) => (o.cargo.toLowerCase().includes(o.area.toLowerCase()) ? o.cargo : `${o.cargo} ${o.area}`);

export function cargosOficiales(): Record<string, Cargo> {
  const out: Record<string, Cargo> = {};
  for (const o of OFICIALES) {
    const c: Cargo = { nombre: `${o.nombres} ${o.apellidos}`, cargo: cargoCompleto(o), email: o.email, por: "lista oficial", at: "2026-12-16T00:00:00Z", fuente: "acta" };
    const n = o.nombres.split(" "), a = o.apellidos.split(" ");
    for (const k of [`${n[0]} ${a[0]}`, `${n[0]} ${n[1] ?? a[0]}`, `${o.nombres} ${o.apellidos}`]) out[claveNombre(k)] = c;
    out[`email:${o.email}`] = c;
    out[`email:${o.email.replace("@geovictoria.com", "@geovictoria.pro")}`] = c;
  }
  return out;
}

export async function leerCargos(): Promise<Record<string, Cargo>> {
  const aprendidos = storeReady() ? await store.hgetallJSON<Cargo>(KEY).catch(() => ({})) : {};
  return { ...aprendidos, ...cargosOficiales() };
}
export async function guardarCargo(c: Omit<Cargo, "at">) {
  if (!storeReady()) return;
  const k = claveNombre(c.nombre);
  if (!k || !c.cargo.trim()) return;
  await store.hsetJSON(KEY, { [k]: { ...c, cargo: c.cargo.trim().slice(0, 80), nombre: c.nombre.trim().slice(0, 120), at: new Date().toISOString() } });
}
