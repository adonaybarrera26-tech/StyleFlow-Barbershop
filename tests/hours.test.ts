// Pruebas de services/hours.ts: opciones de hora cada media hora y validación de horarios.
// Spec: .kiro/specs/21-medias-horas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hourOptions, validateWorkHours, cleanWorkHours } from '../services/hours';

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

const horas = (cambios: Partial<Parameters<typeof validateWorkHours>[0]> = {}) => ({
  workStartTime: '07:30',
  workEndTime: '21:00',
  breakStartTime: null as string | null,
  breakEndTime: null as string | null,
  ...cambios,
});

test('R1.3 — si la hora final no es después de la inicial, cada pantalla da su mensaje', () => {
  const cierre = 'La hora de cierre debe ser después de la de apertura.';
  const salida = 'La hora de salida debe ser después de la de entrada.';
  assert.equal(validateWorkHours(horas({ workEndTime: '07:30' }), 'apertura'), cierre);
  assert.equal(validateWorkHours(horas({ workEndTime: '07:00' }), 'apertura'), cierre);
  assert.equal(validateWorkHours(horas({ workEndTime: '07:30' }), 'entrada'), salida);
  assert.equal(validateWorkHours(horas({ workStartTime: '20:30', workEndTime: '19:30' }), 'entrada'), salida);
});

test('R1.4 — el descanso a medias o al revés da su mensaje; un horario de 7:30 a.m. a 9:00 p.m. es válido', () => {
  const aMedias = 'Elige el inicio y el fin del descanso, o deja los dos en «Sin descanso».';
  const alReves = 'El fin del descanso debe ser después de su inicio.';
  for (const palabra of ['apertura', 'entrada'] as const) {
    assert.equal(validateWorkHours(horas({ breakStartTime: '14:00' }), palabra), aMedias);
    assert.equal(validateWorkHours(horas({ breakEndTime: '15:00' }), palabra), aMedias);
    assert.equal(validateWorkHours(horas({ breakStartTime: '14:00', breakEndTime: '', }), palabra), aMedias);
    assert.equal(validateWorkHours(horas({ breakStartTime: '15:00', breakEndTime: '14:30' }), palabra), alReves);
    assert.equal(validateWorkHours(horas({ breakStartTime: '14:00', breakEndTime: '14:00' }), palabra), alReves);
    assert.equal(validateWorkHours(horas(), palabra), '');
    assert.equal(validateWorkHours(horas({ breakStartTime: '13:30', breakEndTime: '14:30' }), palabra), '');
  }
});

test('R1.5 — "Sin descanso" se guarda vacío (null), no como texto vacío', () => {
  assert.deepEqual(
    cleanWorkHours({ workStartTime: '07:30', workEndTime: '21:00', breakStartTime: '', breakEndTime: '' }),
    { workStartTime: '07:30', workEndTime: '21:00', breakStartTime: null, breakEndTime: null },
  );
  assert.deepEqual(
    cleanWorkHours({ workStartTime: '09:00', workEndTime: '20:00', breakStartTime: '14:00', breakEndTime: '15:00' }),
    { workStartTime: '09:00', workEndTime: '20:00', breakStartTime: '14:00', breakEndTime: '15:00' },
  );
  // Conserva los demás campos del objeto (la Configuración trae muchos más)
  const conOtros = cleanWorkHours({ workStartTime: '09:00', workEndTime: '20:00', breakStartTime: null, breakEndTime: '', capacity: 6 });
  assert.equal(conOtros.capacity, 6);
  assert.equal(conOtros.breakEndTime, null);
});
