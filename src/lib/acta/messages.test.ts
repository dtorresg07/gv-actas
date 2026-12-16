import test from "node:test";
import assert from "node:assert/strict";
import { emailMessage, whatsappMessage, teamsMessage, outlookWebUrl } from "./messages.ts";

const acta = {
  meetingId: "a".repeat(24), link: "", tipo: "Acta de seguimiento", cliente: "Acme", titulo: "Turnos – Acme", pais: "Chile", fecha: "02/12/2026",
  objetivo: "Revisar la planificación de turnos.", asistentesCliente: [], asistentesGV: [], cierre: "",
  temas: [{ texto: "Turnos nocturnos: se revisó la planilla", evidencia: "", verificada: true }],
  decisiones: [{ texto: "Se probará primero en la planta sur", evidencia: "", verificada: true }],
  acuerdos: [
    { id: "A1", compromiso: "Enviar la planilla", responsable: "Lucía", fecha: "05/12/2026", evidencia: "", verificada: true, advertencias: [], estado: "Pendiente" as const },
    { id: "A2", compromiso: "Configurar grupos", responsable: "Pedro", fecha: "03/12/2026", evidencia: "", verificada: true, advertencias: [], estado: "Realizado" as const },
  ],
  generadoPor: { nombre: "Daniela Torres", email: "d@geovictoria.com" }, advertencias: [],
};
const me = { name: "Daniela Torres" };

test("correo: asunto, secciones y tabla", () => {
  const m = emailMessage(acta, me);
  assert.match(m.subject!, /Acta de seguimiento: Turnos – Acme · 2 de diciembre de 2026/);
  assert.match(m.text, /COMPROMISOS Y PRÓXIMOS PASOS\n1\. Enviar la planilla\n   Responsable: Lucía \| Fecha: 05\/12\/2026/);
  assert.match(m.html, /font-family:Aptos/);
  assert.match(m.html, /<table[^>]*>.*Compromiso.*Responsable.*Fecha/);
  assert.match(m.html, /<b>Turnos nocturnos:<\/b> se revisó la planilla/);
  assert.match(outlookWebUrl(m, ["c@acme.com"], []), /^https:\/\/outlook\.office\.com\/mail\/deeplink\/compose\?subject=.*to=c%40acme\.com/);
});

test("whatsapp: solo lo pendiente", () => {
  const t = whatsappMessage(acta, me).text;
  assert.match(t, /\*Enviar la planilla\*\n   👤 Lucía · 📅 05\/12\/2026/);
  assert.doesNotMatch(t, /Configurar grupos/);
});

test("teams: avance y próxima fecha", () => {
  const t = teamsMessage(acta, me).text;
  assert.match(t, /Van 1 de 2 compromisos realizados/);
  assert.match(t, /\[Realizado\] Configurar grupos/);
  assert.match(t, /Próxima fecha: 05\/12\/2026 · Enviar la planilla \(Lucía\)/);
});
