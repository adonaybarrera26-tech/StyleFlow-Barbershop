// Pruebas de services/hours.ts: opciones de hora cada media hora y validación de horarios.
// Spec: .kiro/specs/21-medias-horas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hourOptions } from '../services/hours';

test('R1.1 — los selectores ofrecen las 48 horas del día cada media hora, sin repetir y en orden', () => {
  const opciones = hourOptions();
  assert.equal(opciones.length, 48);
  assert.equal(new Set(opciones).size, 48);
  assert.equal(opciones[0], '00:00');
  assert.equal(opciones[1], '00:30');
  assert.equal(opciones[47], '23:30');
  assert.ok(opciones.includes('07:30'));
  assert.ok(opciones.includes('19:30'));
  assert.deepEqual([...opciones].sort(), opciones);
});

test('R1.2 — una hora guardada fuera de la media hora se muestra en su lugar; vacía o inválida no se agrega', () => {
  const con715 = hourOptions('07:15');
  assert.equal(con715.length, 49);
  assert.equal(con715.indexOf('07:15'), con715.indexOf('07:00') + 1);
  assert.equal(con715.indexOf('07:30'), con715.indexOf('07:15') + 1);

  assert.equal(hourOptions('07:30').length, 48);
  assert.equal(hourOptions('').length, 48);
  assert.equal(hourOptions(null).length, 48);
  assert.equal(hourOptions(undefined).length, 48);
  assert.deepEqual(hourOptions('24:00'), hourOptions());
  assert.deepEqual(hourOptions('7:3'), hourOptions());
});
