import crypto from "node:crypto";
import { store } from "./store";

/** Cada vez que un cliente entra por "Soy cliente" queda una sesión con lo que hizo. */
export type EventoIngreso = { at: string; tipo: "ingreso" | "mesa" | "agendo"; detalle?: string };
export type SesionCliente = {
  sid: string; inicio: string; ultimo: string; via: "login" | "mesa";
  correo: string; nombre: string; cargo: string; telefono: string;
  empresa: string; cuentaId: string; nit: string; css: string; kam: string;
  agendo: { at: string; cuando: string; duracion: string } | null;
  eventos: EventoIngreso[];
};
const KEY = (sid: string) => `ingreso:${sid}`;
const IDX = "ingresos:idx";

export async function iniciarSesionCliente(d: Omit<SesionCliente, "sid" | "inicio" | "ultimo" | "agendo" | "eventos">): Promise<string> {
  const sid = crypto.randomBytes(16).toString("base64url");
  const now = new Date().toISOString();
  const s: SesionCliente = { ...d, sid, inicio: now, ultimo: now, agendo: null, eventos: [{ at: now, tipo: "ingreso", detalle: d.via === "login" ? "Ingresó con su NIT y sus datos" : "Ingresó por la Mesa con su NIT" }] };
  await store.setJSON(KEY(sid), s);
  await store.push(IDX, sid, 5000);
  return sid;
}

export async function eventoSesionCliente(sid: string, ev: Omit<EventoIngreso, "at">, agendo?: { cuando: string; duracion: string }): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(sid)) return false;
  const s = await store.getJSON<SesionCliente>(KEY(sid)).catch(() => null);
  if (!s) return false;
  const now = new Date().toISOString();
  // Evita repetir "entró a la Mesa" en cada recarga (máx. uno cada 30 min).
  const ult = [...s.eventos].reverse().find((e) => e.tipo === ev.tipo);
  if (ev.tipo === "mesa" && ult && Date.now() - Date.parse(ult.at) < 30 * 60e3) return true;
  if (ev.tipo === "agendo" && s.agendo && s.agendo.cuando === agendo?.cuando) return true;
  s.eventos = [...s.eventos, { at: now, ...ev }].slice(-40);
  s.ultimo = now;
  if (ev.tipo === "agendo" && agendo) s.agendo = { at: now, ...agendo };
  await store.setJSON(KEY(sid), s);
  return true;
}

export async function listarSesionesCliente(max = 3000): Promise<SesionCliente[]> {
  const ids = [...new Set(await store.list<string>(IDX, max))];
  const out: SesionCliente[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const lote = await store.mgetJSON<SesionCliente>(ids.slice(i, i + 200).map(KEY));
    out.push(...(lote.filter(Boolean) as SesionCliente[]));
  }
  return out.sort((a, b) => b.inicio.localeCompare(a.inicio));
}
