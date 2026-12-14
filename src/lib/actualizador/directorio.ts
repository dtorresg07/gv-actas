/**
 * Directorio de administradores: historial de todos los contactos cargados desde Excel
 * con el Actualizador (nuevos, actualizados, sin cambios y con novedad).
 * Un documento por contacto en el hash "directorio:contactos" y un resumen por carga en "directorio:cargas".
 */
import { store } from "@/lib/store";
import { norm } from "./columnas";

export type EstadoDir = "Nuevo" | "Actualizado" | "Sin cambios" | "Con novedad";
export type Evento = { at: string; por: string; archivo: string; estado: EstadoDir; detalle: string; fila: number };
export type ContactoDir = {
  key: string; nombre: string; correo: string; telefono: string; cargo: string;
  razon: string; nit: string; cuentaId: string | null; cuenta: string; contactoId: string | null;
  estado: EstadoDir; detalle: string; actualizadoAt: string; actualizadoPor: string; archivo: string; gvId?: string;
  historial: Evento[];
};
export type Carga = { id: string; at: string; por: string; archivo: string; total: number; nuevos: number; actualizados: number; sinCambios: number; novedades: number };

export type RegistroFila = {
  fila: number; nombre: string; correo: string; telefono: string; cargo: string; razon: string; nit: string;
  cuentaId: string | null; cuenta: string; contactoId: string | null; estado: EstadoDir; detalle: string; gvId?: string;
};

const H = "directorio:contactos";
const L = "directorio:cargas";
const dig = (s: string) => s.replace(/\D/g, "").slice(-10);

/** Identidad estable del contacto: su id en Zoho, o su correo, o teléfono/nombre dentro de la empresa. */
export function claveContacto(f: Pick<RegistroFila, "contactoId" | "correo" | "telefono" | "nombre" | "razon" | "cuentaId">): string {
  if (f.contactoId) return `z:${f.contactoId}`;
  if (f.correo) return `e:${f.correo.trim().toLowerCase()}`;
  const emp = f.cuentaId ?? norm(f.razon);
  if (dig(f.telefono).length >= 7) return `t:${emp}:${dig(f.telefono)}`;
  return `n:${emp}:${norm(f.nombre)}`;
}

export async function registrarCarga(por: string, archivo: string, cargaId: string, filas: RegistroFila[]) {
  const at = new Date().toISOString();
  const keys = filas.map(claveContacto);
  const actuales = await store.hgetallJSON<ContactoDir>(H);
  // Un correo que ya tiene id de Zoho guardado queda en el mismo registro.
  const porCorreo = new Map(Object.values(actuales).filter((c) => c.correo).map((c) => [c.correo.toLowerCase(), c.key]));
  const cambios: Record<string, ContactoDir> = {};
  filas.forEach((f, i) => {
    let k = keys[i];
    if (!actuales[k] && !cambios[k] && f.correo && porCorreo.has(f.correo.toLowerCase())) k = porCorreo.get(f.correo.toLowerCase())!;
    const prev = cambios[k] ?? actuales[k];
    const ev: Evento = { at, por, archivo, estado: f.estado, detalle: f.detalle.slice(0, 300), fila: f.fila };
    const historial = [ev, ...(prev?.historial ?? []).filter((x) => !(x.at === at && x.fila === f.fila))].slice(0, 30);
    cambios[k] = {
      key: k, nombre: f.nombre || prev?.nombre || "", correo: f.correo || prev?.correo || "", telefono: f.telefono || prev?.telefono || "",
      cargo: f.cargo || prev?.cargo || "", razon: f.razon || prev?.razon || "", nit: f.nit || prev?.nit || "",
      cuentaId: f.cuentaId ?? prev?.cuentaId ?? null, cuenta: f.cuenta || prev?.cuenta || "", contactoId: f.contactoId ?? prev?.contactoId ?? null,
      gvId: f.gvId || prev?.gvId,
      estado: f.estado, detalle: f.detalle.slice(0, 300), actualizadoAt: at, actualizadoPor: por, archivo, historial,
    };
  });
  await store.hsetJSON(H, cambios);
  const carga: Carga = {
    id: cargaId, at, por, archivo, total: filas.length,
    nuevos: filas.filter((f) => f.estado === "Nuevo").length, actualizados: filas.filter((f) => f.estado === "Actualizado").length,
    sinCambios: filas.filter((f) => f.estado === "Sin cambios").length, novedades: filas.filter((f) => f.estado === "Con novedad").length,
  };
  // Una carga puede llegar en varios lotes: se suman bajo el mismo id.
  const cargas = await store.hgetallJSON<Carga>(L);
  const previa = cargas[cargaId];
  await store.hsetJSON(L, { [cargaId]: previa ? { ...previa, total: previa.total + carga.total, nuevos: previa.nuevos + carga.nuevos, actualizados: previa.actualizados + carga.actualizados, sinCambios: previa.sinCambios + carga.sinCambios, novedades: previa.novedades + carga.novedades } : carga });
  return carga;
}

export async function leerDirectorio() {
  const [contactos, cargas] = await Promise.all([store.hgetallJSON<ContactoDir>(H), store.hgetallJSON<Carga>(L)]);
  return {
    contactos: Object.values(contactos).sort((a, b) => b.actualizadoAt.localeCompare(a.actualizadoAt)),
    cargas: Object.values(cargas).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100),
  };
}
