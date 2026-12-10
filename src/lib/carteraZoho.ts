import { zohoApi, type ZohoAuth } from "@/lib/integrations/zoho";

/** CSS cuya cartera se trae de Zoho CRM (campo "CSS Asignado" de Cuentas). */
export const CSS_CARTERA = ["Daniela Torres Garzón", "Clara Toro", "Lizeth Pachón"];

export type CuentaZoho = {
  crmId: string; name: string; nit: string; css: string; cssEmail: string; kam: string; kamEmail: string;
  country: string; segment: string; partner: string; estado: string; industry: string; website: string;
  gvIds: string[]; gvNames: string[]; lastActivity: string | null;
};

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
    gvIds: [...new Set(ids)], gvNames: [...new Set(names)], lastActivity: s(a.Last_Activity_Time) || null,
  };
}

/** Cuentas de Zoho CRM asignadas a esas CSS, con sus empresas GeoVictoria (ID Empresa). */
export async function cuentasDeCss(auth: ZohoAuth, css: string[]): Promise<CuentaZoho[]> {
  const ids: string[] = [];
  const crit = `(CSS_Asignado:in:${css.map(esc).join(",")})`;
  for (let page = 1; page <= 10; page++) {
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
  return out.sort((a, b) => a.css.localeCompare(b.css) || a.name.localeCompare(b.name));
}
