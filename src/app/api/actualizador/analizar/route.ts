import { z } from "zod";
import { errorResponse } from "@/lib/auth";
import { authActualizador } from "@/lib/actualizador/auth";
import { contactosDeCuenta, contactosPorCorreo, resolverCuenta, type ContactoCRM, type CuentaMatch } from "@/lib/actualizador/zoho";
import { norm } from "@/lib/actualizador/columnas";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const Fila = z.object({
  fila: z.number().int(), razon: z.string().max(200), nit: z.string().max(30).default(""),
  nombre: z.string().max(160), correo: z.string().max(160), telefono: z.string().max(40), cargo: z.string().max(120).default(""),
});
const Body = z.object({ filas: z.array(Fila).min(1).max(40) });
const dig = (s: string) => s.replace(/\D/g, "").slice(-10);

export type Analisis = {
  fila: number; cuentas: CuentaMatch[]; cuentaId: string | null; existente: ContactoCRM | null;
  accion: "crear" | "actualizar" | "omitir"; motivo: string;
};

/** Revisa un lote de filas contra Zoho: qué cuenta corresponde y si el contacto ya existe. No escribe nada. */
export async function POST(req: Request) {
  try {
    const { auth } = await authActualizador(false);
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) return Response.json({ error: "Datos del archivo inválidos." }, { status: 400 });
    const filas = p.data.filas;
    const cache = new Map<string, CuentaMatch[]>();
    for (const f of filas) {
      const k = norm(f.razon) + "|" + f.nit;
      if (!cache.has(k)) cache.set(k, await resolverCuenta(auth, f.razon, f.nit));
    }
    const porCorreo = await contactosPorCorreo(auth, filas.map((f) => f.correo));
    const deCuenta = new Map<string, ContactoCRM[]>();
    const out: Analisis[] = [];
    for (const f of filas) {
      const cuentas = cache.get(norm(f.razon) + "|" + f.nit) ?? [];
      const cuentaId = cuentas.length === 1 ? cuentas[0].id : null;
      let existente = f.correo ? porCorreo.get(f.correo.toLowerCase()) ?? null : null;
      if (!existente && !f.correo && cuentaId && dig(f.telefono).length >= 7) {
        if (!deCuenta.has(cuentaId)) deCuenta.set(cuentaId, await contactosDeCuenta(auth, cuentaId));
        existente = deCuenta.get(cuentaId)!.find((c) => dig(c.telefono) === dig(f.telefono)) ?? null;
      }
      let accion: Analisis["accion"] = "crear", motivo = "Contacto nuevo";
      if (!cuentas.length) { accion = "omitir"; motivo = "No encontramos la cuenta en Zoho CRM"; }
      else if (cuentas.length > 1) { accion = "crear"; motivo = "Hay varias cuentas posibles: elige la correcta"; }
      if (existente && cuentas.length) {
        const mismaCuenta = !existente.cuentaId || cuentas.some((c) => c.id === existente!.cuentaId);
        const igual = norm(existente.nombre) === norm(f.nombre) && dig(existente.telefono) === dig(f.telefono) && (!f.correo || existente.correo.toLowerCase() === f.correo.toLowerCase());
        if (mismaCuenta && igual) { accion = "omitir"; motivo = "Ya está igual en el CRM"; }
        else if (mismaCuenta) { accion = "actualizar"; motivo = "Ya existe: se actualizan sus datos"; }
        else { accion = "omitir"; motivo = `Ese correo ya es contacto de ${existente.cuenta ?? "otra cuenta"}`; }
      }
      out.push({ fila: f.fila, cuentas, cuentaId: cuentaId ?? (existente?.cuentaId && cuentas.some((c) => c.id === existente!.cuentaId) ? existente.cuentaId : null), existente, accion, motivo });
    }
    return Response.json({ resultados: out });
  } catch (e) {
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: e.message, code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
