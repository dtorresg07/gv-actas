/** Avatares animados de la familia del robot de GeoVictoria (ilustraciones propias). */
export type AvatarId = "geo" | "vicky" | "leo" | "sofi" | "max" | "luna" | "tomas" | "ana" | "bruno" | "mia";
type Rasgos = {
  nombre: string; acento: string; pantalla: [string, string]; ojos: string;
  lentes?: "redondos" | "cuadrados"; mono?: string; pestanas?: boolean; audifonos?: boolean; gorra?: string;
  flequillo?: string; bigote?: boolean; diadema?: string; aretes?: string; flores?: boolean;
};
export const AVATARES: Record<AvatarId, Rasgos> = {
  geo: { nombre: "Geo", acento: "#00aff2", pantalla: ["#0a2540", "#123a5e"], ojos: "#3fd3ff" },
  vicky: { nombre: "Vicky", acento: "#ff7eb3", pantalla: ["#2b1240", "#4a1f63"], ojos: "#ff9fd0", mono: "#ff4f9a", pestanas: true },
  leo: { nombre: "Leo", acento: "#ffbb00", pantalla: ["#0a2540", "#173f66"], ojos: "#3fd3ff", lentes: "redondos" },
  sofi: { nombre: "Sofi", acento: "#9b6bff", pantalla: ["#1d1446", "#33246e"], ojos: "#c3a6ff", lentes: "redondos", mono: "#8a4dff", pestanas: true },
  max: { nombre: "Max", acento: "#22c55e", pantalla: ["#0b2a1e", "#145239"], ojos: "#5cf0a1", audifonos: true },
  luna: { nombre: "Luna", acento: "#ff7a59", pantalla: ["#2e1420", "#522233"], ojos: "#ffb199", flequillo: "#ff7a59", pestanas: true, aretes: "#ffbb00" },
  tomas: { nombre: "Tomás", acento: "#00aff2", pantalla: ["#0a2540", "#123a5e"], ojos: "#3fd3ff", gorra: "#0b88c2" },
  ana: { nombre: "Ana", acento: "#14b8a6", pantalla: ["#0b2a2a", "#124747"], ojos: "#6ef0e0", lentes: "cuadrados", pestanas: true, flores: true },
  bruno: { nombre: "Bruno", acento: "#f59e0b", pantalla: ["#2a1a05", "#4d300a"], ojos: "#ffd166", bigote: true, lentes: "cuadrados" },
  mia: { nombre: "Mía", acento: "#ffbb00", pantalla: ["#22183f", "#3b2a6b"], ojos: "#ffe07a", diadema: "#ffbb00", pestanas: true },
};
export const LISTA_AVATARES = Object.keys(AVATARES) as AvatarId[];
export const esAvatar = (x: unknown): x is AvatarId => typeof x === "string" && x in AVATARES;

