// Pruebas del aviso cuando la cita termina después del cierre o cruza el descanso.
// Spec: .kiro/specs/35-aviso-duracion/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endNotice, freeSpots, toMinutes, type Schedule } from '../services/slots';

const horario = (cambios: Partial<Schedule> = {}): Schedule => ({
  workStartTime: '10:00',
  workEndTime: '19:00',
  breakStartTime: null,
  breakEndTime: null,
  offDays: [0],
  slotInterval: 30,
  capacity: 1,
  ...cambios,
});

const conDescanso = horario({ breakStartTime: '14:00', breakEndTime: '15:00' });

// ---------- Tarea 1: cálculo ----------

test('R2.4 — una cita que termina a tiempo no tiene aviso', () => {
  assert.equal(endNotice('10:00', 60, horario()), null);
  assert.equal(endNotice('16:00', 120, conDescanso), null);
});

test('R1.1 — terminar justo a la hora de cierre no cuenta como tarde', () => {
  assert.equal(endNotice('17:00', 120, horario()), null);
  assert.equal(endNotice('18:30', 30, horario()), null);
});

test('R1.1 — una cita que termina después del cierre trae la hora de fin y la de cierre', () => {
  assert.deepEqual(endNotice('18:30', 120, horario()), {
    end: '20:30',
    nextDay: false,
    closeTime: '19:00',
    proName: null,
    breakRange: null,
  });
});

test('R1.3 — terminar justo al empezar el descanso no cuenta como cruzarlo', () => {
  assert.equal(endNotice('13:00', 60, conDescanso), null);
  assert.equal(endNotice('12:30', 90, conDescanso), null);
});

test('R1.3 — una cita que se cruza con el descanso trae el descanso', () => {
  assert.deepEqual(endNotice('13:30', 60, conDescanso), {
    end: '14:30',
    nextDay: false,
    closeTime: null,
    proName: null,
    breakRange: { start: '14:00', end: '15:00' },
  });
});

test('R1.3 — una cita que cruza el descanso y además termina tarde trae las dos cosas', () => {
  const aviso = endNotice('13:00', 420, conDescanso);
  assert.ok(aviso);
  assert.equal(aviso.end, '20:00');
  assert.equal(aviso.closeTime, '19:00');
  assert.deepEqual(aviso.breakRange, { start: '14:00', end: '15:00' });
});

test('R1.3 — una cita que empieza después del descanso no lo cruza', () => {
  assert.equal(endNotice('15:00', 120, conDescanso), null);
});

test('R1.5 — si la hora de fin pasa de medianoche se escribe con la hora del reloj y nextDay', () => {
  const aviso = endNotice('22:00', 180, horario({ workEndTime: '23:00' }));
  assert.ok(aviso);
  assert.equal(aviso.end, '01:00');
  assert.equal(aviso.nextDay, true);
  assert.equal(aviso.closeTime, '23:00');
  // Terminar exactamente a medianoche también es el día siguiente a las 0:00
  const medianoche = endNotice('22:00', 120, horario({ workEndTime: '23:00' }));
  assert.equal(medianoche?.end, '00:00');
  assert.equal(medianoche?.nextDay, true);
});

test('R1.2 — con profesional se usa su horario y su nombre', () => {
  // Marco sale a las 20:00 aunque el negocio cierre a las 19:00 en este ejemplo
  const marco = horario({ workEndTime: '20:00' });
  assert.equal(endNotice('18:30', 90, marco, 'Marco'), null);
  const aviso = endNotice('19:00', 120, marco, 'Marco');
  assert.ok(aviso);
  assert.equal(aviso.closeTime, '20:00');
  assert.equal(aviso.proName, 'Marco');
});

test('R2.4 — una duración de cero o negativa nunca da aviso', () => {
  assert.equal(endNotice('18:59', 0, horario()), null);
  assert.equal(endNotice('18:59', -30, horario()), null);
});

test('R3.1 — lo que ya funciona: una cita de 3 h a las 9:00 bloquea 10:00 y 11:00 y libera las 12:00', () => {
  const citas = [{ timeSlot: '09:00', totalDuration: 180 }];
  assert.equal(freeSpots(toMinutes('10:00'), 30, 1, citas, 30), 0);
  assert.equal(freeSpots(toMinutes('11:00'), 30, 1, citas, 30), 0);
  assert.equal(freeSpots(toMinutes('11:30'), 30, 1, citas, 30), 0);
  assert.equal(freeSpots(toMinutes('12:00'), 30, 1, citas, 30), 1);
  // Una cita de 2 h a las 8:00 también choca (terminaría a las 10:00)
  assert.equal(freeSpots(toMinutes('08:00'), 120, 1, citas, 30), 0);
});
