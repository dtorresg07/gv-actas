import test from "node:test";
import assert from "node:assert/strict";
import { detectarColumnas, leerFilas, problemas, partirNombre } from "./columnas.ts";

const rows = [
  ["Listado de contactos"],
  [],
  ["Razón Social", "NIT", "Nombre del contacto", "Correo electrónico", "Teléfono", "Cargo"],
  ["OXXO COLOMBIA", "900236520", "Ana Pérez Gómez", " ana@x.com ", 3001234567, "RR. HH."],
  ["", "", "", "", "", ""],
  ["Summar", "", "Luis", "malo", "", ""],
];

test("detecta encabezados aunque no estén en la primera fila", () => {
  const d = detectarColumnas(rows);
  assert.ok(d);
  assert.equal(d.header, 2);
  assert.equal(d.mapa.razon, 0);
  assert.equal(d.mapa.correo, 3);
  assert.equal(d.mapa.telefono, 4);
});

test("lee filas, ignora vacías y valida", () => {
  const d = detectarColumnas(rows)!;
  const f = leerFilas(rows, d.mapa, d.header);
  assert.equal(f.length, 2);
  assert.equal(f[0].correo, "ana@x.com");
  assert.equal(f[0].telefono, "3001234567");
  assert.equal(f[0].fila, 4);
  assert.deepEqual(problemas(f[0]), []);
  assert.ok(problemas(f[1]).length > 0);
});

test("parte el nombre en nombre y apellido", () => {
  assert.equal(partirNombre("Ana Pérez Gómez").Last_Name, "Pérez Gómez");
  assert.equal(partirNombre("Luis").Last_Name, "Luis");
});

test("sin columnas reconocibles devuelve null", () => {
  assert.equal(detectarColumnas([["a", "b"], ["1", "2"]]), null);
});
