import { z } from "zod";
import { buscarCuentaPorNit, guardarRegistro, soloDigitos } from "@/lib/clientes";
import { store } from "@/lib/store";
import { crearPase } from "@/lib/bookings";
import { iniciarSesionCliente } from "@/lib/ingresos";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({
  nit: z.string().trim().min(5).max(25),
  cuenta: z.object({ id: z.string().regex(/^\d{1,25}$/).nullable().optional(), name: z.string().trim().min(1).max(200) }),
  nombre: z.string().trim().min(3, "Escribe tu nombre completo.").max(120),
  correo: z.string().trim().toLowerCase().email("Revisa el correo.").max(160),
  cargo: z.string().trim().min(2, "Escribe tu cargo.").max(100),
  telefono: z.string().trim().max(30).refine((t) => soloDigitos(t).length >= 7 && soloDigitos(t).length <= 15, "Escribe un teléfono de 7 a 15 dígitos."),
});
const ip = (req: Request) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "anon";

/** Guarda los datos del solicitante y lo asocia a la cuenta de Zoho que coincide con su NIT. */
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: p.error.issues[0]?.message ?? "Revisa los datos." }, { status: 400 });
  const n = await store.incr(`rl:reg:${ip(req)}`, 3600).catch(() => 0);
  if (n > 10) return Response.json({ error: "Demasiados intentos. Intenta de nuevo más tarde." }, { status: 429 });
  const d = p.data;
  // La cuenta elegida debe ser una de las que corresponden a ese NIT (no se acepta una cuenta cualquiera).
  const { cuentas } = await buscarCuentaPorNit(d.nit, new URL(req.url).origin);
  const cuenta = cuentas.find((c) => (d.cuenta.id && c.id === d.cuenta.id) || (!d.cuenta.id && c.name === d.cuenta.name));
  if (!cuenta) return Response.json({ error: "Ese NIT no coincide con la empresa elegida. Búscala de nuevo." }, { status: 409 });
  const now = new Date().toISOString();
  const reg = await guardarRegistro({
    nit: cuenta.nit, cuenta, nombre: d.nombre, correo: d.correo, cargo: d.cargo, telefono: d.telefono.replace(/[^\d+ ()-]/g, ""),
    creado: now, actualizado: now, ip: ip(req),
  });
  console.log("Cliente registrado:", reg.cuenta.name, reg.cuenta.id ?? "(sin id)", reg.correo);
  const sid = await iniciarSesionCliente({ via: "login", correo: reg.correo, nombre: reg.nombre, cargo: reg.cargo, telefono: reg.telefono, empresa: cuenta.name, cuentaId: cuenta.id ?? "", nit: soloDigitos(cuenta.nit), css: cuenta.css ?? "", kam: cuenta.kam ?? "" }).catch(() => "");
  return Response.json({ ok: true, sid, empresa: cuenta.name, css: cuenta.css ?? null, nombre: reg.nombre.split(" ")[0], nit: cuenta.nit,
    pase: crearPase({ email: reg.correo, telefono: reg.telefono, empresa: cuenta.name }) });
}
