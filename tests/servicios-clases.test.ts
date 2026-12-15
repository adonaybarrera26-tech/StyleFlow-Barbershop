// Pruebas de las cosas de clases solo en negocios de clases (estudios). Spec: .kiro/specs/23-servicios-etiquetas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CLASS_CATEGORIES, isClassBusiness } from '../services/classes';

// npm test corre desde la raíz del repo. categories.ts importa íconos de React, así que se lee como texto.
const categoriasTexto = fs.readFileSync(path.resolve('services', 'categories.ts'), 'utf8');
const bloque = categoriasTexto.slice(categoriasTexto.indexOf('export const CATEGORIES'), categoriasTexto.indexOf('export const getCategory'));
// Cada giro empieza con "  llave: {" y su bloque llega hasta el giro que sigue
const giros = [...bloque.matchAll(/^ {2}(\w+): \{/gm)].map((m, i, todos) => ({
  llave: m[1],
  texto: bloque.slice(m.index!, i + 1 < todos.length ? todos[i + 1].index! : bloque.length)
}));

test('R2.1, R2.2 — solo el giro estudio es negocio de clases, en todos los giros', () => {
  assert.ok(giros.length >= 10, `se leyeron muy pocos giros (${giros.length})`);
  assert.deepEqual(CLASS_CATEGORIES, ['estudio']);
  for (const { llave } of giros) {
    assert.equal(isClassBusiness(llave), llave === 'estudio', `isClassBusiness('${llave}') está mal`);
  }
  // Sin giro o con un giro desconocido, es negocio de citas
  assert.equal(isClassBusiness(undefined), false);
  assert.equal(isClassBusiness(null), false);
  assert.equal(isClassBusiness(''), false);
  assert.equal(isClassBusiness('pole'), false);
});

test('R2.1, R2.2 — los giros que dicen "clase" son justo los negocios de clases', () => {
  const conClase = giros.filter(g => /noun:\s*'clase'/.test(g.texto)).map(g => g.llave).sort();
  assert.deepEqual(conClase, [...CLASS_CATEGORIES].sort(), 'los giros con noun "clase" ya no coinciden con CLASS_CATEGORIES');
});
