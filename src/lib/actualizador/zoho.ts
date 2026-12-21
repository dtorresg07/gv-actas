import { zohoApi, type ZohoAuth } from "@/lib/integrations/zoho";
import { buscarDuplicado, digitos, norm, partirNombre, textoPor } from "./columnas";

export type CuentaMatch = { id: string; name: string; via: "nombre" | "razon social" | "nit" };
export type ContactoCRM = { id: string; nombre: string; correo: string; telefono: string; cuentaId?: string; cuenta?: string };

const esc = (s: string) => s.replace(/[(),\\:]/g, " ").replace(/\s+/g, " ").trim();
type Acc = { id: string; Account_Name?: string };

async function buscarCuentas(auth: ZohoAuth, criteria: string): Promise<Acc[]> {
  const d = await zohoApi<{ data?: Acc[] }>(auth, `/Accounts/search?criteria=${encodeURIComponent(criteria)}&fields=Account_Name&per_page=10`).catch(() => null);
  return d?.data ?? [];
}

const variantesNit = (nit: string) => {
  const d = nit.replace(/\D/g, "");
  return [...new Set([d, d.length === 10 ? d.slice(0, 9) : ""].filter((x) => x.length >= 6))];
};

/**
 * Busca la cuenta de una razón social:
 * 1) por NIT (RUT Empresa), si el Excel lo trae;
 * 2) por el nombre de la cuenta (exacto y luego "empieza por");
 * 3) en el módulo Razones Sociales, y con su NIT, la cuenta que lo tiene.
 * Si hay varias posibles, se devuelven todas para que la persona elija.
 */
export async function resolverCuenta(auth: ZohoAuth, razon: string, nit: string): Promise<CuentaMatch[]> {
  const out = new Map<string, CuentaMatch>();
  const add = (rows: Acc[], via: CuentaMatch["via"]) => rows.forEach((r) => r.Account_Name && !out.has(r.id) && out.set(r.id, { id: r.id, name: r.Account_Name, via }));
  for (const v of variantesNit(nit)) { add(await buscarCuentas(auth, `(RUT_Empresa:equals:${v})`), "nit"); if (out.size) return [...out.values()]; }
  const r = esc(razon);
  if (r.length < 2) return [];
  const exactas = (await buscarCuentas(auth, `(Account_Name:equals:${r})`)).filter((a) => norm(a.Account_Name) === norm(r));
  add(exactas, "nombre");
  if (out.size) return [...out.values()];
  // Razones Sociales (módulo propio con el NIT en "Identificador")
  const rs = await zohoApi<{ data?: { id: string; Name?: string; Identificador?: string }[] }>(auth, `/RazonesSociales/search?criteria=${encodeURIComponent(`(Name:equals:${r})`)}&fields=Name,Identificador&per_page=5`).catch(() => null);
  for (const x of rs?.data ?? []) for (const v of variantesNit(x.Identificador ?? "")) add(await buscarCuentas(auth, `(RUT_Empresa:equals:${v})`), "razon social");
  if (out.size) return [...out.values()];
  add((await buscarCuentas(auth, `(Account_Name:starts_with:${r})`)).slice(0, 5), "nombre");
  return [...out.values()];
}

type Con = { id: string; Full_Name?: string; Email?: string; Phone?: string; Account_Name?: { id: string; name: string } | null };

/** Contactos que ya existen con esos correos (para no duplicar). */
export async function contactosPorCorreo(auth: ZohoAuth, correos: string[]): Promise<Map<string, ContactoCRM>> {
  const out = new Map<string, ContactoCRM>();
  const lista = [...new Set(correos.filter(Boolean).map((c) => c.toLowerCase()))];
  for (let i = 0; i < lista.length; i += 20) {
    const crit = `(Email:in:${lista.slice(i, i + 20).map(esc).join(",")})`;
    const d = await zohoApi<{ data?: Con[] }>(auth, `/Contacts/search?criteria=${encodeURIComponent(crit)}&fields=Full_Name,Email,Phone,Account_Name&per_page=200`).catch(() => null);
    for (const c of d?.data ?? []) if (c.Email) out.set(c.Email.toLowerCase(), { id: c.id, nombre: c.Full_Name ?? "", correo: c.Email, telefono: c.Phone ?? "", cuentaId: c.Account_Name?.id, cuenta: c.Account_Name?.name });
  }
  return out;
}

