/**
 * Cartera Customer Success: colecciones y validación de escrituras (sin dependencias, para poder probarla).
 */
export const CARTERA_COLS = ["accounts", "tickets", "ticketNotes", "meetings", "tasks", "contacts", "documents", "emails", "meta"] as const;
export type CarteraCol = (typeof CARTERA_COLS)[number];
export type CarteraOp = { op: "set"; col: CarteraCol; id: string; data: Record<string, unknown> } | { op: "del"; col: CarteraCol; id: string };

const ID_RE = /^[A-Za-z0-9_.:@+~-]{1,200}$/;
/** Tamaño máximo de un documento (un bloque de tickets ronda 60 KB; un PDF con texto, hasta ~120 KB). */
export const MAX_DOC_BYTES = 400_000;

export function isCol(c: unknown): c is CarteraCol {
  return typeof c === "string" && (CARTERA_COLS as readonly string[]).includes(c);
}

export function validarOps(raw: unknown): CarteraOp[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 500) throw new Error("Operaciones inválidas.");
  return raw.map((o) => {
    const op = o as Record<string, unknown>;
    if (!isCol(op.col) || typeof op.id !== "string" || !ID_RE.test(op.id)) throw new Error("Colección o id inválido.");
    if (op.op === "del") return { op: "del", col: op.col, id: op.id };
    if (op.op !== "set" || !op.data || typeof op.data !== "object" || Array.isArray(op.data)) throw new Error("Documento inválido.");
    if (JSON.stringify(op.data).length > MAX_DOC_BYTES) throw new Error(`El documento ${op.col}/${op.id} es demasiado grande.`);
    return { op: "set", col: op.col, id: op.id, data: op.data as Record<string, unknown> };
  });
}
