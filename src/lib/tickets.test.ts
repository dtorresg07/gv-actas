import { test } from "node:test";
import assert from "node:assert/strict";
import { faltantes, numerar, parseEmails, ticketBody, ticketSubject, ticketVacio } from "./tickets.ts";

const t = { ...ticketVacio(), empresa: "Bacu Foods", modulo: "Asistencia y marcaciones", urgencia: "Urgente", relato: "Desde ayer nadie en la sede Norte puede marcar. Sale un error al entrar.", pasos: "Abrir la app\n- tocar Marcar\n3) sale error", afectados: "Sede Norte, 40 personas" };

test("asunto claro con urgencia, empresa y resumen", () => {
  assert.equal(ticketSubject(t), "Ticket | URGENTE | Error o falla | Bacu Foods | Asistencia y marcaciones: Desde ayer nadie en la sede Norte puede marcar");
});

test("cuerpo en lenguaje sencillo con pasos numerados", () => {
  const b = ticketBody(t, { name: "Daniela", email: "d@geovictoria.com" });
  assert.match(b, /1\) Abrir la app\n2\) tocar Marcar\n3\) sale error/);
  assert.match(b, /PRIORIDAD\nUrgente\. La operación está detenida/);
  assert.match(b, /\d\. COMPORTAMIENTO ACTUAL/);
  assert.match(b, /Solicitamos una investigación técnica que permita identificar el origen/);
  assert.match(b, /Quien reporta: Daniela \(d@geovictoria.com\)/);
});

test("numerar y correos", () => {
  assert.deepEqual(numerar("• uno\n\n2. dos"), ["uno", "dos"]);
  assert.deepEqual(parseEmails("A@x.com; mal, <b@y.co>"), ["a@x.com", "b@y.co"]);
});

test("faltantes señala lo importante", () => {
  const f = faltantes(ticketVacio());
  assert.ok(f.some((x) => x.campo === "empresa" && x.importante));
  assert.ok(f.some((x) => x.campo === "nit" && x.importante));
  assert.equal(faltantes({ ...t, nit: "900123456", desde: "ayer", esperado: "que puedan marcar", comportamientoEsperado: "marcar", validaciones: "internet ok", impacto: "nómina" }).length, 0);
});

import { buildEml } from "./tickets.ts";
test("borrador .eml sin enviar con adjunto y asunto con tildes", () => {
  const eml = buildEml({ to: ["soporte.co@geovictoria.com"], cc: ["a@x.com"], subject: "Ticket | Marcación", text: "Hola\nequipo", attachments: [{ name: "captura.png", type: "image/png", base64: "iVBORw0KGgo=" }] }, "B");
  assert.match(eml, /^MIME-Version: 1.0\r\nX-Unsent: 1\r\nTo: soporte.co@geovictoria.com\r\nCc: a@x.com\r\nSubject: =\?UTF-8\?B\?/);
  assert.match(eml, /Content-Disposition: attachment; filename="captura.png"\r\n\r\niVBORw0KGgo=/);
  assert.ok(eml.endsWith("--B--\r\n"));
  assert.equal(Buffer.from(eml.split("\r\n\r\n")[2].split("\r\n--B")[0].replace(/\r\n/g, ""), "base64").toString(), "Hola\r\nequipo");
});

import { mejorarRelato, limpiarTexto } from "./tickets.ts";
test("limpia muletillas y repeticiones del dictado", () => {
  assert.equal(limpiarTexto("eh bueno, que que los colaboradores no pueden marcar en geovictoria ,"), "que los colaboradores no pueden marcar en GeoVictoria,");
});
test("ordena un dictado largo y detecta datos", () => {
  const dictado = "bueno, resulta que desde ayer en la tarde los colaboradores de la sede norte no pueden marcar en la app y entonces les sale un error que dice sin conexión pero el internet sí funciona y son como 40 personas y necesitamos que lo revisen porque mañana es el cierre de nómina";
  const m = mejorarRelato(dictado);
  assert.equal(m.relato, "Desde ayer en la tarde los colaboradores de la sede norte no pueden marcar en la app. Les sale un error que dice sin conexión, pero el internet sí funciona. Son como 40 personas.");
  assert.equal(m.desde, "Desde ayer en la tarde");
  assert.equal(m.esperado, "Necesitamos que lo revisen porque mañana es el cierre de nómina.");
  assert.equal(m.afectados, "Sede norte, unas 40 personas");
  assert.equal(m.urgencia, "Urgente");
});

import { siguientePaso, pedirSugerido } from "./tickets.ts";
test("detecta queja con riesgo y separa validaciones e impacto", () => {
  const m = mejorarRelato("el cliente está muy molesto porque otra vez no le llega el reporte de horas extras y dice que si sigue así va a cancelar. Ya revisamos la configuración del envío y está activa. Lo usan para pagar la nómina", ticketVacio());
  assert.equal(m.riesgo, "Riesgo de cancelación");
  assert.match(m.validaciones ?? "", /Ya revisamos la configuración/);
  assert.match(m.impacto ?? "", /nómina/);
  assert.equal(m.urgencia, "Alta");
  const sp = siguientePaso({ ...ticketVacio(), riesgo: "Riesgo de cancelación", modulo: "Reportes" });
  assert.ok(sp && sp.acciones.some((a) => /líder/.test(a)));
  assert.match(sp!.mensaje, /escalamos el caso/);
});
test("qué pedir a soporte según el caso", () => {
  assert.deepEqual(pedirSugerido({ tipo: "Error o falla", relato: "se cambiaron los turnos solos" }), ["origen", "plan", "tiempo", "trazabilidad", "usuario", "fecha", "historico"]);
  assert.deepEqual(pedirSugerido({ tipo: "Consulta", relato: "x" }), []);
});
