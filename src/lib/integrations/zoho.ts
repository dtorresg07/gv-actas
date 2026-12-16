import { tipoContactoCrm, tipoTareaCrm } from "../crmTipos";
import { config, emailVariants, isAllowedEmail } from "../config";
import type { Acta, Acuerdo } from "../types";
import { POR_DEFINIR, longDate, parseDMY } from "../acta/validate";
import { matchName } from "./names";

/**
 * Acta → Zoho CRM, módulo "CSS Tareas" (Tareas_Customer_Success): un registro "Gestión de acompañamiento"
 * por reunión, con los compromisos como actividades abiertas (Tareas de Zoho) dentro de él.
 *
 * Reglas de asignación:
 *  - Todas las actividades quedan a nombre de quien registra el acta en Zoho (es quien hace el
 *    seguimiento); el responsable acordado (de GeoVictoria o del cliente) queda en la descripción.
 *  - Fecha de vencimiento solo si la reunión fijó una fecha explícita. Nunca se inventa.
 */

const API_VERSION = process.env.ZOHO_API_VERSION ?? "v8";
/** Organización de Zoho CRM de GeoVictoria ("Victoria S.A.", donde vive CSS Tareas). */
const ORG_ID = process.env.ZOHO_ORG_ID ?? "685875245";

/** Contrato estable de la matriz (lo que consume cualquier CRM). */
export type CrmTask = {
  externalId: string; // `${meetingId}:${taskId}` para trazabilidad / deduplicación
  subject: string;
  description: string;
  status: "Not Started";
  dueDate?: string; // YYYY-MM-DD
  ownerEmail: string;
  responsableNombre: string;
  responsableEsCliente: boolean;
  accountName: string;
};

export function toCrmTasks(acta: Acta, tasks: Acuerdo[] = acta.acuerdos): CrmTask[] {
  return tasks.map((t) => {
    const internal = !!t.responsableEmail && isAllowedEmail(t.responsableEmail);
    let d = parseDMY(t.fecha);
    // "enero" dicho en diciembre: si la fecha quedó muy atrás de la reunión, es del año siguiente.
    const base = parseDMY(acta.fecha)?.getTime() ?? Date.parse(acta.fecha);
    if (d && !isNaN(base) && d.getTime() < base - 60 * 86400000) { const n = new Date(d); n.setUTCFullYear(n.getUTCFullYear() + 1); d = n; }
    return {
      externalId: `${acta.meetingId}:${t.id}`,
      subject: t.compromiso.slice(0, 255),
      description: [
        `${acta.tipo}: ${acta.titulo} (${longDate(acta.fecha)}).`,
        `Responsable acordado: ${t.responsable}${t.responsableEmail ? ` <${t.responsableEmail}>` : ""}.`,
        !d && t.fecha && t.fecha !== POR_DEFINIR ? `Plazo: ${t.fecha}` : "",
        `Respaldo en la reunión: "${t.evidencia}"`,
        acta.link ? `Reunión en Samu.ai: ${acta.link}` : "",
        `Ref: GV-ACTA ${acta.meetingId}:${t.id}`,
      ].filter(Boolean).join("\n"),
      status: "Not Started",
      dueDate: d ? d.toISOString().slice(0, 10) : undefined,
      ownerEmail: acta.generadoPor.email,
      responsableNombre: t.responsable,
      responsableEsCliente: !internal,
      accountName: acta.cliente,
    };
  });
}

// ---------- Cliente HTTP ----------

let tokenCache: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  if (tokenCache && tokenCache.exp > Date.now() + 60_000) return tokenCache.token;
  const body = new URLSearchParams({
    refresh_token: config.zoho.refreshToken,
    client_id: config.zoho.clientId,
    client_secret: config.zoho.clientSecret,
    grant_type: "refresh_token",
  });
  const res = await fetch(`${config.zoho.accountsUrl}/oauth/v2/token`, { method: "POST", body });
  const data = (await res.json()) as { access_token?: string; expires_in?: number; error?: string };
  if (!data.access_token) throw new Error(`Zoho OAuth: ${data.error ?? res.status}`);
  tokenCache = { token: data.access_token, exp: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return data.access_token;
}

