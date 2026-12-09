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

import { buscarDuplicado, coincidencias } from "./columnas.ts";

test("detecta duplicados por correo, teléfono o nombre", () => {
  const crm = [
    { id: "1", nombre: "Ana Pérez", correo: "ANA@x.com", telefono: "+57 300 123 4567" },
    { id: "2", nombre: "Luis Gómez", correo: "", telefono: "" },
  ];
  assert.equal(buscarDuplicado({ nombre: "Otra", correo: "ana@x.com", telefono: "" }, crm)?.contacto.id, "1");
  assert.deepEqual(buscarDuplicado({ nombre: "Otra", correo: "", telefono: "3001234567" }, crm)?.por, ["teléfono"]);
  assert.equal(buscarDuplicado({ nombre: "luis gomez", correo: "l@y.com", telefono: "" }, crm)?.contacto.id, "2");
  assert.equal(buscarDuplicado({ nombre: "Pedro Ruiz", correo: "p@y.com", telefono: "3110000000" }, crm), null);
  assert.deepEqual(coincidencias({ nombre: "Ana", correo: "", telefono: "123" }, { nombre: "Ana", correo: "", telefono: "123" }), []);
});
