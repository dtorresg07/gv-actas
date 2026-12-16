import { z } from "zod";
import { errorResponse } from "@/lib/auth";
import { authActualizador } from "@/lib/actualizador/auth";
import { candidatosDuplicado, contactosPorCorreo, resolverCuenta, type ContactoCRM, type CuentaMatch } from "@/lib/actualizador/zoho";
import { buscarDuplicado, digitos, norm, textoPor } from "@/lib/actualizador/columnas";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const Fila = z.object({
  fila: z.number().int(), razon: z.string().max(200), nit: z.string().max(30).default(""),
  nombre: z.string().max(160), correo: z.string().max(160), telefono: z.string().max(40), cargo: z.string().max(120).default(""),
});
const Body = z.object({ filas: z.array(Fila).min(1).max(40) });

export type Analisis = {
  fila: number; cuentas: CuentaMatch[]; cuentaId: string | null; existente: ContactoCRM | null;
  accion: "crear" | "actualizar" | "omitir"; motivo: string;
};

/** Revisa un lote de filas contra Zoho: qué cuenta corresponde y si el contacto ya existe. No escribe nada. */
export async function POST(req: Request) {
  try {
    const { auth } = await authActualizador(false, true);
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) return Response.json({ error: "Datos del archivo inválidos." }, { status: 400 });
    const filas = p.data.filas;
    const cache = new Map<string, CuentaMatch[]>();
    for (const f of filas) {
      const k = norm(f.razon) + "|" + f.nit;
      if (!cache.has(k)) cache.set(k, await resolverCuenta(auth, f.razon, f.nit));
    }
    const porCorreo = await contactosPorCorreo(auth, filas.map((f) => f.correo));
    const cacheCon = { cuentas: new Map<string, ContactoCRM[]>(), correos: porCorreo };
    const out: Analisis[] = [];
    for (const f of filas) {
      const cuentas = cache.get(norm(f.razon) + "|" + f.nit) ?? [];
      const ids = cuentas.map((c) => c.id);
      // Un contacto ya existe si coincide el correo, el teléfono o el nombre (en la cuenta), o el correo o teléfono (en todo el CRM).
      const dup = buscarDuplicado(f, await candidatosDuplicado(auth, f, ids.slice(0, 5), cacheCon));
      const existente = dup?.contacto ?? null;
      let cuentaId: string | null = cuentas.length === 1 ? cuentas[0].id : null;
      let accion: Analisis["accion"] = "crear", motivo = "Contacto nuevo";
      if (!cuentas.length) { accion = "omitir"; motivo = "No encontramos la cuenta en Zoho CRM"; }
      else if (cuentas.length > 1) motivo = "Hay varias cuentas posibles: elige la correcta";
      if (dup && existente) {
        const enCuenta = !!existente.cuentaId && ids.includes(existente.cuentaId);
        const igual = norm(existente.nombre) === norm(f.nombre) && digitos(existente.telefono) === digitos(f.telefono) && (!f.correo || existente.correo.toLowerCase() === f.correo.toLowerCase());
        const por = textoPor(dup.por);
        if (enCuenta) cuentaId = existente.cuentaId!;
        if (!enCuenta) { accion = "omitir"; motivo = `Ya está registrado${existente.cuenta ? ` en ${existente.cuenta}` : ""} (coincide ${por}). No se duplica.`; }
        else if (igual) { accion = "omitir"; motivo = "Ya está registrado con los mismos datos. No se duplica."; }
        else { accion = "actualizar"; motivo = `Ya existe (coincide ${por}): se actualizan sus datos en vez de crear otro.`; }
      }
      out.push({ fila: f.fila, cuentas, cuentaId, existente, accion, motivo });
    }
    return Response.json({ resultados: out });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: e.message, code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
