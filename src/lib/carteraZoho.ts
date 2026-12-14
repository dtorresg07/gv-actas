import { zohoApi, type ZohoAuth } from "@/lib/integrations/zoho";

/** CSS cuya cartera se trae de Zoho CRM (campo "CSS Asignado" de Cuentas). */
export const CSS_CARTERA = ["Daniela Torres Garzón", "Clara Toro", "Lizeth Pachón"];

export type CuentaZoho = {
  crmId: string; name: string; nit: string; css: string; cssEmail: string; kam: string; kamEmail: string;
  country: string; segment: string; partner: string; estado: string; industry: string; website: string;
  gvIds: string[]; gvNames: string[]; lastActivity: string | null;
  contactos: ContactoZoho[];
};
export type ContactoZoho = { crmId: string; name: string; email: string; phone: string; cargo: string; rol: string };

type Acc = Record<string, unknown> & { id: string };
const s = (v: unknown) => (v == null ? "" : typeof v === "object" ? String((v as { name?: string }).name ?? "") : String(v)).trim();
const esc = (x: string) => x.replace(/[(),\\]/g, (c) => "\\" + c);

export function mapCuenta(a: Acc): CuentaZoho {
  const subs = Array.isArray(a.Subform_3) ? (a.Subform_3 as Record<string, unknown>[]) : [];
  const ids = subs.map((x) => s(x.Id_Empresa).replace(/\.0$/, "")).filter((x) => /^\d+$/.test(x));
  const names = subs.map((x) => s(x.Empresas_GV_ID)).filter(Boolean);
  const partner = s(a.Partner);
  return {
    crmId: a.id, name: s(a.Account_Name), nit: s(a.RUT_Empresa) || s(a.Rut_ID_de_Facturaci_n),
    css: s(a.CSS_Asignado), cssEmail: s(a.Email_Customer_Success_Asignado), kam: s(a.KAM_Asociado), kamEmail: s(a.Correo_KAM_Asociado),
    country: s(a.Territorio) || s(subs[0]?.Pais_empresa_GV), segment: s(a.Tipo_de_Cliente),
    partner: /^(no aplica|no)$/i.test(partner) ? "" : partner, estado: s(a.Estado_Cuenta).replace(/^\d+\.\s*/, ""),
    industry: s(a.Industry) || s(a.Rubro_econ_mico), website: s(a.Website),
    gvIds: [...new Set(ids)], gvNames: [...new Set(names)], lastActivity: s(a.Last_Activity_Time) || null, contactos: [],
  };
}

type Con = { id: string; Full_Name?: string; Email?: string; Secondary_Email?: string; Phone?: string; Mobile?: string; Title?: string; Cargo_del_contacto?: string; Contact_Rol?: string | null };

/** Contactos asociados a la cuenta en Zoho CRM (lista relacionada Contactos). */
export async function contactosDeCuenta(auth: ZohoAuth, crmId: string): Promise<ContactoZoho[]> {
  const out: ContactoZoho[] = [];
  for (let page = 1; page <= 5; page++) {
    const d = await zohoApi<{ data?: Con[]; info?: { more_records?: boolean } }>(auth, `/Accounts/${crmId}/Contacts?fields=Full_Name,Email,Secondary_Email,Phone,Mobile,Title,Cargo_del_contacto,Contact_Rol&per_page=200&page=${page}`).catch(() => null);
    for (const c of d?.data ?? []) out.push({ crmId: c.id, name: s(c.Full_Name), email: s(c.Email || c.Secondary_Email).toLowerCase(), phone: s(c.Mobile || c.Phone), cargo: s(c.Cargo_del_contacto || c.Title), rol: s(c.Contact_Rol).replace(/^-None-$/, "") });
    if (!d?.info?.more_records) break;
  }
  return out.filter((c) => c.name || c.email);
}

/** Cuentas de Zoho CRM asignadas a esas CSS (o una sola cuenta por su id), con empresas GeoVictoria y contactos. */
export async function cuentasDeCss(auth: ZohoAuth, css: string[], soloCrmId?: string): Promise<CuentaZoho[]> {
  const ids: string[] = soloCrmId ? [soloCrmId] : [];
  const crit = `(CSS_Asignado:in:${css.map(esc).join(",")})`;
  for (let page = 1; page <= 10 && !soloCrmId; page++) {
    const d = await zohoApi<{ data?: { id: string }[]; info?: { more_records?: boolean } }>(auth, `/Accounts/search?criteria=${encodeURIComponent(crit)}&fields=Account_Name&per_page=200&page=${page}`);
    ids.push(...(d?.data ?? []).map((x) => x.id));
    if (!d?.info?.more_records) break;
  }
  const out: CuentaZoho[] = [];
  // La búsqueda no trae subformularios: se leen las cuentas completas de a 100.
  for (let i = 0; i < ids.length; i += 100) {
    const d = await zohoApi<{ data?: Acc[] }>(auth, `/Accounts?ids=${ids.slice(i, i + 100).join(",")}`);
    out.push(...(d?.data ?? []).map(mapCuenta));
  }
  // Contactos de cada cuenta, de a 6 en paralelo.
  for (let i = 0; i < out.length; i += 6) {
    const lote = out.slice(i, i + 6);
    const cs = await Promise.all(lote.map((c) => contactosDeCuenta(auth, c.crmId)));
    lote.forEach((c, j) => { c.contactos = cs[j]; });
  }
  return out.sort((a, b) => a.css.localeCompare(b.css) || a.name.localeCompare(b.name));
}
