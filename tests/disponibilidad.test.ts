// Las horas que se ofrecen un día (services/disponibilidad.ts): las usan la página y el conector de IA.
// Spec: .kiro/specs/39-conectar-ia/ (tarea 2b). Aquí también viven los casos de otras specs que antes se buscaban en el
// texto de BookingPage.tsx: #22 (clases fijas), #35 (aviso de duración) y #37 (una persona a la vez).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixedDaySlots, openDaySlots, prosAt, type OpenDayRequest } from '../services/disponibilidad';
import { classSlotsFor } from '../services/classes';

const LUNES = '2027-01-04';
const ajustes: any = {
  workStartTime: '09:00', workEndTime: '13:00', breakStartTime: null, breakEndTime: null,
  offDays: [0], slotInterval: 60, capacity: 1
};
const pro = (id: string, extra: object = {}): any => ({
  id, name: `${id} Pérez`, active: true, locationId: null, workStartTime: null, workEndTime: null,
  breakStartTime: null, breakEndTime: null, offDays: null, ...extra
});
const serv = (id: string, durationMinutes = 60, capacity: number | null = null): any => ({ id, durationMinutes, capacity });
const cita = (timeSlot: string, extra: object = {}): any => ({
  dateKey: LUNES, timeSlot, totalDuration: 60, serviceIds: ['a'], professionalId: null, locationId: null, ...extra
});
const pedir = (extra: Partial<OpenDayRequest> = {}) =>
  openDaySlots({
    dateKey: LUNES, now: { todayKey: '2027-01-01', nowMinutes: 0 }, location: null, settings: ajustes, professionals: null,
    chosenServices: [serv('a')], noticeMinutes: 60, bookings: [], services: [serv('a')], classTimes: [], cancellations: [], ...extra
  });
const horas = (slots: { time: string }[] | null) => slots?.map(s => s.time) ?? null;

test('#39 R4.3 — sin citas ofrece todo el horario; el día de descanso regresa null y no una lista vacía', () => {
  assert.deepEqual(horas(pedir()), ['09:00', '10:00', '11:00', '12:00']);
  assert.equal(pedir({ dateKey: '2027-01-03' }), null);
});

test('#39 R4.3 — sin profesional ni lugares propios manda el cupo general de la sucursal', () => {
  const sucursal: any = { ...pro('l1'), capacity: 2, slotInterval: null };
  const una = [cita('10:00', { locationId: 'l1' })];
  assert.equal(pedir({ location: sucursal, bookings: una })?.find(s => s.time === '10:00')?.free, 1);
  const dos = [...una, cita('10:00', { locationId: 'l1' })];
  assert.deepEqual(horas(pedir({ location: sucursal, bookings: dos })), ['09:00', '11:00', '12:00']);
  // Las citas de otra sucursal no cuentan
  assert.equal(pedir({ location: sucursal, bookings: [cita('10:00', { locationId: 'l2' })] })?.find(s => s.time === '10:00')?.free, 2);
});

test('#39 R4.3 — hoy no salen las horas que ya pasaron ni la que empieza en este minuto', () => {
  assert.deepEqual(horas(pedir({ now: { todayKey: LUNES, nowMinutes: 600 } })), ['11:00', '12:00']);
  assert.deepEqual(horas(pedir({ now: { todayKey: LUNES, nowMinutes: 23 * 60 } })), []);
});

test('#39 R4.3 — un servicio largo no cabe en un hueco corto', () => {
  const largo = serv('a', 120);
  assert.deepEqual(horas(pedir({ chosenServices: [largo], bookings: [cita('11:00')] })), ['09:00', '12:00']);
});

test('#37 R2.1 — con profesional, cualquier otra cita suya que se cruce cierra la hora aunque el servicio tenga lugares', () => {
  const g = serv('g', 60, 4);
  const r = { professionals: [pro('p1')], chosenServices: [g] };
  assert.ok(!horas(pedir({ ...r, bookings: [cita('10:00', { professionalId: 'p1' })] }))?.includes('10:00'));
  // La misma clase sí se junta hasta sus lugares, solo en la misma sucursal (#37 R1.5)
  const misma = cita('10:00', { professionalId: 'p1', serviceIds: ['g'] });
  assert.equal(pedir({ ...r, bookings: [misma] })?.find(s => s.time === '10:00')?.free, 3);
  assert.ok(!horas(pedir({ ...r, bookings: [{ ...misma, locationId: 'l2' }] }))?.includes('10:00'));
  // Lo de otro profesional no le cierra nada
  assert.ok(horas(pedir({ ...r, bookings: [cita('10:00', { professionalId: 'p2' })] }))?.includes('10:00'));
});

