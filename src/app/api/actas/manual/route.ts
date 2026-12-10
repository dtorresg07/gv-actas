import crypto from "node:crypto";
import { z } from "zod";
import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { saveActa, actasDe, getActa, esManual } from "@/lib/actas";
import { storeReady } from "@/lib/store";
import { tituloActa } from "@/lib/acta/titulo";
import type { Acta, Acuerdo, Person } from "@/lib/types";

export const dynamic = "force-dynamic";

// Textos largos (por ejemplo, armados por la IA) se recortan al tamaño que acepta el acta en vez de rechazar.
const s = (n: number) => z.string().trim().transform((v) => v.slice(0, n));
const req = (n: number) => z.string().trim().min(1).transform((v) => v.slice(0, n));
const hasta = <T extends z.ZodTypeAny>(t: T, n: number) => z.array(t).transform((a) => a.slice(0, n));
const Persona = z.object({ nombre: req(120), rol: s(120).default(""), email: z.string().trim().toLowerCase().email().optional().or(z.literal("")).catch("") });
const Body = z.object({
  tipo: req(60),
  cuenta: z.object({ id: z.string().regex(/^\d{5,25}$/), name: req(200) }).nullable(),
  cliente: req(200),
  pais: s(60).default("Colombia"),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  horaInicio: z.string().regex(/^\d{2}:\d{2}$/).optional().or(z.literal("")),
  horaFin: z.string().regex(/^\d{2}:\d{2}$/).optional().or(z.literal("")),
  modalidad: z.enum(["Presencial", "Híbrida"]).default("Presencial"),
  lugar: req(240),
  objetivo: s(600).default(""),
  asistentesCliente: hasta(Persona, 60),
  asistentesGV: z.array(Persona).min(1).transform((a) => a.slice(0, 60)),
  temas: hasta(s(400), 20),
  decisiones: hasta(s(400), 20).default([]),
  compromisos: hasta(z.object({ compromiso: req(300), responsable: req(160), responsableEmail: z.string().email().optional().or(z.literal("")).catch(""), fecha: s(60).default("") }), 50),
  proximaReunion: s(60).default(""),
  proximosPasos: s(300).default(""),
});

const dmy = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; };
const isoFecha = (iso: string) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? dmy(iso) : iso);

/** Crea un acta de una reunión presencial (sin grabación en Samu) y la deja lista en el editor. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (!storeReady()) return Response.json({ error: "Falta conectar la base de datos de la app.", code: "store_unavailable" }, { status: 503 });
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) {
      const i = p.error.issues[0]; const campo = String(i?.path?.[0] ?? "");
      const nombres: Record<string, string> = { cliente: "el cliente", lugar: "la dirección o sede", fecha: "la fecha de la reunión", asistentesGV: "las personas de GeoVictoria", asistentesCliente: "los participantes del cliente", compromisos: "los compromisos", horaInicio: "la hora de inicio", horaFin: "la hora de fin" };
      throw new HttpError(400, `Revisa ${nombres[campo] ?? "el formulario"} e inténtalo de nuevo.`);
    }
    const b = p.data;
    const id = crypto.randomBytes(12).toString("hex");
    const cliente = b.cuenta?.name ?? b.cliente;
    const inicio = new Date(`${b.fecha}T${b.horaInicio || "09:00"}:00-05:00`);
    const fin = b.horaFin ? new Date(`${b.fecha}T${b.horaFin}:00-05:00`) : null;
    const dur = fin && fin > inicio ? Math.round((+fin - +inicio) / 60000) : null;
    const nota = "Registrado manualmente (reunión presencial)";
    const acuerdos: Acuerdo[] = b.compromisos.map((c, i) => ({
      id: `T${i + 1}`, compromiso: c.compromiso, responsable: c.responsable, ...(c.responsableEmail ? { responsableEmail: c.responsableEmail } : {}),
      fecha: isoFecha(c.fecha) || "Por definir", evidencia: nota, verificada: true, advertencias: [], estado: "Pendiente",
    }));
    const cierre = [b.proximosPasos, b.proximaReunion ? `Próxima reunión: ${isoFecha(b.proximaReunion)}` : ""].filter(Boolean).join(" · ");
    const acta: Acta = {
      meetingId: id, link: "", tipo: b.tipo, cliente, titulo: tituloActa(cliente), pais: b.pais, fecha: dmy(b.fecha),
      objetivo: b.objetivo, lugar: `${b.modalidad} · ${b.lugar}${b.horaInicio ? ` · ${b.horaInicio}${b.horaFin ? `–${b.horaFin}` : ""}` : ""}`,
      asistentesCliente: b.asistentesCliente.map((x) => ({ nombre: x.nombre, rol: x.rol })),
      asistentesGV: b.asistentesGV.map((x) => ({ nombre: x.nombre, rol: x.rol })),
      temas: b.temas.filter(Boolean).map((t) => ({ texto: t, evidencia: nota, verificada: true })),
      decisiones: b.decisiones.filter(Boolean).map((t) => ({ texto: t, evidencia: nota, verificada: true })),
      cierre, acuerdos, generadoPor: { nombre: user.name, email: user.email }, advertencias: [],
    };
    const people: Person[] = [
      ...b.asistentesGV.map((x) => ({ name: x.nombre, email: x.email || undefined, gv: true })),
      ...b.asistentesCliente.map((x) => ({ name: x.nombre, email: x.email || undefined, gv: false })),
    ];
    const meeting = {
      id, title: `Reunión presencial · ${cliente}`, date: inicio.toISOString(), durationMin: dur, host: user.name, callType: b.modalidad,
      link: "", emails: [...new Set([user.email.toLowerCase(), ...people.map((x) => x.email).filter((e): e is string => !!e)])],
      people, client: cliente, internal: false, country: b.pais, platformShort: "Presencial",
    };
    const g = await saveActa(acta, meeting, user, { nueva: true });
    return Response.json({ meetingId: id, ok: !!g, cuenta: b.cuenta });
  } catch (e) { return errorResponse(e); }
}

/** Actas manuales a las que esta persona tiene acceso (para listarlas en el inicio). */
export async function GET() {
  try {
    const user = await requireUser();
    const ids = [...(await actasDe(user.email))];
    const gs = await Promise.all(ids.slice(0, 300).map((i) => getActa(i)));
    const actas = gs.filter((g) => g && esManual(g)).map((g) => ({
      id: g!.acta.meetingId, titulo: g!.acta.titulo, cliente: g!.acta.cliente, fecha: g!.meeting.date, lugar: g!.acta.lugar ?? "",
      compromisos: g!.acta.acuerdos.length, generadaPor: g!.generadaPor, gestion: !!g!.gestion,
    })).sort((a, b) => b.fecha.localeCompare(a.fecha));
    return Response.json({ actas });
  } catch (e) { return errorResponse(e); }
}
