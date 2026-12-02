/**
 * Seguimiento de compromisos: estado con historial (trazabilidad) y avisos dentro de la app.
 * - Cada compromiso con responsable de GeoVictoria queda asignado a esa persona: lo ve al entrar.
 * - Cuando alguien cambia un estado, se avisa a los demás asistentes de GeoVictoria de la reunión.
 */
import { isAllowedEmail } from "./config";
import { store } from "./store";
import type { Acta, Estado, MeetingSummary } from "./types";

export type Cambio = { estado: Estado; por: string; porEmail: string; at: string; nota?: string };
export type Compromiso = { id: string; compromiso: string; responsable: string; responsableEmail?: string; fecha: string; estado: Estado; historial: Cambio[] };
export type Seguimiento = {
  meetingId: string; titulo: string; cliente: string; fecha: string; tipo: string; link?: string;
  gvEmails: string[]; creadoPor: string; actualizado: string; compromisos: Compromiso[];
};
export type Aviso = {
  id: string; tipo: "estado" | "asignado"; at: string; meetingId: string; titulo: string; cliente: string;
  compromisoId: string; compromiso: string; de?: Estado; a?: Estado; por: string; porEmail: string; nota?: string;
};
export type Pendiente = Compromiso & { meetingId: string; titulo: string; cliente: string };

const ABIERTOS: Estado[] = ["Pendiente", "En proceso", "Reagendado"];
const norm = (e: string) => e.trim().toLowerCase();
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Correo de GeoVictoria del responsable: el que trae el acta, o por nombre entre los asistentes de la reunión. */
export function responsableEmail(responsable: string, given: string | undefined, meeting: MeetingSummary, user: { name: string; email: string }): string | undefined {
  if (given && isAllowedEmail(given)) return norm(given);
  const n = fold(responsable);
  if (!n || n === "por definir") return undefined;
  const words = n.split(/\s+/);
  const match = (name: string) => { const f = fold(name); return f === n || f.startsWith(n + " ") || words.every((w) => f.split(/\s+/).includes(w)); };
  const p = meeting.people.find((x) => x.gv && x.email && match(x.name));
  if (p?.email && isAllowedEmail(p.email)) return norm(p.email);
  if (match(user.name)) return norm(user.email);
  return undefined;
}

export const segKey = (meetingId: string) => `seg:${meetingId}`;
export async function getSeguimiento(meetingId: string) { return store.getJSON<Seguimiento>(segKey(meetingId)); }

export function canSee(s: Seguimiento, email: string) {
  const e = norm(email);
  return s.gvEmails.includes(e) || s.compromisos.some((c) => c.responsableEmail === e);
}

async function notify(emails: string[], aviso: Omit<Aviso, "id">) {
  const id = `${aviso.meetingId}:${aviso.compromisoId}:${Date.now()}`;
  await Promise.all([...new Set(emails)].map((e) => store.push(`user:${e}:avisos`, { ...aviso, id })));
}

/** Guarda (o actualiza) los compromisos del acta conservando el estado y el historial de los ya existentes. */
export async function saveSeguimiento(acta: Acta, meeting: MeetingSummary, user: { name: string; email: string }): Promise<Seguimiento> {
  const prev = await getSeguimiento(acta.meetingId);
  const now = new Date().toISOString();
  const me = norm(user.email);
  const gvEmails = [...new Set([...(prev?.gvEmails ?? []), ...meeting.emails.map(norm).filter(isAllowedEmail), me])];

  const compromisos: Compromiso[] = acta.acuerdos.filter((a) => a.compromiso.trim()).map((a) => {
    const old = prev?.compromisos.find((c) => c.id === a.id);
    const email = responsableEmail(a.responsable, a.responsableEmail, meeting, user);
    const estado = old?.estado ?? a.estado ?? "Pendiente";
    return {
      id: a.id, compromiso: a.compromiso.trim(), responsable: a.responsable, responsableEmail: email, fecha: a.fecha, estado,
      historial: old?.historial ?? [{ estado, por: user.name, porEmail: me, at: now, nota: "Compromiso registrado" }],
    };
  });
  const seg: Seguimiento = {
    meetingId: acta.meetingId, titulo: acta.titulo, cliente: acta.cliente, fecha: acta.fecha, tipo: acta.tipo, link: acta.link || undefined,
    gvEmails, creadoPor: prev?.creadoPor ?? me, actualizado: now, compromisos,
  };
  await store.setJSON(segKey(acta.meetingId), seg);

  // Asignaciones: quien queda a cargo lo ve al entrar; si cambió de responsable, se quita al anterior.
  for (const c of compromisos) {
    const old = prev?.compromisos.find((x) => x.id === c.id);
    const ref = `${acta.meetingId}:${c.id}`;
    if (old?.responsableEmail && old.responsableEmail !== c.responsableEmail) await store.srem(`user:${old.responsableEmail}:asignados`, ref);
    if (c.responsableEmail) {
      await store.sadd(`user:${c.responsableEmail}:asignados`, ref);
      if (c.responsableEmail !== me && old?.responsableEmail !== c.responsableEmail && ABIERTOS.includes(c.estado)) {
        await notify([c.responsableEmail], { tipo: "asignado", at: now, meetingId: seg.meetingId, titulo: seg.titulo, cliente: seg.cliente, compromisoId: c.id, compromiso: c.compromiso, a: c.estado, por: user.name, porEmail: me });
      }
    }
  }
  for (const old of prev?.compromisos ?? []) {
    if (!compromisos.some((c) => c.id === old.id) && old.responsableEmail) await store.srem(`user:${old.responsableEmail}:asignados`, `${acta.meetingId}:${old.id}`);
  }
  for (const e of gvEmails) await store.sadd(`user:${e}:reuniones`, acta.meetingId);
  return seg;
}