/** Acceso a Zoho: el de la persona (su propia cuenta) o el token del equipo. */
export type ZohoAuth = { token: string; apiDomain: string };
export async function teamAuth(): Promise<ZohoAuth> {
  return { token: await accessToken(), apiDomain: config.zoho.apiDomain };
}

async function zoho<T>(auth: ZohoAuth, pathname: string, init: RequestInit = {}): Promise<T | null> {
  const res = await fetch(`${auth.apiDomain}/crm/${API_VERSION}${pathname}`, {
    ...init,
    headers: {
      Authorization: `Zoho-oauthtoken ${auth.token}`, "Content-Type": "application/json",
      // Quien pertenece a varias organizaciones de Zoho escribiría en la suya por defecto: se fija la de GeoVictoria.
      ...(ORG_ID ? { "X-CRM-ORG": ORG_ID } : {}),
      ...init.headers,
    },
  });
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`Zoho ${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

/** Llamada directa a la API de Zoho CRM (para módulos que no tienen helper propio). */
export const zohoApi = <T,>(auth: ZohoAuth, pathname: string, init: RequestInit = {}) => zoho<T>(auth, pathname, init);

async function findUserId(auth: ZohoAuth, email: string): Promise<string | undefined> {
  const variants = emailVariants(email);
  for (let page = 1; page <= 5; page++) {
    const data = await zoho<{ users?: { id: string; email: string }[]; info?: { more_records?: boolean } }>(auth, `/users?type=ActiveUsers&per_page=200&page=${page}`);
    const u = data?.users?.find((x) => variants.includes(x.email.toLowerCase()));
    if (u) return u.id;
    if (!data?.info?.more_records) break;
  }
  return undefined;
}

/** Módulo destino: "CSS Tareas" (API Tareas_Customer_Success). Configurable con ZOHO_TASKS_MODULE. */
export const TASKS_MODULE = process.env.ZOHO_TASKS_MODULE ?? "Tareas_Customer_Success";

async function findAccountId(auth: ZohoAuth, name: string): Promise<string | undefined> {
  const clean = name.replace(/[(),\\]/g, " ").trim();
  if (!clean) return undefined;
  for (const op of ["equals", "starts_with"]) {
    const criteria = encodeURIComponent(`(Account_Name:${op}:${clean})`);
    const data = await zoho<{ data?: { id: string }[] }>(auth, `/Accounts/search?criteria=${criteria}`).catch(() => null);
    if (data?.data?.length) return data.data[0].id;
  }
  return undefined;
}

export type ZohoAccount = { id: string; name: string; owner?: string };

/** Busca empresas (módulo Cuentas) por nombre para asociarlas a las tareas. */
export async function searchAccounts(auth: ZohoAuth, q: string): Promise<ZohoAccount[]> {
  const term = q.replace(/[(),\\:]/g, " ").replace(/\s+/g, " ").trim();
  if (term.length < 2) return [];
  type Row = { id: string; Account_Name?: string; Owner?: { name?: string } };
  const seen = new Map<string, ZohoAccount>();
  const add = (rows?: Row[]) => rows?.forEach((r) => r.Account_Name && !seen.has(r.id) && seen.set(r.id, { id: r.id, name: r.Account_Name, owner: r.Owner?.name }));
  // Primero lo que empieza igual (más preciso); luego coincidencias por palabra en cualquier parte del nombre.
  const starts = await zoho<{ data?: Row[] }>(auth, `/Accounts/search?criteria=${encodeURIComponent(`(Account_Name:starts_with:${term})`)}&per_page=15`).catch(() => null);
  add(starts?.data);
  if (seen.size < 15) {
    const word = await zoho<{ data?: Row[] }>(auth, `/Accounts/search?word=${encodeURIComponent(term)}&per_page=20`).catch(() => null);
    add(word?.data?.filter((r) => (r.Account_Name ?? "").toLowerCase().includes(term.split(" ")[0].toLowerCase())));
  }
  return [...seen.values()].slice(0, 15);
}

/** Valores permitidos de un campo de lista (p. ej. "CSS Responsable"), para no enviar uno que Zoho rechace. */
let picklistCache: Record<string, string[]> | null = null;
async function picklist(auth: ZohoAuth, field: string): Promise<string[]> {
  if (!picklistCache) {
    const data = await zoho<{ fields?: { api_name: string; pick_list_values?: { actual_value: string }[] }[] }>(auth, `/settings/fields?module=${TASKS_MODULE}`).catch(() => null);
    picklistCache = Object.fromEntries((data?.fields ?? []).map((f) => [f.api_name, (f.pick_list_values ?? []).map((v) => v.actual_value)]));
  }
  return picklistCache[field] ?? [];
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Nombre completo de la cuenta de Zoho con la que se conectó la persona. */
async function currentUserName(auth: ZohoAuth): Promise<string | undefined> {
  const data = await zoho<{ users?: { full_name?: string }[] }>(auth, `/users?type=CurrentUser`).catch(() => null);
  return data?.users?.[0]?.full_name;
}

/** Id del registro de CSS Tareas que ya lleva esta referencia (para no duplicar y para colgarle actividades). */
async function findRecordByRef(auth: ZohoAuth, externalId: string) {
  // La búsqueda por palabra de Zoho es amplia: solo cuenta si la referencia exacta está en Comentarios.
  const ref = `GV-ACTA ${externalId}`;
  const data = await zoho<{ data?: { id: string; Comentarios?: string; Nombre_Empresa?: { id: string; name?: string } | null }[] }>(auth, `/${TASKS_MODULE}/search?word=${encodeURIComponent(externalId)}`).catch(() => null);
  return (data?.data ?? []).find((r) => (r.Comentarios ?? "").includes(ref));
}
async function findByRef(auth: ZohoAuth, externalId: string): Promise<string | undefined> {
  return (await findRecordByRef(auth, externalId))?.id;
}

/** ¿La reunión ya tiene su "Gestión de acompañamiento" en CSS Tareas? Con la empresa y los compromisos que ya cuelgan de ella. */
export async function findGestion(auth: ZohoAuth, meetingId: string): Promise<{ id: string; empresa?: { id: string; name: string }; actividades: string[] } | null> {
  if (config.zoho.dryRun) return null;
  const r = await findRecordByRef(auth, `${meetingId}:GA`);
  if (!r) return null;
  const refs = await activityRefs(auth, r.id);
  const actividades = [...refs.matchAll(new RegExp(`GV-ACTA ${meetingId}:(\\w+)`, "g"))].map((m) => m[1]);
  return { id: r.id, empresa: r.Nombre_Empresa?.id ? { id: r.Nombre_Empresa.id, name: r.Nombre_Empresa.name ?? "" } : undefined, actividades: [...new Set(actividades)] };
}

/** "YYYY-MM-DD" → fecha y hora (9:00) con el desfase de la zona horaria configurada, como espera un campo de fecha y hora. */
function dueDateTime(day: string): string {
  const probe = new Date(`${day}T14:00:00Z`);
  const tz = new Intl.DateTimeFormat("en-US", { timeZone: config.anthropic.timezone, timeZoneName: "longOffset" }).formatToParts(probe).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const off = tz.replace("GMT", "") || "+00:00";
  return `${day}T09:00:00${off}`;
}

/** Mensaje legible del rechazo de Zoho (incluye el campo con problema). */
function zohoError(r?: { message?: string; code?: string; details?: Record<string, unknown> }): string {
  if (!r) return "Respuesta inesperada de Zoho";
  const field = (r.details as { api_name?: string } | undefined)?.api_name;
  return [r.message ?? r.code ?? "Error de Zoho", field ? `(campo ${field})` : ""].filter(Boolean).join(" ");
}

export type CrmResult = { externalId: string; status: "creada" | "omitida" | "error" | "simulada"; id?: string; detalle?: string };

/** Recorta en el último salto de línea o espacio antes del límite. */
function clipText(t: string, max: number): string {
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const at = Math.max(cut.lastIndexOf("\n"), cut.lastIndexOf(" "));
  return `${cut.slice(0, at > max * 0.6 ? at : cut.length).trimEnd()}…`;
}

/** Hora local (zona configurada) de un instante ISO, como espera un campo de fecha y hora de Zoho. */
function isoWithOffset(iso: string): string | undefined {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return undefined;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: config.anthropic.timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "longOffset",
  }).formatToParts(d).map((p) => [p.type, p.value]));
  const off = (parts.timeZoneName ?? "GMT").replace("GMT", "") || "+00:00";
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${off}`;
}

