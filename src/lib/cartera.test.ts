import { test } from "node:test";
import assert from "node:assert/strict";
import { validarOps, isCol } from "./carteraOps.ts";

test("acepta escrituras y borrados válidos", () => {
  const ops = validarOps([{ op: "set", col: "accounts", id: "26210", data: { name: "X" } }, { op: "del", col: "tickets", id: "26210__1" }]);
  assert.equal(ops.length, 2);
});

test("rechaza colecciones, ids y documentos inválidos", () => {
  assert.equal(isCol("usuarios"), false);
  assert.throws(() => validarOps([{ op: "set", col: "usuarios", id: "a", data: {} }]));
  assert.throws(() => validarOps([{ op: "set", col: "accounts", id: "../x", data: {} }]));
  assert.throws(() => validarOps([{ op: "set", col: "accounts", id: "a", data: [] }]));
  assert.throws(() => validarOps([]));
  assert.throws(() => validarOps([{ op: "set", col: "accounts", id: "a", data: { t: "x".repeat(500_000) } }]));
});