/** Cambia el estado de un compromiso, deja el registro en el historial y avisa a los demás de GeoVictoria. */
export async function changeEstado(meetingId: string, id: string, estado: Estado, user: { name: string; email: string }, nota?: string): Promise<Seguimiento> {
  const seg = await getSeguimiento(meetingId);
  if (!seg) throw Object.assign(new Error("Este acta aún no tiene seguimiento activo."), { status: 404 });
  if (!canSee(seg, user.email)) throw Object.assign(new Error("No participaste en esta reunión."), { status: 403 });
  const c = seg.compromisos.find((x) => x.id === id);
  if (!c) throw Object.assign(new Error("Compromiso no encontrado."), { status: 404 });
  if (c.estado === estado && !nota) return seg;
  const now = new Date().toISOString();
  const me = norm(user.email);
  const de = c.estado;
  c.estado = estado;
  c.historial.push({ estado, por: user.name, porEmail: me, at: now, ...(nota ? { nota } : {}) });
  seg.actualizado = now;
  await store.setJSON(segKey(meetingId), seg);
  const others = [...seg.gvEmails, ...(c.responsableEmail ? [c.responsableEmail] : [])].filter((e) => e !== me);
  await notify(others, { tipo: "estado", at: now, meetingId, titulo: seg.titulo, cliente: seg.cliente, compromisoId: id, compromiso: c.compromiso, de, a: estado, por: user.name, porEmail: me, ...(nota ? { nota } : {}) });
  return seg;
}

/** Compromisos a cargo de la persona que siguen abiertos, más los avisos recientes. */
export async function inbox(email: string): Promise<{ pendientes: Pendiente[]; avisos: Aviso[]; noLeidos: number }> {
  const me = norm(email);
  const refs = await store.smembers(`user:${me}:asignados`);
  const byMeeting = new Map<string, string[]>();
  for (const r of refs) { const [m, id] = r.split(":"); byMeeting.set(m, [...(byMeeting.get(m) ?? []), id]); }
  const pendientes: Pendiente[] = [];
  for (const [m, ids] of byMeeting) {
    const seg = await getSeguimiento(m);
    for (const c of seg?.compromisos ?? []) {
      if (ids.includes(c.id) && c.responsableEmail === me && ABIERTOS.includes(c.estado)) pendientes.push({ ...c, meetingId: m, titulo: seg!.titulo, cliente: seg!.cliente });
    }
  }
  const toTime = (f: string) => { const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(f); return d ? new Date(+d[3], +d[2] - 1, +d[1]).getTime() : Infinity; };
  pendientes.sort((a, b) => toTime(a.fecha) - toTime(b.fecha));
  const avisos = await store.list<Aviso>(`user:${me}:avisos`, 30);
  const visto = (await store.getJSON<string>(`user:${me}:visto`)) ?? "";
  return { pendientes, avisos, noLeidos: avisos.filter((a) => a.at > visto).length };
}

export async function markSeen(email: string) { await store.setJSON(`user:${norm(email)}:visto`, new Date().toISOString()); }
