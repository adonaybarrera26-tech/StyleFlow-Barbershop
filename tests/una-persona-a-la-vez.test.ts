// Pruebas de la pantalla: una persona del equipo no tiene dos citas a la misma hora.
// Spec: .kiro/specs/37-una-persona-a-la-vez/ (la regla de la base está en tests/una-persona-base.test.ts)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { freeSpotsForServices, toMinutes, type Schedule } from '../services/slots';

const horario: Schedule = {
  workStartTime: '09:00',
  workEndTime: '20:00',
  breakStartTime: null,
  breakEndTime: null,
  offDays: [],
  slotInterval: 30,
  capacity: 1,
};
const A = { id: 'a', capacity: 1 };
const B = { id: 'b', capacity: 1 };
const G = { id: 'g', capacity: 4 };
const G2 = { id: 'g2', capacity: 4 };
const cita = (timeSlot: string, totalDuration: number, serviceIds?: string[]) => ({ timeSlot, totalDuration, serviceIds });
const libres = (hora: string, minutos: number, servicios: { id: string; capacity: number | null }[], citas: ReturnType<typeof cita>[], onePerson?: boolean) =>
  freeSpotsForServices(toMinutes(hora), minutos, horario, servicios, citas, 30, onePerson);

test('R2.1 — con la misma persona, otro servicio a la misma hora cierra la hora', () => {
  assert.equal(libres('12:00', 60, [B], [cita('12:00', 30, ['a'])], true), 0);
  // Sin la regla (como antes) la dejaba libre: es justo el problema de Cami
  assert.equal(libres('12:00', 60, [B], [cita('12:00', 30, ['a'])]), 1);
});

test('R2.1 — una cita que empezó antes y sigue, o una que empieza durante esta, cierra la hora', () => {
  assert.equal(libres('12:15', 120, [B], [cita('12:00', 30, ['a'])], true), 0);
  assert.equal(libres('10:30', 120, [B], [cita('12:00', 30, ['a'])], true), 0);
});

test('R2.1 — terminar justo cuando empieza la otra, o empezar justo cuando termina, no cierra', () => {
  assert.equal(libres('12:30', 60, [B], [cita('12:00', 30, ['a'])], true), 1);
  assert.equal(libres('11:00', 60, [B], [cita('12:00', 30, ['a'])], true), 1);
});

test('R2.4 — la misma clase a la misma hora no cambia cuántos lugares quedan', () => {
  assert.equal(libres('16:00', 60, [G], [cita('16:00', 60, ['g'])], true), 3);
  assert.equal(libres('16:00', 60, [G], [cita('16:00', 60, ['g']), cita('16:00', 60, ['g'])], true), 2);
  assert.equal(libres('16:00', 60, [G], [], true), 4);
});

test('R2.1 — el mismo servicio a otra hora que se encima cierra la hora', () => {
  assert.equal(libres('16:30', 60, [G], [cita('16:00', 60, ['g'])], true), 0);
});

test('R2.1 — otro servicio encima de la clase grupal cierra la hora', () => {
  assert.equal(libres('16:00', 30, [A], [cita('16:00', 60, ['g'])], true), 0);
});

test('R2.1 — el orden de los servicios no importa, pero tienen que ser los mismos', () => {
  assert.equal(libres('14:00', 120, [G2, G], [cita('14:00', 120, ['g', 'g2'])], true), 3);
  assert.equal(libres('14:00', 60, [G], [cita('14:00', 120, ['g', 'g2'])], true), 0);
});

test('R2.1 — una cita sin ids cuenta como otro servicio (igual que la base)', () => {
  assert.equal(libres('16:00', 60, [G], [cita('16:00', 60)], true), 0);
  // También sirve la forma vieja con selectedServices
  assert.equal(libres('16:00', 60, [G], [{ timeSlot: '16:00', totalDuration: 60, selectedServices: [{ id: 'g' }] }], true), 3);
});

