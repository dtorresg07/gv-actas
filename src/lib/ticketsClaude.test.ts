import test from "node:test";
import assert from "node:assert/strict";
import { leerRespuesta, promptClaude, enlaceClaude } from "./ticketsClaude.ts";

test("oculta datos en el prompt y los restaura al leer", () => {
  const { prompt, mapa } = promptClaude("ana@bacu.com dice que el 3001234567 no marca", "Bacu");
  assert.ok(!prompt.includes("ana@bacu.com") && !prompt.includes("3001234567"));
  const r = leerRespuesta("**RELATO:** Escribe [CORREO_1] desde el [NUMERO_1].\nURGENCIA: alta\nTIPO: Error o falla", mapa);
  assert.equal(r.relato, "Escribe ana@bacu.com desde el 3001234567.");
  assert.equal(r.urgencia, "Alta");
  assert.equal(r.tipo, "Error o falla");
});

test("lee varias líneas, viñetas y deja fuera lo vacío", () => {
  const r = leerRespuesta(`- RELATO: Los colaboradores no pueden marcar.
- Lo que necesito de soporte: Revisar la app.
DESDE CUANDO: ayer
A QUIÉN AFECTA: …
PASOS PARA VERLO:
1. Abrir la app
2. Tocar Marcar
IMPACTO: 40 personas sin marcar`);
  assert.equal(r.esperado, "Revisar la app.");
  assert.equal(r.desde, "ayer");
  assert.equal(r.afectados, undefined);
  assert.equal(r.pasos, "1. Abrir la app\n2. Tocar Marcar");
  assert.equal(r.impacto, "40 personas sin marcar");
});

test("el enlace no pasa del límite de claude.ai", () => {
  assert.ok(enlaceClaude("x".repeat(20000)).length < 14000 * 3 + 40);
});