test('#37 R2.3 — al reagendar, la cita que se mueve no bloquea sus horas y su misma hora no se ofrece', () => {
  const larga = cita('10:00', { totalDuration: 120, professionalId: 'p1' });
  const base = { professionals: [pro('p1')], bookings: [larga] };
  assert.deepEqual(horas(pedir(base)), ['09:00', '12:00']);
  const moving = { dateKey: LUNES, timeSlot: '10:00', serviceIds: ['a'] };
  assert.deepEqual(horas(pedir({ ...base, moving })), ['09:00', '11:00', '12:00']);
  // Si la cita es de otro día, aquí no cambia nada
  assert.deepEqual(horas(pedir({ ...base, moving: { ...moving, dateKey: '2027-01-05' } })), ['09:00', '12:00']);
});

test('#37 R2.3 — con dos citas a esa hora, se quita la que tiene los mismos servicios', () => {
  const s: any = { ...ajustes, capacity: 3 };
  const bookings = [cita('10:00', { serviceIds: ['b'], totalDuration: 120 }), cita('10:00')];
  const slots = pedir({ settings: s, bookings, moving: { dateKey: LUNES, timeSlot: '10:00', serviceIds: ['a'] } });
  assert.equal(slots?.find(x => x.time === '11:00')?.free, 2); // sigue la de 2 horas
});

test('#22 R5.7 — no se ofrecen horas que se cruzan con una clase fija del profesional, salvo que ese día esté cancelada', () => {
  const classTimes: any[] = [{ id: 'c1', serviceId: 'z', weekday: 1, timeSlot: '10:30', professionalId: 'p1' }];
  const r = { professionals: [pro('p1')], classTimes, services: [serv('a'), serv('z')] };
  assert.deepEqual(horas(pedir(r)), ['09:00', '12:00']);
  assert.deepEqual(horas(pedir({ ...r, cancellations: [{ id: 'x', classTimeId: 'c1', classDate: LUNES }] as any })), ['09:00', '10:00', '11:00', '12:00']);
});

