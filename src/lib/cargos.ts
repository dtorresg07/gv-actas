/** Cargos del equipo GeoVictoria para las actas: se aprenden de lo que el equipo escribe y se reutilizan. */
import { store, storeReady } from "./store";

export type Cargo = { nombre: string; cargo: string; email?: string; por: string; at: string; fuente: "acta" | "teams" };
const KEY = "equipo:cargos";
export const claveNombre = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 2).join(" ");

export async function leerCargos(): Promise<Record<string, Cargo>> {
  if (!storeReady()) return {};
  return store.hgetallJSON<Cargo>(KEY);
}
export async function guardarCargo(c: Omit<Cargo, "at">) {
  if (!storeReady()) return;
  const k = claveNombre(c.nombre);
  if (!k || !c.cargo.trim()) return;
  await store.hsetJSON(KEY, { [k]: { ...c, cargo: c.cargo.trim().slice(0, 80), nombre: c.nombre.trim().slice(0, 120), at: new Date().toISOString() } });
}
