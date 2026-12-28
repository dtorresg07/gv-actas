/** Informe de relojes editable (lo que se exporta a Word y PDF). */
export type Columna = { k: string; label: string; on: boolean };
export type InformeRelojes = {
  titulo: string; empresa: string; detalle: string; fecha: string;
  intro: string; hallazgos: string; recomendaciones: string; cierre: string;
  kpis: { label: string; valor: string }[];
  columnas: Columna[]; filas: Record<string, string>[];
};
export const COLUMNAS: Columna[] = [
  { k: "n", label: "N.º", on: true }, { k: "serie", label: "Número de serie", on: true }, { k: "nombre", label: "Nombre del reloj", on: true },
  { k: "modelo", label: "Modelo", on: true }, { k: "tipo", label: "Conexión", on: true }, { k: "ultima", label: "Última conexión", on: true },
  { k: "dias", label: "Días sin conexión", on: true }, { k: "estado", label: "Estado", on: true }, { k: "grupos", label: "Grupos habilitados", on: true },
  { k: "direccion", label: "Dirección", on: false }, { k: "facial", label: "Facial", on: false }, { k: "acceso", label: "Acceso", on: false },
  { k: "firmware", label: "Versión firmware", on: false }, { k: "razon", label: "Razón social", on: false },
];
