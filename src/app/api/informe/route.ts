import { z } from "zod";
import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { createFollowUpTask, teamAuth, type CrmResult } from "@/lib/integrations/zoho";
import { perUserMode, userAuth } from "@/lib/zoho/connection";
import { puedeActualizar } from "@/lib/colaboradores";
import { analyticsActivo, buscarVistas, diagnosticoAnalytics, normEmpresa } from "@/lib/analytics";
import { datosInforme, indicadores } from "@/lib/informe";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const Body = z.object({
  empresas: z.array(z.object({ id: z.string().regex(/^\d{5,25}$/), name: z.string().trim().min(1).max(200) })).min(1).max(10),
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  registrar: z.boolean().default(true),
});

/** Estado de la conexión con Zoho Analytics. */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const u = new URL(req.url);
    if (u.searchParams.get("vistas") !== null && puedeActualizar(user.email)) return Response.json(await buscarVistas(u.searchParams.get("vistas") ?? ""));
    if (u.searchParams.get("diag") && puedeActualizar(user.email)) return Response.json(await diagnosticoAnalytics(u.searchParams.get("empresa") ?? undefined, u.searchParams.get("mes") ?? undefined));
    return Response.json({ analytics: !!(await analyticsActivo()), puedeActivar: puedeActualizar(user.email) });
  } catch (e) { return errorResponse(e); }
}

/** Genera los datos del informe y, si lo crea Daniela, Clara o Lizeth, lo registra en CSS Tareas como gestión de acompañamiento. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) throw new HttpError(400, "Elige al menos una empresa y el mes.");
    const { empresas, mes, registrar } = p.data;
    const datos = await datosInforme(empresas.map((e) => e.name), mes);
    const [y, m] = mes.split("-").map(Number);
    const mesTxt = `${MESES[m - 1]} ${y}`;
    const registros: (CrmResult & { empresa: string })[] = [];
    if (registrar && puedeActualizar(user.email) && datos.tickets.length) {
      const auth = perUserMode() ? await userAuth(user.email) : await teamAuth();
      for (const e of empresas) {
        const tks = datos.tickets.filter((t) => normEmpresa(t.empresa) === normEmpresa(e.name));
        if (!tks.length) continue;
        const k = indicadores(tks);
        const r = await createFollowUpTask(auth, {
          meetingId: `informe-${e.id}-${mes}`, account: e, meetingIso: new Date().toISOString(), generadoPor: user.name, ownerEmail: user.email,
          nombre: `Gestión de acompañamiento ${e.name} · Informe de gestión ${mesTxt}`, tipoContacto: "Email",
          comentarios: `Informe de gestión de soporte · ${mesTxt}\n${k.total} tickets · SLA primera respuesta ${k.cumple} de ${k.conSla} · cerrados ${k.cerrados} / abiertos ${k.abiertos} · encuestas CSAT ${k.encuestas} · escalados ${k.escalados}.\nGenerado por ${user.name} desde el Informe de Gestión Cuentas.`,
        }).catch((err) => ({ externalId: "", status: "error" as const, detalle: (err as Error).message }));
        registros.push({ ...r, empresa: e.name });
      }
    }
    return Response.json({ ...datos, registros }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof Error && e.name === "AnalyticsNotConnected") return Response.json({ error: "Zoho Analytics no está conectado a la app.", code: "analytics_not_connected", activar: "/api/informe/activar" }, { status: 409 });
    if (e instanceof Error && e.name === "ZohoNotConnected") return Response.json({ error: "Conecta tu Zoho CRM.", code: "zoho_not_connected" }, { status: 409 });
    if (e instanceof Error && e.name === "AnalyticsError") { console.error(e); return Response.json({ error: `No pudimos leer Zoho Analytics. ${e.message}` }, { status: 502 }); }
    console.error("informe", e);
    return Response.json({ error: `No pudimos generar el informe: ${e instanceof Error ? e.message.slice(0, 300) : "error desconocido"}` }, { status: 500 });
  }
}