/** Contactos de la cuenta sin correo en el Excel: se compara por teléfono para no duplicar. */
export async function contactosDeCuenta(auth: ZohoAuth, cuentaId: string): Promise<ContactoCRM[]> {
  const d = await zohoApi<{ data?: Con[] }>(auth, `/Accounts/${cuentaId}/Contacts?fields=Full_Name,Email,Phone&per_page=200`).catch(() => null);
  return (d?.data ?? []).map((c) => ({ id: c.id, nombre: c.Full_Name ?? "", correo: c.Email ?? "", telefono: c.Phone ?? "", cuentaId }));
}

/** Contactos de todo el CRM con ese teléfono (Zoho busca en todos los campos de teléfono). */
export async function contactosPorTelefono(auth: ZohoAuth, telefono: string): Promise<ContactoCRM[]> {
  const t = digitos(telefono);
  if (!t) return [];
  const d = await zohoApi<{ data?: Con[] }>(auth, `/Contacts/search?phone=${encodeURIComponent(t)}&fields=Full_Name,Email,Phone,Account_Name&per_page=20`).catch(() => null);
  return (d?.data ?? []).map((c) => ({ id: c.id, nombre: c.Full_Name ?? "", correo: c.Email ?? "", telefono: c.Phone ?? "", cuentaId: c.Account_Name?.id, cuenta: c.Account_Name?.name }));
}

/** Todos los contactos que podrían ser la misma persona: los de la cuenta y los del CRM con ese correo o teléfono. */
export async function candidatosDuplicado(
  auth: ZohoAuth, f: { correo: string; telefono: string }, cuentaIds: string[],
  cache: { cuentas: Map<string, ContactoCRM[]>; correos?: Map<string, ContactoCRM> },
): Promise<ContactoCRM[]> {
  const out = new Map<string, ContactoCRM>();
  for (const id of cuentaIds) {
    if (!cache.cuentas.has(id)) cache.cuentas.set(id, await contactosDeCuenta(auth, id));
    for (const c of cache.cuentas.get(id)!) out.set(c.id, c);
  }
  if (f.correo) {
    const c = cache.correos ? cache.correos.get(f.correo.toLowerCase()) : (await contactosPorCorreo(auth, [f.correo])).get(f.correo.toLowerCase());
    if (c && !out.has(c.id)) out.set(c.id, c);
  }
  for (const c of await contactosPorTelefono(auth, f.telefono)) if (!out.has(c.id)) out.set(c.id, c);
  return [...out.values()];
}

export type Cambio = { fila: number; accion: "crear" | "actualizar"; cuentaId: string; contactoId?: string; nombre: string; correo: string; telefono: string; cargo: string };
export type Resultado = { fila: number; ok: boolean; id?: string; error?: string; duplicado?: boolean };

/** Crea o actualiza los contactos en Zoho, asociados a su cuenta (lista relacionada Contactos). */
export async function aplicarCambios(auth: ZohoAuth, cambios: Cambio[]): Promise<Resultado[]> {
  const res: Resultado[] = [];
  const registro = (c: Cambio) => {
    const r: Record<string, unknown> = { ...partirNombre(c.nombre), Account_Name: { id: c.cuentaId } };
    if (c.correo) r.Email = c.correo;
    if (c.telefono) r.Phone = c.telefono;
    if (c.cargo) r.Cargo_del_contacto = c.cargo;
    return r;
  };
  type Resp = { data?: { code: string; message?: string; details?: { id?: string; api_name?: string } }[] };
  // Antes de crear, se vuelve a revisar el CRM (y lo ya creado en este mismo envío) para no duplicar.
  const cache = { cuentas: new Map<string, ContactoCRM[]>() };
  const nuevos: (ContactoCRM & { fila: number })[] = [];
  const crear: Cambio[] = [];
  for (const c of cambios.filter((x) => x.accion === "crear")) {
    const ya = buscarDuplicado(c, nuevos.filter((n) => n.cuentaId === c.cuentaId || (c.correo && n.correo.toLowerCase() === c.correo.toLowerCase()) || (digitos(c.telefono) && digitos(n.telefono) === digitos(c.telefono))));
    const dup = ya ?? buscarDuplicado(c, await candidatosDuplicado(auth, c, [c.cuentaId], cache));
    if (dup) {
      const donde = "fila" in dup.contacto ? `la fila ${(dup.contacto as { fila: number }).fila} de este archivo` : dup.contacto.cuenta && dup.contacto.cuentaId !== c.cuentaId ? `el CRM (cuenta ${dup.contacto.cuenta})` : "el CRM";
      res.push({ fila: c.fila, ok: false, duplicado: true, id: "fila" in dup.contacto ? undefined : dup.contacto.id, error: `No se creó: ya existe en ${donde} (coincide ${textoPor(dup.por)})` });
      continue;
    }
    crear.push(c);
    nuevos.push({ id: "", fila: c.fila, nombre: c.nombre, correo: c.correo, telefono: c.telefono, cuentaId: c.cuentaId });
  }
  cambios = [...crear, ...cambios.filter((x) => x.accion === "actualizar")];
  for (const accion of ["crear", "actualizar"] as const) {
    const grupo = cambios.filter((c) => c.accion === accion);
    for (let i = 0; i < grupo.length; i += 100) {
      const lote = grupo.slice(i, i + 100);
      const body = { data: lote.map((c) => (accion === "crear" ? registro(c) : { id: c.contactoId, ...registro(c) })), trigger: ["workflow"] };
      try {
        const d = await zohoApi<Resp>(auth, "/Contacts", { method: accion === "crear" ? "POST" : "PUT", body: JSON.stringify(body) });
        lote.forEach((c, k) => {
          const x = d?.data?.[k];
          res.push(x?.code === "SUCCESS" ? { fila: c.fila, ok: true, id: x.details?.id ?? c.contactoId } : { fila: c.fila, ok: false, error: `${x?.message ?? "Error de Zoho"}${x?.details?.api_name ? ` (${x.details.api_name})` : ""}` });
        });
      } catch (e) {
        const msg = (e as Error).message.replace(/^Zoho \d+: /, "").slice(0, 200);
        lote.forEach((c) => res.push({ fila: c.fila, ok: false, error: msg }));
      }
    }
  }
  return res;
}

