// Pruebas de que las pantallas del panel usan las horas cada media hora y la validación compartida.
// Leen el código de las pantallas (no hay pruebas de React en este repo). Spec: .kiro/specs/21-medias-horas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// npm test corre desde la raíz del repo
const leer = (archivo: string): string => fs.readFileSync(path.resolve('pages', 'admin', archivo), 'utf8');
const PANTALLAS = ['AdminDashboard.tsx', 'AdminLocations.tsx', 'AdminProfessionals.tsx'];

test('R1.1 — ninguna pantalla genera solo horas cerradas y el selector de hora usa hourOptions', () => {
  for (const archivo of PANTALLAS) {
    const codigo = leer(archivo);
    assert.doesNotMatch(codigo, /Array\.from\(\s*\{\s*length:\s*24\s*\}/, `${archivo} todavía arma 24 horas cerradas`);
    assert.doesNotMatch(codigo, /\bHOURS\b/, `${archivo} todavía usa la lista HOURS`);
  }
  const sucursales = leer('AdminLocations.tsx');
  const selector = sucursales.slice(sucursales.indexOf('export const HourSelect'));
  assert.match(selector.slice(0, 800), /hourOptions\(value\)/, 'HourSelect no usa hourOptions(value)');
  // La Configuración general usa el mismo selector para sus 4 horas
  const config = leer('AdminDashboard.tsx');
  assert.equal((config.match(/<HourSelect\b/g) ?? []).length, 4, 'la Configuración no usa HourSelect en sus 4 horas');
});
