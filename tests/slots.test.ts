// Pruebas base de services/slots.ts: horarios disponibles y lugares libres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTimeSlots, freeSpots, toMinutes, type Schedule } from '../services/slots';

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
