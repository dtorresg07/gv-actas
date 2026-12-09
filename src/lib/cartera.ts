/**
 * Cartera Customer Success: almacenamiento compartido de cuentas, tickets, actas, pendientes,
 * contactos y documentos. Cada colección es un hash en la base de datos ("cartera:<colección>")
 * con un documento JSON por campo. La página vive en /cartera (public/cartera/index.html).
 */
import { store } from "./store";
import { CARTERA_COLS, type CarteraCol, type CarteraOp } from "./carteraOps";
export { CARTERA_COLS, isCol, validarOps, MAX_DOC_BYTES } from "./carteraOps";
export type { CarteraCol, CarteraOp } from "./carteraOps";

const key = (col: CarteraCol) => `cartera:${col}`;

export async function leerCartera(): Promise<Record<CarteraCol, Record<string, unknown>>> {
  const out = {} as Record<CarteraCol, Record<string, unknown>>;
  for (const c of CARTERA_COLS) out[c] = await store.hgetallJSON(key(c));
  return out;
}

export async function aplicarOps(ops: CarteraOp[]) {
  const sets = new Map<CarteraCol, Record<string, unknown>>();
  const dels = new Map<CarteraCol, string[]>();
  for (const o of ops) {
    if (o.op === "set") { const m = sets.get(o.col) ?? {}; m[o.id] = o.data; sets.set(o.col, m); dels.set(o.col, (dels.get(o.col) ?? []).filter((x) => x !== o.id)); }
    else { dels.set(o.col, [...(dels.get(o.col) ?? []), o.id]); const m = sets.get(o.col); if (m) delete m[o.id]; }
  }
  for (const [c, m] of sets) {
    const entries = Object.entries(m);
    // En tandas, para no pasar el tamaño máximo de una petición a la base de datos.
    let batch: Record<string, unknown> = {}; let size = 0;
    for (const [id, d] of entries) {
      const n = JSON.stringify(d).length;
      if (size + n > 700_000 && Object.keys(batch).length) { await store.hsetJSON(key(c), batch); batch = {}; size = 0; }
      batch[id] = d; size += n;
    }
    if (Object.keys(batch).length) await store.hsetJSON(key(c), batch);
  }
  for (const [c, ids] of dels) if (ids.length) await store.hdel(key(c), ...ids);
}
