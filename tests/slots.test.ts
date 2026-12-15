// Pruebas base de services/slots.ts: horarios disponibles y lugares libres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTimeSlots, freeSpots, toMinutes, effectiveSchedule, type Schedule } from '../services/slots';

const horario = (cambios: Partial<Schedule> = {}): Schedule => ({
  workStartTime: '09:00',
  workEndTime: '12:00',
  breakStartTime: null,
  breakEndTime: null,
  offDays: [0],
  slotInterval: 60,
  capacity: 1,
  ...cambios,
});

test('toMinutes convierte la hora a minutos desde la medianoche', () => {
  assert.equal(toMinutes('00:00'), 0);
  assert.equal(toMinutes('14:30'), 870);
});

test('generateTimeSlots no ofrece la hora de cierre', () => {
  assert.deepEqual(generateTimeSlots(horario()), ['09:00', '10:00', '11:00']);
});

test('generateTimeSlots salta el descanso', () => {
  const slots = generateTimeSlots(horario({ workEndTime: '15:00', breakStartTime: '13:00', breakEndTime: '14:00' }));
  assert.deepEqual(slots, ['09:00', '10:00', '11:00', '12:00', '14:00']);
});

test('generateTimeSlots respeta el intervalo', () => {
  assert.deepEqual(generateTimeSlots(horario({ workEndTime: '10:00', slotInterval: 30 })), ['09:00', '09:30']);
});

test('freeSpots: sin citas, todo el cupo está libre', () => {
  assert.equal(freeSpots(toMinutes('10:00'), 30, 2, [], 30), 2);
});

test('freeSpots: una cita que se cruza ocupa un lugar', () => {
  const citas = [{ timeSlot: '10:00', totalDuration: 60 }];
  assert.equal(freeSpots(toMinutes('10:30'), 30, 1, citas, 30), 0);
  assert.equal(freeSpots(toMinutes('10:30'), 30, 2, citas, 30), 1);
});

test('freeSpots: una cita que empieza a la mitad de la franja también cuenta', () => {
  const citas = [{ timeSlot: '10:30', totalDuration: 30 }];
  assert.equal(freeSpots(toMinutes('10:00'), 60, 1, citas, 30), 0);
});

test('freeSpots: una cita que ya terminó no ocupa lugar', () => {
  const citas = [{ timeSlot: '09:00', totalDuration: 60 }];
  assert.equal(freeSpots(toMinutes('10:00'), 30, 1, citas, 30), 1);
});

// Spec: .kiro/specs/21-medias-horas/
test('R2.1 — un maestro que entra a las 7:30 p.m. tiene horarios desde las 7:30 p.m.', () => {
  const settings = {
    workStartTime: '09:00', workEndTime: '20:00', breakStartTime: null, breakEndTime: null, offDays: [],
    slotInterval: 60, maxBookingsPerPhone: 3, capacity: 6, waiverEnabled: false, waiverText: '', googleReviewUrl: '',
  };
  const maestra = {
    id: 'p1', name: 'Sarahí', title: '', photoUrl: '', locationId: null,
    workStartTime: '19:30', workEndTime: '21:00', breakStartTime: null, breakEndTime: null, offDays: [],
    sortOrder: 0, active: true,
  };
  assert.deepEqual(generateTimeSlots(effectiveSchedule(null, settings, maestra)), ['19:30', '20:30']);
});

test('R2.3 — al terminar el descanso los horarios vuelven a empezar en su fin', () => {
  // Descanso fuera de la cuadrícula de la entrada
  assert.deepEqual(
    generateTimeSlots(horario({ workStartTime: '07:30', workEndTime: '17:00', breakStartTime: '14:00', breakEndTime: '15:00' })),
    ['07:30', '08:30', '09:30', '10:30', '11:30', '12:30', '13:30', '15:00', '16:00']
  );
  // La entrada cae dentro del descanso: el primer horario es el fin del descanso
  assert.deepEqual(
    generateTimeSlots(horario({ workStartTime: '07:30', workEndTime: '10:00', breakStartTime: '07:00', breakEndTime: '08:00' })),
    ['08:00', '09:00']
  );
  // El descanso termina en la salida: no hay nada después
  assert.deepEqual(
    generateTimeSlots(horario({ workStartTime: '09:00', workEndTime: '12:00', breakStartTime: '11:00', breakEndTime: '12:00' })),
    ['09:00', '10:00']
  );
  // Descanso alineado con la cuadrícula: igual que antes
  assert.deepEqual(
    generateTimeSlots(horario({ workEndTime: '15:00', breakStartTime: '13:00', breakEndTime: '14:00', slotInterval: 30 })),
    ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '14:00', '14:30']
  );
});