/** NIT sin puntos, guiones ni dígito de verificación (el CRM guarda los 9 dígitos base). */
export function nitBase(nit: string): string {
  const d = String(nit ?? "").split("-")[0].replace(/\D/g, "");
  return d.length === 10 && /^[89]/.test(d) ? d.slice(0, 9) : d;
}

/** Cuentas de Zoho CRM por NIT (RUT Empresa), de a 50 NIT por consulta. Si hay varias, gana la que tiene CSS asignado. */
export async function cuentasPorNits(auth: ZohoAuth, nits: string[]): Promise<Map<string, { id: string; name: string; varias: boolean }>> {
  const out = new Map<string, { id: string; name: string; varias: boolean; css: boolean }>();
  const bases = [...new Set(nits.map(nitBase).filter((x) => x.length >= 6))];
  for (let i = 0; i < bases.length; i += 50) {
    const lote = bases.slice(i, i + 50);
    const crit = `(RUT_Empresa:in:${lote.join(",")})`;
    for (let page = 1; page <= 3; page++) {
      const d = await zohoApi<{ data?: { id: string; Account_Name?: string; RUT_Empresa?: string; CSS_Asignado?: string | null }[]; info?: { more_records?: boolean } }>(auth, `/Accounts/search?criteria=${encodeURIComponent(crit)}&fields=Account_Name,RUT_Empresa,CSS_Asignado&per_page=200&page=${page}`).catch(() => null);
      for (const a of d?.data ?? []) {
        const k = nitBase(a.RUT_Empresa ?? "");
        const prev = out.get(k);
        const css = !!a.CSS_Asignado;
        if (!prev) out.set(k, { id: a.id, name: a.Account_Name ?? "", varias: false, css });
        else out.set(k, prev.css || !css ? { ...prev, varias: true } : { id: a.id, name: a.Account_Name ?? "", varias: true, css });
      }
      if (!d?.info?.more_records) break;
    }
  }
  return new Map([...out].map(([k, v]) => [k, { id: v.id, name: v.name, varias: v.varias }]));
}

/** Tipo de cliente (SMB, Enterprise…) de varias cuentas del CRM, de a 100 por consulta. */
export async function tiposDeCliente(auth: ZohoAuth, ids: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const unicos = [...new Set(ids.filter((x) => /^\d{5,25}$/.test(x)))];
  for (let i = 0; i < unicos.length; i += 100) {
    const lote = unicos.slice(i, i + 100);
    const d = await zohoApi<{ data?: { id: string; Tipo_de_Cliente?: string | null }[] }>(auth, `/Accounts?ids=${lote.join(",")}&fields=Tipo_de_Cliente`).catch(() => null);
    for (const a of d?.data ?? []) out[a.id] = String(a.Tipo_de_Cliente ?? "").trim();
  }
  return out;
}
