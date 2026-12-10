/**
 * Almacenamiento de la app (estados de compromisos y avisos).
 * Producción: Upstash Redis por REST (variables KV_REST_API_URL / KV_REST_API_TOKEN que crea la integración de Vercel,
 * o UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN). Desarrollo y pruebas: memoria del proceso.
 */
const URL_ = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? "";
const TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? "";
const PREFIX = "gvactas:";

export class StoreUnavailable extends Error {
  constructor() { super("El seguimiento de compromisos aún no está activado: falta conectar la base de datos de la app."); this.name = "StoreUnavailable"; }
}

/** Hay base de datos real, o se permite memoria (fuera de producción o forzado para pruebas). */
export const storeReady = () => !!(URL_ && TOKEN) || process.env.NODE_ENV !== "production" || process.env.STORE_MEMORY === "true";

type Cmd = (string | number)[];
type Mem = { kv: Map<string, string>; lists: Map<string, string[]>; sets: Map<string, Set<string>>; hashes: Map<string, Map<string, string>> };
// Memoria compartida entre rutas en desarrollo (cada ruta se compila por separado).
const g = globalThis as unknown as { __gvMem?: Mem };
const mem: Mem = g.__gvMem ?? (g.__gvMem = { kv: new Map(), lists: new Map(), sets: new Map(), hashes: new Map() });

async function redis<T>(cmd: Cmd): Promise<T> {
  if (!storeReady()) throw new StoreUnavailable();
  if (!(URL_ && TOKEN)) return memory(cmd) as T;
  const res = await fetch(URL_, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(cmd), cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!res.ok || data.error) throw new Error(`Base de datos: ${data.error ?? res.status}`);
  return data.result as T;
}

function memory(cmd: Cmd): unknown {
  const [op, key, ...a] = cmd.map(String);
  switch (op) {
    case "GET": return mem.kv.get(key) ?? null;
    case "SET": mem.kv.set(key, a[0]); return "OK";
    case "LPUSH": { const l = mem.lists.get(key) ?? []; l.unshift(...a.reverse()); mem.lists.set(key, l); return l.length; }
    case "LTRIM": { const l = mem.lists.get(key) ?? []; mem.lists.set(key, l.slice(Number(a[0]), Number(a[1]) + 1)); return "OK"; }
    case "LRANGE": { const l = mem.lists.get(key) ?? []; const end = Number(a[1]); return l.slice(Number(a[0]), end < 0 ? l.length + end + 1 : end + 1); }
    case "SADD": { const s = mem.sets.get(key) ?? new Set(); a.forEach((x) => s.add(x)); mem.sets.set(key, s); return a.length; }
    case "SREM": { const s = mem.sets.get(key); a.forEach((x) => s?.delete(x)); return a.length; }
    case "SMEMBERS": return [...(mem.sets.get(key) ?? [])];
    case "MGET": return [key, ...a].map((x) => mem.kv.get(x) ?? null);
    case "INCR": { const n = Number(mem.kv.get(key) ?? 0) + 1; mem.kv.set(key, String(n)); return n; }
    case "EXPIRE": return 1;
    case "SCAN": { const pat = new RegExp("^" + a[1].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$"); return ["0", [...mem.kv.keys()].filter((x) => pat.test(x))]; }
    case "HSET": { const h = mem.hashes.get(key) ?? new Map<string, string>(); for (let i = 0; i < a.length; i += 2) h.set(a[i], a[i + 1]); mem.hashes.set(key, h); return a.length / 2; }
    case "HDEL": { const h = mem.hashes.get(key); let n = 0; a.forEach((f) => { if (h?.delete(f)) n++; }); return n; }
    case "HGETALL": { const h = mem.hashes.get(key); const out: string[] = []; h?.forEach((v, f) => out.push(f, v)); return out; }
    default: throw new Error(`Comando no soportado: ${op}`);
  }
}

const k = (key: string) => PREFIX + key;
export const store = {
  async getJSON<T>(key: string): Promise<T | null> { const v = await redis<string | null>(["GET", k(key)]); return v ? (JSON.parse(v) as T) : null; },
  async setJSON(key: string, value: unknown) { await redis(["SET", k(key), JSON.stringify(value)]); },
  async push(key: string, value: unknown, max = 100) { await redis(["LPUSH", k(key), JSON.stringify(value)]); await redis(["LTRIM", k(key), 0, max - 1]); },
  async list<T>(key: string, n = 50): Promise<T[]> { return ((await redis<string[]>(["LRANGE", k(key), 0, n - 1])) ?? []).map((x) => JSON.parse(x) as T); },
  async sadd(key: string, ...members: string[]) { if (members.length) await redis(["SADD", k(key), ...members]); },
  async srem(key: string, ...members: string[]) { if (members.length) await redis(["SREM", k(key), ...members]); },
  /** Contador con vencimiento (para limitar intentos). */
  async incr(key: string, ttlSeconds: number): Promise<number> { const n = await redis<number>(["INCR", k(key)]); if (n === 1) await redis(["EXPIRE", k(key), ttlSeconds]); return n; },
  /** Claves que empiezan por `prefijo` (sin el prefijo de la app). Solo para tareas puntuales (recorre la base). */
  async keys(prefijo: string, max = 5000): Promise<string[]> {
    const out: string[] = []; let cursor = "0";
    do {
      const [next, batch] = await redis<[string, string[]]>(["SCAN", cursor, "MATCH", k(prefijo) + "*", "COUNT", 500]);
      out.push(...batch.map((x) => x.slice(PREFIX.length))); cursor = String(next);
    } while (cursor !== "0" && out.length < max);
    return [...new Set(out)];
  },
  async smembers(key: string): Promise<string[]> { return (await redis<string[]>(["SMEMBERS", k(key)])) ?? []; },
  /** Hash de documentos JSON (un campo por documento). */
  async hsetJSON(key: string, entries: Record<string, unknown>) {
    const flat: string[] = [];
    for (const [f, v] of Object.entries(entries)) flat.push(f, JSON.stringify(v));
    if (flat.length) await redis(["HSET", k(key), ...flat]);
  },
  async hdel(key: string, ...fields: string[]) { if (fields.length) await redis(["HDEL", k(key), ...fields]); },
  async hgetallJSON<T>(key: string): Promise<Record<string, T>> {
    const flat = (await redis<string[] | Record<string, string> | null>(["HGETALL", k(key)])) ?? [];
    const out: Record<string, T> = {};
    if (Array.isArray(flat)) { for (let i = 0; i < flat.length; i += 2) { try { out[flat[i]] = JSON.parse(flat[i + 1]) as T; } catch { /* campo dañado: se omite */ } } }
    else for (const [f, v] of Object.entries(flat)) { try { out[f] = JSON.parse(v) as T; } catch { /* idem */ } }
    return out;
  },
  async mgetJSON<T>(keys: string[]): Promise<(T | null)[]> {
    if (!keys.length) return [];
    const out: (T | null)[] = [];
    for (let i = 0; i < keys.length; i += 100) {
      const vals = (await redis<(string | null)[]>(["MGET", ...keys.slice(i, i + 100).map(k)])) ?? [];
      vals.forEach((v) => out.push(v ? (JSON.parse(v) as T) : null));
    }
    return out;
  },
};
