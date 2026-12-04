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
const mem = { kv: new Map<string, string>(), lists: new Map<string, string[]>(), sets: new Map<string, Set<string>>() };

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
  async smembers(key: string): Promise<string[]> { return (await redis<string[]>(["SMEMBERS", k(key)])) ?? []; },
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
