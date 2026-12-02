/**
 * Frases para la tarjeta de bienvenida: cercanas, cálidas y pensadas para las gestiones del día.
 * Cambian en cada ingreso y no se repiten hasta haber mostrado muchas otras.
 */
export const PHRASES = [
  "Hoy tus clientes tienen suerte: les toca alguien que de verdad escucha.",
  "Que cada reunión de hoy deje a alguien más tranquilo que cuando empezó.",
  "Paso a paso, gestión a gestión: hoy también vas a dejar huella.",
  "Tu forma de acompañar hace que lo difícil se vea posible. ¡A darle!",
  "Un compromiso cumplido vale más que mil promesas. Hoy vas por varios.",
  "Respira, organiza y avanza: el día es tuyo.",
  "Detrás de cada cliente feliz hay alguien como tú poniendo el corazón.",
  "Hoy no tienes que hacerlo todo, solo lo importante y con cariño.",
  "Lo que haces hoy le facilita el día a muchas personas. Gracias por eso.",
  "Que tus gestiones de hoy fluyan tan bien como un café recién hecho.",
  "Cada llamada es una oportunidad de alegrarle el día a alguien.",
  "Tu energía se contagia: compártela en cada reunión.",
  "Hoy es un gran día para cerrar pendientes y abrir sonrisas.",
  "Escuchar con calma también es avanzar. Tú lo haces muy bien.",
  "Cuando acompañas con claridad, el cliente siente que no está solo.",
  "Pequeñas acciones bien hechas construyen grandes relaciones.",
  "Que hoy cada acta salga clara, cada acuerdo firme y cada cliente contento.",
  "Tu equipo cuenta contigo, y tú cuentas con tu equipo. #YoTeAyudo",
  "Hoy celebra cada avance, por pequeño que parezca.",
  "Eres de las personas que convierten problemas en planes. ¡Vamos!",
  "La confianza se construye así: un seguimiento a la vez.",
  "Hoy tus palabras pueden ser la tranquilidad que alguien necesita.",
  "Organiza tus prioridades y deja que el resto encuentre su lugar.",
  "Ayudar bien es un arte, y tú lo practicas todos los días.",
  "Que tu día tenga más soluciones que preguntas.",
  "Cada cliente que acompañas es una historia que mejora gracias a ti.",
  "Hoy vas a hacer que lo complejo se vea sencillo. Es tu superpoder.",
  "Un buen seguimiento es una forma de decir: me importas.",
  "Avanza con calma y con constancia: así se llega lejos.",
  "Tu sonrisa también se nota en los correos. ¡Que se note hoy!",
  "Que hoy cada pendiente se vuelva un ✓ con nombre propio.",
  "Haces que la tecnología se sienta humana. Gracias por eso.",
  "Lo estás haciendo mejor de lo que crees. Sigue así.",
  "Hoy es buen día para escuchar, entender y resolver.",
  "Que el día te traiga buenas noticias y clientes agradecidos.",
  "Tu compromiso de hoy es la tranquilidad de alguien mañana.",
  "Empieza por lo que más importa y regálate una pausa a mitad del día.",
  "Cada reunión bien llevada es una semilla de confianza. Hoy siembras varias.",
  "Gracias por estar, por acompañar y por hacerlo con tanto cariño.",
  "Hoy vas a ser la respuesta que alguien estaba esperando.",
];

const BY_DAY: Record<number, string[]> = {
  1: ["Lunes de nuevos comienzos: organiza tu semana y arranca con todo.", "Que este lunes tenga la energía de un gran inicio de semana."],
  2: ["Martes para avanzar firme: ya tienes el ritmo, ¡sigue así!"],
  3: ["Mitad de semana y vas muy bien. ¡Que este miércoles rinda!"],
  4: ["Jueves de cerrar pendientes: ya casi celebras la semana."],
  5: ["¡Viernes! Cierra la semana con broche de oro y date un aplauso.", "Viernes de buenas noticias: termina lo importante y disfruta lo logrado."],
};
const BY_TIME = {
  morning: ["Que esta mañana empiece con calma, café y buenas noticias.", "Buenos días para empezar con foco: lo primero, lo más importante."],
  afternoon: ["Una tarde productiva empieza con una pausa corta. Respira y sigue.", "La tarde también es para grandes avances. ¡Tú puedes!"],
  evening: ["Ya hiciste mucho hoy. Cierra lo urgente y descansa, te lo mereces."],
};

const RECENT_KEY = "gv-frases-recientes";
const readRecent = (): string[] => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[]; } catch { return []; } };
const writeRecent = (r: string[]) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify(r.slice(0, 25))); } catch { /* sin almacenamiento */ } };

/** Frase para hoy: mezcla las generales con algunas del día y la hora, evitando las últimas que viste. */
export function randomPhrase(exclude?: string, now = new Date()): string {
  const h = now.getHours();
  const extra = [...(BY_DAY[now.getDay()] ?? []), ...(h < 12 ? BY_TIME.morning : h < 18 ? BY_TIME.afternoon : BY_TIME.evening)];
  const all = [...PHRASES, ...extra];
  const recent = typeof window === "undefined" ? [] : readRecent();
  let pool = all.filter((p) => p !== exclude && !recent.includes(p));
  if (!pool.length) pool = all.filter((p) => p !== exclude);
  // Un poco más de probabilidad para las del día y la hora, para que se sientan del momento.
  const weighted = [...pool, ...pool.filter((p) => extra.includes(p))];
  const pick = weighted[Math.floor(Math.random() * weighted.length)];
  if (typeof window !== "undefined") writeRecent([pick, ...recent.filter((r) => r !== pick)]);
  return pick;
}
