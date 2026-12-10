import { zohoApi, type ZohoAuth } from "@/lib/integrations/zoho";

/**
 * Solicitudes de la Mesa de solicitudes de una empresa. La Mesa las guarda en CSS Tareas
 * (Comentarios empieza por "MESAGV") con los datos completos en la nota "MESAGV-DATOS".
 */
const TMOD = "Tareas_Customer_Success";
const NOTE_T = "MESAGV-DATOS";
const EST: Record<string, string> = { Pendiente: "abierto", Agendado: "abierto", Reagendado: "abierto", "En proceso": "en_progreso", Realizado: "resuelto", Cancelado: "cerrado" };

export type SolicitudMesa = {
  code: string; modo: "sesion" | "apoyo"; asunto: string; tipo: string; prioridad: string; estado: string;
  createdAt: number; solicitante: string; css: string; contacto: string; sesion: string | null; slaHoras: number | null;
  resueltaAt: number | null; tareaId: string; descripcion: string;
};
type Rec = { id: string; Comentarios?: string; Name?: string; Created_Time?: string; Estado_de_Reuni_n?: string; CSS_Responsable?: string };
type D = Record<string, unknown>;

const str = (v: unknown) => (v == null ? "" : String(v));
function deComentarios(x: Rec): D | null {
  const c = str(x.Comentarios), g = (re: RegExp) => (c.match(re)?.[1] ?? "").trim();
  const code = g(/Ref:\s*([A-Z]{2}-\d{6}-[A-Z0-9]{3})/);
  if (!code) return null;
  const sol = c.match(/Solicitado por:\s*([^<\n]+?)\s*</);
  const ct = c.match(/Contacto:\s*([^·\n]+)/);
  return {
    code, modo: /Sesión agendada/.test(c) ? "sesion" : "apoyo", tipo: g(/Tipo:\s*([^·\n]+)/), prioridad: g(/Prioridad:\s*(Alta|Media|Baja)/),
    asunto: g(/Asunto:\s*([^\n]+)/) || x.Name, agenda: /Sesión agendada/.test(c) ? { start_time: g(/Sesión:\s*([^·\n]+)/) } : null,
    solicitante: sol ? { nombre: sol[1].trim() } : null, contacto: ct ? { name: ct[1].trim() } : null,
    slaHoras: parseFloat(g(/SLA:\s*([\d,.]+)\s*h/).replace(",", ".")) || null,
    descripcion: (c.split(/Observaciones:\n/)[1] ?? "").split(/\n\n/)[0].trim(),
  };
}

function resumen(x: Rec, d: D): SolicitudMesa {
  const o = (k: string) => (d[k] && typeof d[k] === "object" ? (d[k] as D) : {});
  const estadoCrm = x.Estado_de_Reuni_n ? EST[x.Estado_de_Reuni_n] : undefined;
  const agenda = o("agenda");
  return {
    code: str(d.code), modo: d.modo === "sesion" ? "sesion" : "apoyo", asunto: str(d.asunto || x.Name).slice(0, 200), tipo: str(d.tipo), prioridad: str(d.prioridad),
    estado: (d.estadoLocal ? str(d.estado) : estadoCrm) || str(d.estado) || "abierto",
    createdAt: Number(d.createdAt) || Date.parse(str(x.Created_Time)) || 0,
    solicitante: str(o("solicitante").nombre || o("solicitante").correo), css: str(o("css").nombre || x.CSS_Responsable),
    contacto: str(o("contacto").name), sesion: str(agenda.start_time) || null, slaHoras: Number(d.slaHoras) || null,
    resueltaAt: Number(d.resolvedAt || d.resueltaAt) || null, tareaId: x.id, descripcion: str(d.descripcion).slice(0, 400),
  };
}

export async function solicitudesDeEmpresa(auth: ZohoAuth, crmId: string): Promise<SolicitudMesa[]> {
  const recs: Rec[] = [];
  const crit = `((Comentarios:starts_with:MESAGV)and(Nombre_Empresa:equals:${crmId}))`;
  for (let page = 1; page <= 5; page++) {
    const r = await zohoApi<{ data?: Rec[]; info?: { more_records?: boolean } }>(auth, `/${TMOD}/search?criteria=${encodeURIComponent(crit)}&fields=Comentarios,Name,Created_Time,Estado_de_Reuni_n,CSS_Responsable&per_page=200&page=${page}`).catch(() => null);
    recs.push(...(r?.data ?? []));
    if (!r?.info?.more_records) break;
  }
  const out: SolicitudMesa[] = [];
  for (let i = 0; i < recs.length; i += 6) {
    const lote = recs.slice(i, i + 6);
    const notas = await Promise.all(lote.map((x) => zohoApi<{ data?: { Note_Title?: string; Note_Content?: string }[] }>(auth, `/${TMOD}/${x.id}/Notes?fields=Note_Title,Note_Content&per_page=50`).catch(() => null)));
    lote.forEach((x, k) => {
      let d: D | null = null;
      const n = (notas[k]?.data ?? []).find((y) => y.Note_Title === NOTE_T);
      if (n?.Note_Content) { try { d = JSON.parse(n.Note_Content); } catch { d = null; } }
      d = d && d.code ? d : deComentarios(x);
      if (d?.code) out.push(resumen(x, d));
    });
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}
