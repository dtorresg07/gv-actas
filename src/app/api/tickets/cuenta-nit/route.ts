import { errorResponse, HttpError } from "@/lib/auth";
import { authActualizador } from "@/lib/actualizador/auth";
import { cuentasPorNits, nitBase } from "@/lib/actualizador/zoho";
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
    return Response.json({ nit: base, cuenta: { id: c.id, name: info?.name || c.name, kam: info?.kam ?? "", css: info?.css ?? "", segment: info?.segment ?? "", varias: c.varias } });
  } catch (e) { return errorResponse(e); }
}