/**
 * Registro de la reunión en CSS Tareas: "Gestión de acompañamiento <empresa>", ya Realizado,
 * con la fecha y hora de la reunión. Se crea una sola vez por reunión.
 */
export async function createFollowUpTask(
  auth: ZohoAuth,
  input: { meetingId: string; account: { id: string; name: string }; meetingIso: string; generadoPor: string; ownerEmail: string; comentarios: string; tipoActa?: string; presencial?: boolean; tipoContacto?: string; nombre?: string },
): Promise<CrmResult> {
  const externalId = `${input.meetingId}:GA`;
  if (config.zoho.dryRun) return { externalId, status: "simulada", detalle: "Zoho no está configurado todavía: no se creó nada en CSS Tareas." };
  const existing = await findByRef(auth, externalId);
  if (existing) return { externalId, status: "omitida", id: existing, detalle: "Ya existía en CSS Tareas." };

  const [cssNames, tipos, tiposTarea] = await Promise.all([picklist(auth, "CSS_Responsable"), picklist(auth, "Tipo_de_gesti_n"), picklist(auth, "Tipo_de_tareas")]);
  const cssResp = matchName(cssNames, input.generadoPor) ?? matchName(cssNames, await currentUserName(auth));
  if (!cssResp && cssNames.length) return { externalId, status: "error", detalle: `"CSS Responsable" es obligatorio y "${input.generadoPor}" no está en esa lista de Zoho.` };
  const ownerId = await findUserId(auth, input.ownerEmail).catch(() => undefined);
  const fecha = isoWithOffset(input.meetingIso);
  // Tipo de tarea según el tipo de acta (seguimiento/reunión → acompañamiento; capacitación → Capacitación).
  const pedido = tipoTareaCrm(input.tipoActa);
  const tipoTarea = tipos.includes(pedido) ? pedido : "Gestión de acompañamiento";
  const contacto = input.tipoContacto ?? tipoContactoCrm(!!input.presencial);

  const record: Record<string, unknown> = {
    Name: (input.nombre ?? `${tipoTarea} ${input.account.name}`).slice(0, 120),
    Nombre_Empresa: { id: input.account.id },
    Estado_de_Reuni_n: "Realizado",
    // La referencia va siempre al final y completa: se recorta el resumen, nunca la referencia (evita duplicados).
    Comentarios: `${clipText(input.comentarios, 2000 - 40)}\n\nRef: GV-ACTA ${externalId}`,
    ...(tipos.includes(tipoTarea) ? { Tipo_de_gesti_n: tipoTarea } : {}),
    ...(tiposTarea.includes(contacto) ? { Tipo_de_tareas: contacto } : tiposTarea.includes("Reunión Online") ? { Tipo_de_tareas: "Reunión Online" } : {}),
    ...(cssResp ? { CSS_Responsable: cssResp } : {}),
    ...(fecha ? { Fecha_Comprometida: fecha } : {}),
    ...(ownerId ? { Owner: { id: ownerId } } : {}),
  };
  try {
    const res = await zoho<{ data: { status: string; code?: string; details?: { id?: string; api_name?: string }; message?: string }[] }>(auth, `/${TASKS_MODULE}`, {
      method: "POST",
      body: JSON.stringify({ data: [record], trigger: ["workflow"] }),
    });
    const r = res?.data?.[0];
    if (r?.status === "success") return { externalId, status: "creada", id: r.details?.id };
    console.error("CSS Tareas (gestión): Zoho rechazó la tarea", JSON.stringify(r));
    return { externalId, status: "error", detalle: zohoError(r) };
  } catch (e) {
    console.error("CSS Tareas (gestión): error al crear", (e as Error).message);
    return { externalId, status: "error", detalle: (e as Error).message };
  }
}

