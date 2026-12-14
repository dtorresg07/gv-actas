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
const TODAS = "actas:todas";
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
  await Promise.all([...acceso.map((e) => store.sadd(`user:${e}:actas`, acta.meetingId)), store.sadd(TODAS, acta.meetingId)]);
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

export type ActaResumen = {
  id: string; titulo: string; cliente: string; fecha: string; tipo: string;
  generadaPor: string; generadaAt: string; empresa: { id: string; name: string } | null;
  acuerdos: number; puedeAbrir: boolean;
  compromisos: { id: string; texto: string; responsable: string; fecha: string }[];
};

/** Todas las actas generadas (sin contenido), para enlazarlas desde Cartera CS. */
export async function resumenActas(email: string): Promise<ActaResumen[]> {
  if (!storeReady()) return [];
  let ids = await store.smembers(TODAS).catch(() => [] as string[]);
  // La primera vez se arma el índice con las actas que ya existían.
  if (!(await store.getJSON("actas:todas:listo").catch(() => null))) {
    const viejas = (await store.keys("acta:")).map((x) => x.slice("acta:".length)).filter((x) => /^[A-Za-z0-9_-]{6,64}$/.test(x));
    if (viejas.length) await store.sadd(TODAS, ...viejas);
    await store.setJSON("actas:todas:listo", { at: new Date().toISOString(), n: viejas.length });
    ids = [...new Set([...ids, ...viejas])];
  }
  const gs = await store.mgetJSON<ActaGuardada>(ids.map(key));
  const out: ActaResumen[] = [];
  gs.forEach((g, i) => {
    if (!g?.acta) return;
    out.push({
      id: ids[i], titulo: g.acta.titulo || g.meeting?.title || "Acta", cliente: g.acta.cliente || g.meeting?.client || "",
      fecha: g.meeting?.date || g.generadaAt, tipo: g.acta.tipo || "", generadaPor: g.generadaPor, generadaAt: g.generadaAt,
      empresa: g.gestion?.empresa ?? null, acuerdos: g.acta.acuerdos?.length ?? 0, puedeAbrir: canOpen(g, email),
      // Los compromisos solo van a quien puede abrir el acta (para llevarlos a Pendientes en Cartera CS).
      compromisos: canOpen(g, email) ? (g.acta.acuerdos ?? []).map((x) => ({ id: x.id, texto: x.compromiso, responsable: x.responsable, fecha: x.fecha })).filter((x) => x.texto) : [],
    });
  });
  return out.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
}

/** Una reunión registrada a mano (presencial): su "reunión" vive en el acta guardada, no en Samu. */
export const esManual = (g: ActaGuardada | null) => !!g && g.meeting?.platformShort === "Presencial";

/** Reunión de un acta: la de Samu o, si el acta es manual, la guardada con ella. */
export async function reunionDe(user: { email: string; name: string }, meetingId: string): Promise<Omit<MeetingSummary, "samuSummary" | "samuTasks">> {
  const g = await getActa(meetingId).catch(() => null);
  if (g && esManual(g)) {
    if (!canOpen(g, user.email)) throw Object.assign(new Error("No tienes acceso a esta acta."), { name: "SinAcceso" });
    return g.meeting;
  }
  const { getMeeting } = await import("./integrations/samu");
  return getMeeting(user.email, meetingId, user.name);
}
