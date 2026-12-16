import { errorResponse, HttpError } from "@/lib/auth";
import { authActualizador } from "@/lib/actualizador/auth";
import { contactosDeCuenta, cuentasPorNits, nitBase } from "@/lib/actualizador/zoho";
import { zohoApi } from "@/lib/integrations/zoho";
import { cuentasInfo } from "@/lib/soporte";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Generador de tickets: busca la cuenta de Zoho CRM por NIT (campo RUT Empresa). */
export async function GET(req: Request) {
  try {
    const nit = new URL(req.url).searchParams.get("nit") ?? "";
    const base = nitBase(nit);
    if (base.length < 6) throw new HttpError(400, "Escribe el NIT completo (mínimo 6 dígitos).");
    const { auth } = await authActualizador(false);
    const m = await cuentasPorNits(auth, [base]);
    const c = m.get(base);
    if (!c) return Response.json({ cuenta: null, nit: base });
    const info = (await cuentasInfo(auth, [c.id]).catch(() => new Map())).get(c.id);
    const kam = info?.kam ?? "";
    const [kamEmail, contactos] = await Promise.all([kam ? correoDeUsuario(auth, kam) : Promise.resolve(""), contactosDeCuenta(auth, c.id).catch(() => [])]);
    return Response.json({ nit: base, cuenta: { id: c.id, name: info?.name || c.name, kam, kamEmail, css: info?.css ?? "", segment: info?.segment ?? "", varias: c.varias,
      contactos: contactos.filter((x) => x.correo).map((x) => ({ nombre: x.nombre, correo: x.correo.toLowerCase() })) } });
  } catch (e) { return errorResponse(e); }
}

const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
/** Correo del usuario de Zoho CRM cuyo nombre coincide con el KAM de la cuenta. */
async function correoDeUsuario(auth: Parameters<typeof zohoApi>[0], nombre: string): Promise<string> {
  const n = norm(nombre);
  for (let page = 1; page <= 3; page++) {
    const d = await zohoApi<{ users?: { full_name?: string; email?: string }[]; info?: { more_records?: boolean } }>(auth, `/users?type=ActiveUsers&per_page=200&page=${page}`).catch(() => null);
    const u = (d?.users ?? []).find((x) => x.full_name && (norm(x.full_name) === n || norm(x.full_name).startsWith(n + " ") || n.startsWith(norm(x.full_name) + " ")));
    if (u?.email) return u.email.toLowerCase();
    if (!d?.info?.more_records) break;
  }
  return "";
}
