/** Informe de relojes editable (lo que se exporta a Word y PDF). */
export type Columna = { k: string; label: string; on: boolean };
export type InformeRelojes = {
  titulo: string; empresa: string; detalle: string; fecha: string;
  intro: string; hallazgos: string; recomendaciones: string; cierre: string;
  kpis: { label: string; valor: string }[];
  /** Consolidado de equipos: en arriendo, sin arriendo y con SIM. */
  consolidado?: { label: string; valor: string }[];
  columnas: Columna[]; filas: Record<string, string>[];
};
export const COLUMNAS: Columna[] = [
  { k: "n", label: "N.º", on: true }, { k: "serie", label: "Número de serie", on: true }, { k: "nombre", label: "Nombre del reloj", on: true },
  { k: "facturacion", label: "Tipo de facturación", on: true }, { k: "sim", label: "SIM", on: true },
  { k: "modelo", label: "Modelo", on: true }, { k: "tipo", label: "Conexión", on: true }, { k: "ultima", label: "Última conexión", on: true },
  { k: "dias", label: "Días sin conexión", on: true }, { k: "estado", label: "Estado", on: true }, { k: "grupos", label: "Grupos habilitados", on: true },
  { k: "direccion", label: "Dirección", on: false }, { k: "facial", label: "Facial", on: false }, { k: "acceso", label: "Acceso", on: false },
  { k: "firmware", label: "Versión firmware", on: false }, { k: "razon", label: "Razón social", on: false },
];

/** Tipo de facturación según el nombre del reloj: si dice "arriendo", es arriendo. */
export const facturacionDe = (nombre: string) => (/arriendo/i.test(nombre) ? "Arriendo" : "—");
/** SIM en arriendo: el nombre del reloj dice "SIM" (como palabra, o SIMCARD). */
export const simDe = (nombre: string) => (/(^|[^a-z0-9áéíóúñ])sim(card|s)?([^a-z0-9áéíóúñ]|$)/i.test(nombre) ? "Sí" : "No");
