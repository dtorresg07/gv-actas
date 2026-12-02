/**
 * Actas ya generadas: se guarda la última versión de cada reunión para poder volver a verla
 * sin generarla otra vez (y sin volver a disparar el registro en CSS Tareas).
 */
import { isAllowedEmail } from "./config";
import { store, storeReady } from "./store";
import type { Acta, MeetingSummary } from "./types";

export type GestionInfo = { id: string; empresa: { id: string; name: string }; por: string; at: string };
export type ActaGuardada = {
  acta: Acta;
  meeting: Omit<MeetingSummary, "samuSummary" | "samuTasks">;
  generadaPor: string; generadaEmail: string; generadaAt: string;
  actualizadaPor: string; actualizadaAt: string;
  gestion?: GestionInfo;
  /** Correos de GeoVictoria con acceso (asistentes y quien la generó). */
  acceso: string[];
};

const key = (id: string) => `acta:${id}`;
const norm = (e: string) => e.trim().toLowerCase();

export async function getActa(meetingId: string): Promise<ActaGuardada | null> {
  if (!storeReady()) return null;
  return store.getJSON<ActaGuardada>(key(meetingId)).catch(() => null);
}

export const canOpen = (g: ActaGuardada, email: string) => g.acceso.includes(norm(email));

/** Guarda la versión actual del acta (conserva quién la generó y el registro en CSS Tareas). */
export async function saveActa(acta: Acta, meeting: ActaGuardada["meeting"], user: { name: string; email: string }, opts: { nueva?: boolean } = {}): Promise<ActaGuardada | null> {
  if (!storeReady()) return null;
  const prev = await getActa(acta.meetingId);
  const now = new Date().toISOString();
  const acceso = [...new Set([...(prev?.acceso ?? []), ...meeting.emails.map(norm).filter(isAllowedEmail), norm(user.email)])];
  const g: ActaGuardada = {
    acta, meeting, acceso,
    generadaPor: opts.nueva || !prev ? user.name : prev.generadaPor,
    generadaEmail: opts.nueva || !prev ? norm(user.email) : prev.generadaEmail,
    generadaAt: opts.nueva || !prev ? now : prev.generadaAt,
    actualizadaPor: user.name, actualizadaAt: now,
    gestion: prev?.gestion,
  };
  await store.setJSON(key(acta.meetingId), g);
  await Promise.all(acceso.map((e) => store.sadd(`user:${e}:actas`, acta.meetingId)));
  return g;
}

export async function markGestion(meetingId: string, info: GestionInfo) {
  const g = await getActa(meetingId);
  if (!g || g.gestion) return;
  await store.setJSON(key(meetingId), { ...g, gestion: info });
}

/** Ids de reuniones con acta ya generada que esta persona puede ver. */
export async function actasDe(email: string): Promise<Set<string>> {
  if (!storeReady()) return new Set();
  return new Set(await store.smembers(`user:${norm(email)}:actas`).catch(() => []));
}
