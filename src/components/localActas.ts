/**
 * Respaldo en este navegador de las actas generadas, para poder volver a verlas aunque
 * la base de datos de la app aún no esté conectada. Si el navegador no guarda nada, no pasa nada.
 */
import type { Acta, MeetingSummary } from "@/lib/types";

export type LocalActa = { acta: Acta; meeting: MeetingSummary; generadaPor: string; generadaAt: string; actualizadaPor: string; actualizadaAt: string; local: true };
const K = (id: string) => `gv-actas:v1:${id}`;
const IDX = "gv-actas:v1:index";

export function readLocal(id: string): LocalActa | null {
  try { const v = localStorage.getItem(K(id)); return v ? (JSON.parse(v) as LocalActa) : null; } catch { return null; }
}

export function writeLocal(acta: Acta, meeting: MeetingSummary, user: { name: string }, nueva = false): LocalActa | null {
  try {
    const prev = nueva ? null : readLocal(acta.meetingId);
    const now = new Date().toISOString();
    const g: LocalActa = { acta, meeting, generadaPor: prev?.generadaPor ?? user.name, generadaAt: prev?.generadaAt ?? now, actualizadaPor: user.name, actualizadaAt: now, local: true };
    localStorage.setItem(K(acta.meetingId), JSON.stringify(g));
    const ids = localIds(); ids.add(acta.meetingId);
    localStorage.setItem(IDX, JSON.stringify([...ids].slice(-300)));
    return g;
  } catch { return null; }
}

export function localIds(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(IDX) ?? "[]") as string[]); } catch { return new Set(); }
}