type ZohoWrite = { data: { status: string; code?: string; details?: { id?: string; api_name?: string }; message?: string }[] };

/** Referencias GV-ACTA de las actividades (abiertas y cerradas) que ya cuelgan de un registro de CSS Tareas. */
async function activityRefs(auth: ZohoAuth, parentId: string): Promise<string> {
  const lists = await Promise.all(["Tasks", "Tasks_History"].map((rl) =>
    zoho<{ data?: { Description?: string; Subject?: string }[] }>(auth, `/${TASKS_MODULE}/${parentId}/${rl}?fields=Subject,Description&per_page=200`).catch(() => null)));
  return lists.flatMap((l) => l?.data ?? []).map((r) => r.Description ?? "").join("\n");
}

/**
 * Compromisos y próximos pasos → actividades abiertas (Tareas de Zoho) dentro del registro
 * "Gestión de acompañamiento" de CSS Tareas. No crean registros sueltos en CSS Tareas.
 */
export async function pushActivities(auth: ZohoAuth, parentId: string, tasks: CrmTask[]): Promise<CrmResult[]> {
  if (!tasks.length) return [];
  if (config.zoho.dryRun) return tasks.map((t) => ({ externalId: t.externalId, status: "simulada", detalle: "Zoho no está configurado todavía: no se creó nada." }));
  const results = new Map<string, CrmResult>();
  try {
    const refs = await activityRefs(auth, parentId);
    const owners = new Map<string, string | undefined>();
    const nuevos: CrmTask[] = [];
    for (const t of tasks) {
      if (refs.includes(`GV-ACTA ${t.externalId}`)) { results.set(t.externalId, { externalId: t.externalId, status: "omitida", detalle: "Ya estaba en la gestión." }); continue; }
      if (!owners.has(t.ownerEmail)) owners.set(t.ownerEmail, await findUserId(auth, t.ownerEmail).catch(() => undefined));
      nuevos.push(t);
    }
    if (nuevos.length) {
      const records = nuevos.map((t) => {
        const ownerId = owners.get(t.ownerEmail);
        return {
          Subject: t.subject.slice(0, 255),
          Description: t.description,
          Status: "Not Started",
          What_Id: { id: parentId },
          $se_module: TASKS_MODULE,
          ...(t.dueDate ? { Due_Date: t.dueDate } : {}),
          ...(ownerId ? { Owner: { id: ownerId } } : {}),
        };
      });
      const res = await zoho<ZohoWrite>(auth, `/Tasks`, { method: "POST", body: JSON.stringify({ data: records, trigger: ["workflow"] }) });
      nuevos.forEach((t, i) => {
        const r = res?.data?.[i];
        if (r?.status !== "success") console.error("Actividades: Zoho rechazó", t.externalId, JSON.stringify(r));
        results.set(t.externalId, r?.status === "success" ? { externalId: t.externalId, status: "creada", id: r.details?.id } : { externalId: t.externalId, status: "error", detalle: zohoError(r) });
      });
    }
  } catch (e) {
    console.error("Actividades: error al crear", (e as Error).message);
    for (const t of tasks) if (!results.has(t.externalId)) results.set(t.externalId, { externalId: t.externalId, status: "error", detalle: (e as Error).message });
  }
  return tasks.map((t) => results.get(t.externalId)!);
}

/**
 * Registra la reunión como "Gestión de acompañamiento <empresa>" (o reutiliza la que ya existe)
 * y le agrega los compromisos como actividades abiertas.
 */
export async function syncGestion(
  auth: ZohoAuth,
  input: Parameters<typeof createFollowUpTask>[1] & { tasks: CrmTask[] },
): Promise<{ gestion: CrmResult; actividades: CrmResult[] }> {
  const { tasks, ...rest } = input;
  const gestion = await createFollowUpTask(auth, rest);
  if (!gestion.id) {
    const status = gestion.status === "simulada" ? "simulada" : "error";
    return { gestion, actividades: tasks.map((t) => ({ externalId: t.externalId, status, detalle: status === "error" ? "No se pudo registrar la gestión de acompañamiento." : gestion.detalle })) };
  }
  return { gestion, actividades: await pushActivities(auth, gestion.id, tasks) };
}
