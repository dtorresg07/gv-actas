/**
 * Textos de seguimiento a partir del acta (lo que está en pantalla, con las ediciones):
 * correo para el cliente (Outlook), recordatorio corto para WhatsApp y aviso interno para Teams.
 * Cada uno sale en texto plano y en HTML (para pegar con formato).
 */
import type { Acta, Acuerdo } from "../types";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function longDate(dmy: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy);
  return m ? `${Number(m[1])} de ${MESES[Number(m[2]) - 1]} de ${m[3]}` : dmy;
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const firstName = (s: string) => s.trim().split(/\s+/)[0] ?? s;
/** "Tema: resumen" → [tema, resumen] */
const split = (t: string): [string, string] => { const i = t.indexOf(": "); return i > 0 && i <= 60 ? [t.slice(0, i), t.slice(i + 2)] : ["", t]; };
const abierto = (c: Acuerdo) => !c.estado || c.estado === "Pendiente" || c.estado === "En proceso" || c.estado === "Reagendado";
const fechaCorta = (f: string) => { const m = /^(\d{2})\/(\d{2})\/\d{4}$/.exec(f); return m ? `${m[1]}/${m[2]}` : f; };

export type Message = { subject?: string; text: string; html: string };

/* ---------- 1. Correo (Outlook) ---------- */
export function emailMessage(a: Acta, sender: { name: string }): Message {
  const fecha = longDate(a.fecha);
  const subject = `${a.tipo}: ${a.titulo} · ${fecha}`;
  const temas = a.temas.map((t) => t.texto);
  const acuerdos = (a.decisiones ?? []).map((t) => t.texto);
  const comp = a.acuerdos;

  const lines: string[] = [];
  lines.push(`Hola, equipo de ${a.cliente}:`, "");
  lines.push(`Gracias por su tiempo en la reunión del ${fecha}. Les compartimos el resumen y los compromisos que acordamos para seguir avanzando.`, "");
  if (a.objetivo) lines.push("OBJETIVO", a.objetivo, "");
  if (temas.length) { lines.push("TEMAS TRATADOS"); temas.forEach((t) => lines.push(`• ${t}`)); lines.push(""); }
  if (acuerdos.length) { lines.push("ACUERDOS"); acuerdos.forEach((t) => lines.push(`• ${t}`)); lines.push(""); }
  if (comp.length) {
    lines.push("COMPROMISOS Y PRÓXIMOS PASOS");
    comp.forEach((c, i) => lines.push(`${i + 1}. ${c.compromiso}\n   Responsable: ${c.responsable} | Fecha: ${c.fecha}`));
    lines.push("");
  }
  lines.push("Si algo no quedó como lo conversamos, respóndannos este correo y lo ajustamos.", "", "Saludos,", sender.name, "GeoVictoria");
  const text = lines.join("\n");

  const F = "font-family:Aptos,'Aptos Display',Calibri,Arial,sans-serif;font-size:12pt";
  const h = (t: string) => `<p style="margin:18pt 0 6pt;font-weight:700;color:#00aff2;${F};letter-spacing:.04em">${esc(t)}</p>`;
  const ul = (items: string[]) => `<ul style="margin:0;padding-left:20px;${F}">${items.map((t) => { const [k, v] = split(t); return `<li style="margin:0 0 4px;${F}">${k ? `<b>${esc(k)}:</b> ` : ""}${esc(v)}</li>`; }).join("")}</ul>`;
  const td = `style="border:1px solid #d0d5dd;padding:6px 10px;vertical-align:top;${F};color:#333333"`;
  const th = `style="border:1px solid #00aff2;padding:6px 10px;background:#00aff2;color:#ffffff;text-align:left;font-weight:700;${F}"`;
  const html = `<div style="${F};color:#333333;line-height:1.45">
<p style="${F}">Hola, equipo de ${esc(a.cliente)}:</p>
<p style="${F}">Gracias por su tiempo en la reunión del ${esc(fecha)}. Les compartimos el resumen y los compromisos que acordamos para seguir avanzando.</p>
${a.objetivo ? `${h("OBJETIVO")}<p style="margin:0;${F}">${esc(a.objetivo)}</p>` : ""}
${temas.length ? h("TEMAS TRATADOS") + ul(temas) : ""}
${acuerdos.length ? h("ACUERDOS") + ul(acuerdos) : ""}
${comp.length ? `${h("COMPROMISOS Y PRÓXIMOS PASOS")}<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;${F};min-width:480px"><tr><th ${th}>#</th><th ${th}>Compromiso</th><th ${th}>Responsable</th><th ${th}>Fecha</th></tr>${comp.map((c, i) => `<tr${i % 2 ? ' style="background:#f5fbfe"' : ""}><td ${td}>${i + 1}</td><td ${td}>${esc(c.compromiso)}</td><td ${td}>${esc(c.responsable)}</td><td ${td}>${esc(c.fecha)}</td></tr>`).join("")}</table>` : ""}
<p style="margin-top:18pt;${F}">Si algo no quedó como lo conversamos, respóndannos este correo y lo ajustamos.</p>
<p style="${F}">Saludos,<br>${esc(sender.name)}<br><b>GeoVictoria</b></p></div>`;
  return { subject, text, html };
}

/* ---------- 2. WhatsApp: solo lo pendiente ---------- */
export function whatsappMessage(a: Acta, sender: { name: string }): Message {
  const pend = a.acuerdos.filter(abierto);
  const lines: string[] = [];
  lines.push(`*Seguimiento · ${a.titulo}* (${fechaCorta(a.fecha)})`, "");
  if (!pend.length) {
    lines.push("¡Hola a todos! Les cuento que los compromisos de nuestra reunión ya están al día. ✅ Gracias por el apoyo.");
  } else {
    lines.push("¡Hola a todos! 👋 Les recuerdo lo que tenemos pendiente:", "");
    pend.forEach((c, i) => {
      lines.push(`${i + 1}. *${c.compromiso}*`);
      lines.push(`   👤 ${c.responsable} · 📅 ${c.fecha}${c.estado && c.estado !== "Pendiente" ? ` · ${c.estado}` : ""}`);
    });
    lines.push("", "Cualquier novedad, nos cuentan por aquí. ¡Gracias!");
  }
  lines.push(`— ${firstName(sender.name)}, GeoVictoria`);
  const text = lines.join("\n");
  const html = `<div>${text.split("\n").map((l) => esc(l).replace(/\*([^*]+)\*/g, "<b>$1</b>")).join("<br>")}</div>`;
  return { text, html };
}

/* ---------- 3. Teams: aviso interno ---------- */
export function teamsMessage(a: Acta, sender: { name: string }): Message {
  const comp = a.acuerdos;
  const hechos = comp.filter((c) => c.estado === "Realizado").length;
  const acuerdos = (a.decisiones ?? []).map((t) => t.texto);
  const proximo = comp.filter(abierto).map((c) => ({ c, d: /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(c.fecha) }))
    .filter((x) => x.d).sort((x, y) => new Date(+x.d![3], +x.d![2] - 1, +x.d![1]).getTime() - new Date(+y.d![3], +y.d![2] - 1, +y.d![1]).getTime())[0]?.c;

  const lines: string[] = [];
  lines.push(`Seguimiento ${a.cliente} · ${a.titulo} (${longDate(a.fecha)})`, "");
  lines.push(`Equipo, así quedamos con ${a.cliente}. Van ${hechos} de ${comp.length} compromisos realizados.`, "");
  if (acuerdos.length) { lines.push("Avances y acuerdos"); acuerdos.forEach((t) => lines.push(`• ${t}`)); lines.push(""); }
  if (comp.length) { lines.push("Compromisos"); comp.forEach((c) => lines.push(`• [${c.estado ?? "Pendiente"}] ${c.compromiso} — ${c.responsable} · ${c.fecha}`)); lines.push(""); }
  if (proximo) lines.push(`Próxima fecha: ${proximo.fecha} · ${proximo.compromiso} (${proximo.responsable})`, "");
  lines.push(`Si te toca alguno, actualiza su estado en el generador de actas. — ${firstName(sender.name)}`);
  const text = lines.join("\n");

  const color: Record<string, string> = { Pendiente: "#646464", "En proceso": "#00aff2", Realizado: "#1f7a3f", Reagendado: "#b7791f", Cancelado: "#b3261e" };
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px">
<p><b>Seguimiento ${esc(a.cliente)} · ${esc(a.titulo)}</b> (${esc(longDate(a.fecha))})</p>
<p>Equipo, así quedamos con ${esc(a.cliente)}. Van <b>${hechos} de ${comp.length}</b> compromisos realizados.</p>
${acuerdos.length ? `<p><b>Avances y acuerdos</b></p><ul>${acuerdos.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
${comp.length ? `<p><b>Compromisos</b></p><ul>${comp.map((c) => `<li><b style="color:${color[c.estado ?? "Pendiente"]}">[${esc(c.estado ?? "Pendiente")}]</b> ${esc(c.compromiso)} — ${esc(c.responsable)} · ${esc(c.fecha)}</li>`).join("")}</ul>` : ""}
${proximo ? `<p><b>Próxima fecha:</b> ${esc(proximo.fecha)} · ${esc(proximo.compromiso)} (${esc(proximo.responsable)})</p>` : ""}
<p>Si te toca alguno, actualiza su estado en el generador de actas. — ${esc(firstName(sender.name))}</p></div>`;
  return { text, html };
}

/* ---------- Enlaces para abrir cada app ---------- */
export function outlookWebUrl(m: Message, to: string[], cc: string[]): string {
  const q = new URLSearchParams({ subject: m.subject ?? "", body: m.text });
  if (to.length) q.set("to", to.join(";"));
  if (cc.length) q.set("cc", cc.join(";"));
  return `https://outlook.office.com/mail/deeplink/compose?${q.toString().replace(/\+/g, "%20")}`;
}
export function mailtoUrl(m: Message, to: string[], cc: string[]): string {
  const enc = encodeURIComponent;
  const parts = [`subject=${enc(m.subject ?? "")}`, `body=${enc(m.text)}`];
  if (cc.length) parts.unshift(`cc=${enc(cc.join(";"))}`);
  return `mailto:${to.map(enc).join(";")}?${parts.join("&")}`;
}
export const whatsappUrl = (m: Message) => `https://wa.me/?text=${encodeURIComponent(m.text)}`;
export function teamsUrl(m: Message, emails: string[]): string {
  const q = new URLSearchParams({ message: m.text });
  if (emails.length) q.set("users", emails.join(","));
  return `https://teams.microsoft.com/l/chat/0/0?${q.toString().replace(/\+/g, "%20")}`;
}
