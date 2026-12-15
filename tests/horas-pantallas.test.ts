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

test('R1.3, R1.4, R1.5 — Configuración, Sucursales y Equipo validan con la función compartida y sus palabras', () => {
  const config = leer('AdminDashboard.tsx');
  const guardar = config.slice(config.indexOf('const handleSaveSettings'), config.indexOf('const toggleDayOff'));
  assert.match(guardar, /cleanWorkHours\(/, 'handleSaveSettings no limpia el descanso vacío');
  assert.match(guardar, /validateWorkHours\([^)]*'apertura'\)/, "handleSaveSettings no valida con 'apertura'");
  // Valida y limpia antes de guardar
  assert.ok(guardar.indexOf('validateWorkHours(') < guardar.indexOf('saveBusinessSettings('), 'valida después de guardar');
  assert.ok(guardar.indexOf('cleanWorkHours(') < guardar.indexOf('saveBusinessSettings('), 'limpia después de guardar');
  // Lo que se guarda es lo ya limpio (no la Configuración tal cual, que puede traer "" en el descanso)
  assert.match(guardar, /const (\w+) = cleanWorkHours\(settings\)/, 'no guarda el resultado de cleanWorkHours');
  const limpio = guardar.match(/const (\w+) = cleanWorkHours\(settings\)/)![1];
  assert.match(guardar, new RegExp(`saveBusinessSettings\\(business\\.id, \\{ \\.\\.\\.${limpio}\\b`), 'saveBusinessSettings no recibe lo limpio');
  assert.doesNotMatch(guardar, /saveBusinessSettings\(business\.id, \{ \.\.\.settings\b/, 'guarda la Configuración sin limpiar');

  // Solo se validan las horas que la pantalla muestra: en tours la Configuración no las enseña
  assert.match(guardar, /const \w+ = tours \? '' : validateWorkHours\(/, 'la Configuración valida las horas también en tours (o nunca)');

  assert.match(leer('AdminLocations.tsx'), /validateWorkHours\([^)]*'apertura'\)/, "Sucursales no valida con 'apertura'");
  assert.match(leer('AdminProfessionals.tsx'), /validateWorkHours\([^)]*'entrada'\)/, "Equipo no valida con 'entrada'");
  // Sucursales y Equipo validan solo con "Tiene su propio horario" marcado
  for (const archivo of ['AdminLocations.tsx', 'AdminProfessionals.tsx']) {
    assert.match(leer(archivo), /if \(d\.ownHours\) \{\s*const hoursError = validateWorkHours\(/, `${archivo} no valida solo con horario propio`);
  }
  // Ya no repiten los mensajes por su cuenta
  for (const archivo of PANTALLAS) {
    assert.doesNotMatch(leer(archivo), /debe ser después de la de (apertura|entrada)/, `${archivo} repite el mensaje`);
  }
});
