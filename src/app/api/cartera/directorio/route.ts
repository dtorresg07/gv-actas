import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { storeReady } from "@/lib/store";
import { leerDirectorio } from "@/lib/actualizador/directorio";
import { nitBase } from "@/lib/actualizador/zoho";

export const dynamic = "force-dynamic";

/** Contactos del Directorio de administradores de una cuenta (por su id de Zoho CRM o su NIT), para Cartera CS. */
export async function GET(req: Request) {
  try {
    await requireUser();
    if (!storeReady()) return Response.json({ contactos: [] });
    const u = new URL(req.url);
    const crmId = u.searchParams.get("crmId") ?? "";
    const nit = nitBase(u.searchParams.get("nit") ?? "");
    const todos = u.searchParams.get("todos") === "1";
    const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[.,]/g, "").replace(/\b(S ?A ?S|SAS|S ?A|LTDA|SPA)\b/g, " ").replace(/[^A-Z0-9]+/g, " ").trim();
    const nombres = new Set(u.searchParams.getAll("nombre").map(norm).filter((x) => x.length >= 4));
    if (!todos && !crmId && nit.length < 6 && !nombres.size) throw new HttpError(400, "Falta la cuenta.");
    const dir = await leerDirectorio();
    const contactos = dir.contactos
      .filter((c) => todos ? !!(c.cuentaId || c.nit || c.razon || c.cuenta) : (crmId && c.cuentaId === crmId) || (nit.length >= 6 && nitBase(c.nit) === nit) || (nombres.size > 0 && [c.razon, c.cuenta].some((x) => x && nombres.has(norm(x)))))
      .filter((c) => c.nombre || c.correo)
      .map((c) => ({ key: c.key, crmId: c.contactoId ?? "", name: c.nombre, email: c.correo, phone: c.telefono, cargo: c.cargo, rol: c.cargo, estado: c.estado, actualizadoAt: c.actualizadoAt, cuentaId: c.cuentaId ?? "", nit: nitBase(c.nit), razon: norm(c.razon || ""), cuenta: norm(c.cuenta || "") }));
    return Response.json({ contactos }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return errorResponse(e); }
}