test('#35 R1.7 — con "cualquiera", cada hora sale una vez y le toca a quien termina a tiempo; el aviso no quita horas', () => {
  const temprano = pro('Dani', { workStartTime: '09:00', workEndTime: '12:30' });
  const tarde = pro('Luis', { workStartTime: '12:00', workEndTime: '15:00' });
  const slots = pedir({ professionals: [temprano, tarde] });
  assert.deepEqual(horas(slots), ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00']);
  assert.equal(slots?.find(s => s.time === '12:00')?.pro?.id, 'Luis');
  const solo = pedir({ professionals: [temprano] })?.find(s => s.time === '12:00');
  assert.equal(solo?.notice?.closeTime, '12:30');
  assert.equal(solo?.notice?.proName, 'Dani');
});

test('#35 R1.7 — con "cualquiera", es descanso solo si nadie atiende ese día', () => {
  const descansa = pro('p1', { offDays: [1] });
  assert.equal(pedir({ professionals: [descansa] }), null);
  assert.equal(pedir({ professionals: [descansa, pro('p2')] })?.[0].pro?.id, 'p2');
});

test('#22 R5.2, R5.6 y #37 R2.5 — una clase fija cuenta solo sus citas a esa hora, sin horario del negocio ni otras citas del maestro', () => {
  const classTimes: any[] = [
    { id: 'c1', serviceId: 'z', weekday: 1, timeSlot: '07:00', professionalId: 'p1' },
    { id: 'c2', serviceId: 'z', weekday: 1, timeSlot: '21:00', professionalId: 'p1' }
  ];
  const classSlots = classSlotsFor('z', LUNES, classTimes, [], ['p1'], '2027-01-01', 0, { ok: true, locationId: null }, null);
  const r = { dateKey: LUNES, service: serv('z', 60, 2), classSlots, professionals: [pro('p1')] };
  const z = (extra: object = {}) => cita('07:00', { serviceIds: ['z'], ...extra });
  const libres = (bookings: any[], moving: any = null) => fixedDaySlots({ ...r, bookings, moving }).map(s => [s.time, s.free]);
  assert.deepEqual(libres([]), [['07:00', 2], ['21:00', 2]]);
  // #35 R1.6: sin aviso, y con su maestro
  assert.deepEqual(fixedDaySlots({ ...r, bookings: [] }).map(s => [s.notice, s.pro?.id]), [[null, 'p1'], [null, 'p1']]);
  assert.deepEqual(libres([z(), cita('07:00', { professionalId: 'p1' }), z({ dateKey: '2027-01-11' })]), [['07:00', 1], ['21:00', 2]]);
  assert.deepEqual(libres([z({ professionalId: 'p9' }), z()]), [['21:00', 2]]);
  assert.deepEqual(libres([z()], { dateKey: LUNES, timeSlot: '07:00', serviceIds: ['z'] }), [['21:00', 2]]);
});

test('#39 R4.3 — prosAt: los activos de esa sucursal y los que no tienen sucursal', () => {
  const lista = [pro('a'), pro('b', { locationId: 'l1' }), pro('c', { locationId: 'l2' }), pro('d', { active: false })];
  assert.deepEqual(prosAt(lista, 'l1').map(p => p.id), ['a', 'b']);
  assert.deepEqual(prosAt(lista, null).map(p => p.id), ['a']);
});

test('#37 R1.5 — con sucursal, la misma clase ahí se junta y en otra sucursal cierra la hora', () => {
  const g = serv('g', 60, 4);
  const r = { location: { ...pro('l1'), capacity: null, slotInterval: null } as any, professionals: [pro('p1')], chosenServices: [g] };
  const misma = cita('10:00', { professionalId: 'p1', serviceIds: ['g'], locationId: 'l1' });
  assert.equal(pedir({ ...r, bookings: [misma] })?.find(s => s.time === '10:00')?.free, 3);
  assert.ok(!horas(pedir({ ...r, bookings: [{ ...misma, locationId: 'l2' }] }))?.includes('10:00'));
});

test('#35 R1.1, R2.2 — el aviso usa noticeMinutes y no la duración con la que se buscan huecos', () => {
  const ultima = (noticeMinutes: number) => pedir({ noticeMinutes })?.find(s => s.time === '12:00')?.notice ?? null;
  assert.equal(ultima(60), null);
  assert.equal(ultima(90)?.end, '13:30');
  // Y al revés: un servicio largo con aviso corto no avisa
  assert.equal(pedir({ chosenServices: [serv('a', 120)], noticeMinutes: 30 })?.find(s => s.time === '12:00')?.notice, null);
});

test('#39 R4.3 — un servicio más corto que el intervalo ocupa el intervalo completo, salvo contra las clases fijas', () => {
  const corto = { chosenServices: [serv('a', 30)] };
  assert.deepEqual(horas(pedir({ ...corto, bookings: [cita('10:30', { totalDuration: 30 })] })), ['09:00', '11:00', '12:00']);
  const classTimes: any[] = [{ id: 'c1', serviceId: 'z', weekday: 1, timeSlot: '10:30', professionalId: 'p1' }];
  assert.deepEqual(
    horas(pedir({ ...corto, professionals: [pro('p1')], classTimes, services: [serv('a'), serv('z')] })),
    ['09:00', '10:00', '12:00']
  );
});

test('#39 tarea 2b y #37 R2.1, R2.3 — la página manda todos sus datos a estas funciones y ya no calcula horas por su cuenta', () => {
  const pagina = fs.readFileSync(path.resolve('pages', 'user', 'BookingPage.tsx'), 'utf8');
  const junto = pagina.replace(/\s+/g, ' ');
  const incluye = (parte: string) => assert.ok(junto.includes(parte), `falta en la página: ${parte}`);
  incluye('const visiblePros = prosAt(professionals, selectedLocation?.id ?? null);');
  incluye('const dateKey = keyOf(selectedDate);');
  incluye('const bookings = allBookings.map(b => ({ ...b, dateKey: keyOf(new Date(b.date)) }));');
  incluye(
    'const moving = reschedule ? { dateKey: keyOf(new Date(reschedule.ticket.date)), timeSlot: reschedule.ticket.timeSlot, ' +
      'serviceIds: reschedule.ticket.services.map(s => s.id) } : null;'
  );
  incluye('fixedDaySlots({ dateKey, service: fixedClass, classSlots: fixedSlotsOn(selectedDate), bookings, professionals, moving });');
  incluye('const now = new Date();');
  incluye(
    'openDaySlots({ dateKey, now: { todayKey: keyOf(now), nowMinutes: now.getHours() * 60 + now.getMinutes() }, ' +
      'location: selectedLocation, settings, professionals: hasPros ? (selectedPro ? [selectedPro] : visiblePros) : null, ' +
      'chosenServices, noticeMinutes, bookings, services, classTimes, cancellations: classCancellations, moving });'
  );
  assert.match(pagina, /classSlotsFor\(/);
  assert.doesNotMatch(pagina, /freeSpotsForServices|generateTimeSlots|mergeSlots|teacherBusyWithClass/);
});
