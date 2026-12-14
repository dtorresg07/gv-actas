import { z } from "zod";
import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { storeReady, StoreUnavailable } from "@/lib/store";
import { authActualizador } from "@/lib/actualizador/auth";
import { contactosPorCorreo, cuentasPorNits, nitBase } from "@/lib/actualizador/zoho";
import { registrarCarga, type RegistroFila } from "@/lib/actualizador/directorio";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const t = (n: number) => z.union([z.string(), z.number()]).nullable().optional().transform((v) => (v == null ? "" : String(v).trim().slice(0, n)));
const Fila = z.object({ fila: z.number().int(), gvId: t(20), empresa: t(200), nit: t(30), nombre: t(160), correo: t(160), telefono: t(40), cargo: t(120) });
const Body = z.object({ cargaId: z.string().regex(/^[A-Za-z0-9_-]{6,40}$/), archivo: z.string().max(200), filas: z.array(Fila).min(1).max(200) });

/**
 * Lista de administradores (ya actualizados en el CRM): busca la cuenta por NIT y el contacto por correo,
 * y los deja en el Directorio de administradores enlazados con Zoho CRM. No crea ni cambia nada en Zoho.
 */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (!storeReady()) throw new StoreUnavailable();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) throw new HttpError(400, "Datos inválidos.");
    const { auth } = await authActualizador(false);
    const filas = p.data.filas;
    const [cuentas, contactos] = await Promise.all([
      cuentasPorNits(auth, filas.map((f) => f.nit)),
      contactosPorCorreo(auth, filas.map((f) => f.correo).filter((c) => /@/.test(c))),
    ]);
    const registros: RegistroFila[] = filas.map((f) => {
      const cuenta = cuentas.get(nitBase(f.nit));
      const con = f.correo ? contactos.get(f.correo.toLowerCase()) : undefined;
      const enCuenta = !!cuenta && !!con && con.cuentaId === cuenta.id;
      let estado: RegistroFila["estado"]; let detalle: string;
      if (!f.nit) { estado = "Con novedad"; detalle = "La fila no tiene NIT."; }
      else if (!cuenta) { estado = "Con novedad"; detalle = `No encontramos el NIT ${nitBase(f.nit)} en Zoho CRM.`; }
      else if (!con) { estado = "Con novedad"; detalle = "La cuenta está en Zoho CRM, pero este correo no aparece como contacto."; }
      else if (!enCuenta) { estado = "Con novedad"; detalle = `El contacto está en Zoho CRM, pero asociado a ${con.cuenta ?? "otra cuenta"}.`; }
      else { estado = "Actualizado"; detalle = `Enlazado con Zoho CRM por NIT${cuenta.varias ? " (el NIT tiene varias cuentas; se tomó la que tiene CSS)" : ""}.`; }
      return {
        fila: f.fila, nombre: f.nombre, correo: f.correo.toLowerCase(), telefono: f.telefono, cargo: f.cargo, razon: f.empresa, nit: nitBase(f.nit),
        cuentaId: cuenta?.id ?? null, cuenta: cuenta?.name ?? "", contactoId: con?.id ?? null, estado, detalle, gvId: f.gvId || undefined,
      };
    });
    const carga = await registrarCarga(user.name || user.email, p.data.archivo, p.data.cargaId, registros);
    return Response.json({ ok: true, carga, resumen: { enlazados: registros.filter((r) => r.estado === "Actualizado").length, novedades: registros.filter((r) => r.estado === "Con novedad").length } });
  } catch (e) {
    if (e instanceof StoreUnavailable) return Response.json({ error: e.message }, { status: 503 });
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: "Conecta tu Zoho CRM para buscar las cuentas.", code: "zoho_not_connected" }, { status: 409 });
    return errorResponse(e);
  }
}