test('R2.5 — sin la regla (sin profesional) todo queda igual que antes', () => {
  assert.equal(libres('12:00', 60, [B], [cita('12:00', 30, ['a'])], false), 1);
  assert.equal(libres('16:30', 60, [G], [cita('16:00', 60, ['g'])], false), 3);
  // Un servicio sin lugares sigue con el cupo general
  assert.equal(libres('12:00', 60, [{ id: 's', capacity: null }], [cita('12:00', 30, ['a'])], false), 0);
});

// Las pruebas de pantalla leen el código (no hay pruebas de React en este repo)
const leer = (...partes: string[]): string => fs.readFileSync(path.resolve(...partes), 'utf8');

test('R2.1 — la página de reservas usa la regla con el profesional de cada horario', () => {
  const pagina = leer('pages', 'user', 'BookingPage.tsx');
  assert.match(pagina, /freeSpotsForServices\(toMinutes\(time\), neededMinutes, sch, chosenServices, dayBookings, sch\.slotInterval, Boolean\(pro\), /);
});

test('R2.2 — el reagendar del panel usa la regla con el profesional elegido', () => {
  const panel = leer('pages', 'admin', 'AdminReschedule.tsx');
  assert.match(panel, /freeSpotsForServices\(toMinutes\(t\), needed, schedule, bookingServices, dayBookings, schedule\.slotInterval, Boolean\(selectedPro\), /);
});

test('R2.3 — al reagendar, la cita que se mueve no bloquea sus propias horas', () => {
  const pagina = leer('pages', 'user', 'BookingPage.tsx');
  assert.match(pagina, /if \(own >= 0\) dayBookings = dayBookings\.filter\(\(_, i\) => i !== own\);/);
  const panel = leer('pages', 'admin', 'AdminReschedule.tsx');
  assert.match(panel, /const dayBookings = bookings\.filter\(b =>\s+b\.id !== booking\.id && sameDay\(b\)/);
});

test('R2.5 — las clases con horario fijo no usan esta regla', () => {
  const pagina = leer('pages', 'user', 'BookingPage.tsx');
  const fija = pagina.slice(pagina.indexOf('if (fixedClass) {'), pagina.indexOf('setAvailableSlots(fixedFree)'));
  assert.ok(fija.length > 0, 'no encontré el camino de clase fija en BookingPage');
  assert.doesNotMatch(fija, /freeSpotsForServices/);
  const panel = leer('pages', 'admin', 'AdminReschedule.tsx');
  assert.match(panel, /if \(fixedClass\) return \{ slots: fixedSlots\.map\(x => x\.time\), dayOff: false \};/);
});

// ---------- Revisión en frío del PR #82: la sucursal ----------

const citaEn = (timeSlot: string, totalDuration: number, serviceIds: string[], locationId: string | null) =>
  ({ timeSlot, totalDuration, serviceIds, locationId });

test('R1.5 — la misma clase a la misma hora en otra sucursal cierra la hora (la persona no puede estar en dos)', () => {
  const citas = [citaEn('16:00', 60, ['g'], 'l1')];
  assert.equal(freeSpotsForServices(toMinutes('16:00'), 60, horario, [G], citas, 30, true, 'l2'), 0);
  // En la misma sucursal sigue siendo la misma clase: quedan 3 lugares
  assert.equal(freeSpotsForServices(toMinutes('16:00'), 60, horario, [G], citas, 30, true, 'l1'), 3);
  // Sin sucursales (las dos sin sucursal) también es la misma clase
  assert.equal(freeSpotsForServices(toMinutes('16:00'), 60, horario, [G], [citaEn('16:00', 60, ['g'], null)], 30, true, null), 3);
});

test('R1.5 — las páginas pasan la sucursal de la cita', () => {
  const pagina = leer('pages', 'user', 'BookingPage.tsx');
  assert.match(pagina, /sch\.slotInterval, Boolean\(pro\), selectedLocation\?\.id \?\? null\)/);
  const panel = leer('pages', 'admin', 'AdminReschedule.tsx');
  assert.match(panel, /schedule\.slotInterval, Boolean\(selectedPro\), bookingLocationId\)/);
  // Una cita vieja sin sucursal en un negocio con una sola sucursal activa es de esa, como en la base
  assert.match(panel, /const bookingLocationId = booking\.locationId \?\? \(activeIds\.length === 1 \? activeIds\[0\] : null\);/);
});
