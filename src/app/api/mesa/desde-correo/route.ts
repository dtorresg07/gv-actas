import { z } from "zod";
import { requireUser, errorResponse, HttpError } from "@/lib/auth";
import { aiJSON, ocultarDatos } from "@/lib/ai";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const Body = z.object({
  correo: z.string().trim().min(20, "Pega el correo completo.").max(30000).transform((s) => s.slice(0, 20000)),
  tipos: z.array(z.string().max(80)).max(30).default([]),
  situaciones: z.array(z.string().max(120)).max(30).default([]),
});

type Salida = { asunto?: string; descripcion?: string; tipo?: string; situacion?: string; empresa?: string; nit?: string; contactoNombre?: string; contactoCorreo?: string; contactoTelefono?: string; faltantes?: string[] };

/** Mesa de solicitudes: arma una «Solicitud de revisión» a partir de un correo del cliente (pegado o cargado). */
export async function POST(req: Request) {
  try {
    await requireUser();
    const p = Body.safeParse(await req.json().catch(() => null));
    if (!p.success) throw new HttpError(400, p.error.issues[0]?.message ?? "Datos inválidos");
    const { correo, tipos, situaciones } = p.data;
    const oculto = ocultarDatos(correo);
    const { data } = await aiJSON<Salida>({
      system: `Eres parte del equipo Customer Success de GeoVictoria (plataforma de control de asistencia). Lees un correo de un cliente y preparas una "Solicitud de revisión" para la mesa interna.
- No inventes datos: si algo no está en el correo, déjalo vacío.
- "asunto": título corto (máx. 90 caracteres) que diga el problema o lo que pide el cliente.
- "descripcion": resumen claro y ordenado en 3 a 6 frases: qué pasa o qué pide, desde cuándo, a quién afecta, qué intentó y qué espera. No copies el correo; ignora firmas, saludos y avisos legales.
- "tipo" y "situacion": elige SOLO de las listas dadas; vacío si ninguna encaja.
- Empresa, NIT y datos del contacto que escribe, si aparecen. Los marcadores [CORREO_n] y [NUMERO_n] son datos reales ocultos: cópialos tal cual.
- "faltantes": datos importantes que no vienen en el correo (máx. 3).`,
      tool: { name: "solicitud", description: "Solicitud de revisión armada desde el correo", schema: { type: "object", properties: {
        asunto: { type: "string" }, descripcion: { type: "string" },
        tipo: { type: "string", enum: [...tipos, ""] }, situacion: { type: "string", enum: [...situaciones, ""] },
        empresa: { type: "string" }, nit: { type: "string" }, contactoNombre: { type: "string" }, contactoCorreo: { type: "string" }, contactoTelefono: { type: "string" },
        faltantes: { type: "array", items: { type: "string" } },
      }, required: ["asunto", "descripcion"] } },
      user: `Tipos de revisión posibles: ${tipos.join(" | ") || "(ninguno)"}\nSituaciones posibles: ${situaciones.join(" | ") || "(ninguna)"}\n\nCorreo del cliente:\n"""\n${oculto.texto}\n"""`,
      maxTokens: 1500,
    }, req);
    const r = (v: unknown) => (typeof v === "string" ? oculto.restaurar(v).trim() : "");
    return Response.json({
      asunto: r(data.asunto).slice(0, 140), descripcion: r(data.descripcion), tipo: tipos.includes(String(data.tipo)) ? data.tipo : "",
      situacion: situaciones.includes(String(data.situacion)) ? data.situacion : "", empresa: r(data.empresa), nit: r(data.nit).replace(/[^\d-]/g, ""),
      contactoNombre: r(data.contactoNombre), contactoCorreo: r(data.contactoCorreo), contactoTelefono: r(data.contactoTelefono),
      faltantes: Array.isArray(data.faltantes) ? data.faltantes.filter((x) => typeof x === "string").slice(0, 3).map(r) : [],
    });
  } catch (e) { return errorResponse(e); }
}
