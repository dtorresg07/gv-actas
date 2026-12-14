import test from "node:test";
import assert from "node:assert/strict";
import { parecido, pareceTranscripcion } from "./ticketsCalidad.ts";

const orig = "bueno el cliente dice que desde el lunes los colaboradores de la sede norte marcan en el reloj pero las marcaciones no aparecen en la plataforma y necesitan cerrar nomina el viernes ya revisamos que el reloj tiene internet";
test("detecta una transcripción", () => {
  assert.ok(parecido(orig, orig) > 0.95);
  assert.equal(pareceTranscripcion(orig, { relato: orig.replace("bueno ", ""), esperado: "" }), true);
});
test("acepta un análisis reescrito", () => {
  const campos = { relato: "Desde el lunes, las marcaciones hechas en el reloj de la sede norte no se registran en la plataforma.", esperado: "Revisar la sincronización del reloj de la sede norte.", hipotesis: "Revisar si el reloj perdió la sincronización con el servidor." };
  assert.equal(pareceTranscripcion(orig, campos), false);
});
