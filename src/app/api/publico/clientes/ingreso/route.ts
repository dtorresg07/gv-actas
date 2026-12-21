import { z } from "zod";
import { buscarCuentaPorNit, soloDigitos } from "@/lib/clientes";
import { eventoSesionCliente, iniciarSesionCliente } from "@/lib/ingresos";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const ip = (req: Request) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "anon";
const t = (n: number) => z.string().trim().max(n).default("");

const Body = z.discriminatedUnion("accion", [
  // Cliente que entra por la Mesa con su NIT (sin pasar por el ingreso de cliente).
  z.object({ accion: z.literal("inicio"), nit: z.string().trim().min(5).max(25), nombre: t(120), correo: t(160), cargo: t(100), telefono: t(30), empresa: t(200) }),
  z.object({ accion: z.literal("mesa"), sid: z.string().max(60) }),
  z.object({ accion: z.literal("agendo"), sid: z.string().max(60), cuando: t(120), duracion: t(30) }),
]);

/** Registro de uso del módulo de clientes (para el control interno de Customer Success). */
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Datos inválidos." }, { status: 400 });
  const n = await store.incr(`rl:ingreso:${ip(req)}`, 600).catch(() => 0);
  if (n > 60) return Response.json({ error: "Demasiadas solicitudes." }, { status: 429 });
  const d = p.data;
  try {
    if (d.accion === "inicio") {
      const { cuentas } = await buscarCuentaPorNit(d.nit, new URL(req.url).origin);
      const c = cuentas.find((x) => x.name === d.empresa) ?? cuentas[0];
      if (!c) return Response.json({ error: "NIT no encontrado." }, { status: 404 });
      const sid = await iniciarSesionCliente({ via: "mesa", correo: d.correo.toLowerCase(), nombre: d.nombre, cargo: d.cargo, telefono: d.telefono, empresa: c.name, cuentaId: c.id ?? "", nit: soloDigitos(c.nit), css: c.css ?? "", kam: c.kam ?? "" });
      return Response.json({ sid });
    }
    const ok = d.accion === "mesa"
      ? await eventoSesionCliente(d.sid, { tipo: "mesa", detalle: "Abrió la agenda de su CSS" })
      : await eventoSesionCliente(d.sid, { tipo: "agendo", detalle: [d.cuando, d.duracion].filter(Boolean).join(" · ") }, { cuando: d.cuando, duracion: d.duracion });
    return Response.json({ ok });
  } catch (e) {
    console.error("Ingreso cliente:", e);
    return Response.json({ ok: false }, { status: 500 });
  }
}
