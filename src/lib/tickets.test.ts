import { test } from "node:test";
import assert from "node:assert/strict";
import { faltantes, numerar, parseEmails, ticketBody, ticketSubject, ticketVacio } from "./tickets.ts";

const t = { ...ticketVacio(), empresa: "Bacu Foods", modulo: "Asistencia y marcaciones", urgencia: "Urgente", relato: "Desde ayer nadie en la sede Norte puede marcar. Sale un error al entrar.", pasos: "Abrir la app\n- tocar Marcar\n3) sale error", afectados: "Sede Norte, 40 personas" };

test("asunto claro con urgencia, empresa y resumen", () => {
  assert.equal(ticketSubject(t), "Ticket | URGENTE | Error o falla | Bacu Foods | Asistencia y marcaciones – Desde ayer nadie en la sede Norte puede marcar");
});

test("cuerpo en lenguaje sencillo con pasos numerados", () => {
  const b = ticketBody(t, { name: "Daniela", email: "d@geovictoria.com" });
  assert.match(b, /1\. Abrir la app\n2\. tocar Marcar\n3\. sale error/);
  assert.match(b, /Urgencia: Urgente — La operación está detenida/);
  assert.match(b, /Quien reporta: Daniela \(d@geovictoria.com\)/);
});

test("numerar y correos", () => {
  assert.deepEqual(numerar("• uno\n\n2. dos"), ["uno", "dos"]);
  assert.deepEqual(parseEmails("A@x.com; mal, <b@y.co>"), ["a@x.com", "b@y.co"]);
});

test("faltantes señala lo importante", () => {
  const f = faltantes(ticketVacio());
  assert.ok(f.some((x) => x.campo === "empresa" && x.importante));
  assert.equal(faltantes({ ...t, desde: "ayer", esperado: "que puedan marcar" }).length, 0);
});
