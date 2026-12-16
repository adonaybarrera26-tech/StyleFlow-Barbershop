// Pruebas de la lógica de clases con horario fijo semanal. Spec: .kiro/specs/22-clases-fijas/
// services/classes.ts y services/roles.ts no importan nada (solo tipos), así se cargan sin constants.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  weekdayOf,
  addDaysKey,
  nextClassDates,
  upcomingCancellations,
  hasFixedTimes,
  classLocationOf,
  activeLocationIds,
  classSlotsFor,
  mexicoNow,
  classTimesFromForm,
  classEndsAfterMidnight,
  fixedClassOverlap,
  cancelDateError,
  bookingsOfClassTime,
  bookingsOutsideClassTimes,
  isCancelledClassBooking,
  teacherBusyWithClass,
  sortClassTimes,
  classErrorMessage,
  teacherCanEditClass,
  fixedClassesNotice,
  esTime,
  esAt,
  esWeekdayPlural,
  esDate,
  canAddService,
  bookingsOverlappingTeacherClass,
  isClassBusiness
} from '../services/classes';
import { canSeeClassesTab } from '../services/roles';
import type { Booking, ClassCancellation, ClassTime, Professional, Service } from '../types';

// Lunes 14 de diciembre de 2026
const HOY = '2026-12-14';
const AHORA = { todayKey: HOY, nowMinutes: 10 * 60 }; // 10:00 a.m.

const servicio = (id: string, extra: Partial<Service> = {}): Service => ({
  id,
  title: id === 'yoga' ? 'Yoga' : id === 'box' ? 'Box Matutino' : id,
  price: 200,
  durationMinutes: id === 'box' ? 90 : 60,
  capacity: 10,
  ...extra
});
const SERVICIOS = [servicio('yoga'), servicio('box'), servicio('corte', { capacity: null })];

const maestro = (id: string, name: string, extra: Partial<Professional> = {}): Professional => ({
  id,
  name,
  title: 'Maestro',
  photoUrl: '',
  locationId: null,
  workStartTime: null,
  workEndTime: null,
  breakStartTime: null,
  breakEndTime: null,
  offDays: null,
  sortOrder: 0,
  active: true,
  ...extra
});
const MAESTROS = [maestro('carlos', 'Carlos'), maestro('ana', 'Ana')];

const clase = (id: string, serviceId: string, weekday: number, timeSlot: string, professionalId: string): ClassTime => ({
  id,
  serviceId,
  weekday,
  timeSlot,
  professionalId
});
// Yoga: lunes 7:00 con Carlos y miércoles 19:30 con Ana. Box: lunes 7:00 con Ana.
const CLASES = [
  clase('y-lun', 'yoga', 1, '07:00', 'carlos'),
  clase('y-mie', 'yoga', 3, '19:30', 'ana'),
  clase('b-lun', 'box', 1, '07:00', 'ana')
];

let folio = 0;
const cita = (date: string, timeSlot: string, serviceIds: string[], professionalId: string | null, minutes = 60): Booking => ({
  id: `c${++folio}`,
  customerName: 'Alumna',
  customerPhone: '5512345678',
  selectedServices: serviceIds.map(id => SERVICIOS.find(s => s.id === id) ?? servicio(id)),
  totalPrice: 200,
  totalDuration: minutes,
  date: `${date}T12:00:00`,
  timeSlot,
  createdAt: '2026-12-01T00:00:00Z',
  professionalId,
  serviceIds
});

test('R5.1 — weekdayOf lee la fecha local y 0 es domingo', () => {
  assert.equal(weekdayOf('2026-12-20'), 0);
  assert.equal(weekdayOf('2026-12-14'), 1);
  assert.equal(weekdayOf('2026-12-19'), 6);
  // En la primera hora del día no se recorre al día anterior (new Date('2026-12-14') sería UTC)
  assert.equal(weekdayOf('2027-01-01'), 5);
});

test('R5.1 — hasFixedTimes solo con clases fijas de ese servicio', () => {
  assert.equal(hasFixedTimes('yoga', CLASES), true);
  assert.equal(hasFixedTimes('corte', CLASES), false);
  assert.equal(hasFixedTimes('yoga', []), false);
});

test('R1.4 — classLocationOf: con sucursal, y sin sucursal con 0, 1 y 2 sucursales activas', () => {
  assert.deepEqual(classLocationOf({ locationId: 'A' }, ['A', 'B']), { ok: true, locationId: 'A' });
  assert.deepEqual(classLocationOf({ locationId: null }, []), { ok: true, locationId: null });
  assert.deepEqual(classLocationOf({}, ['A']), { ok: true, locationId: 'A' });
  assert.deepEqual(classLocationOf({ locationId: null }, ['A', 'B']), { ok: false });
});

const slots = (dateKey: string, extra: {
  cancellations?: ClassCancellation[];
  activePros?: string[];
  now?: { todayKey: string; nowMinutes: number };
  location?: { ok: true; locationId: string | null } | { ok: false };
  selected?: string | null;
  serviceId?: string;
  classTimes?: ClassTime[];
} = {}) =>
  classSlotsFor(
    extra.serviceId ?? 'yoga',
    dateKey,
    extra.classTimes ?? CLASES,
    extra.cancellations ?? [],
    extra.activePros ?? ['carlos', 'ana'],
    (extra.now ?? AHORA).todayKey,
    (extra.now ?? AHORA).nowMinutes,
    extra.location ?? { ok: true, locationId: null },
    extra.selected ?? null
  );

test('R5.1, R5.3 — classSlotsFor: solo los días de la clase, en orden y con su maestro', () => {
  assert.deepEqual(slots('2026-12-21'), [{ classTimeId: 'y-lun', timeSlot: '07:00', professionalId: 'carlos' }]);
  assert.deepEqual(slots('2026-12-16'), [{ classTimeId: 'y-mie', timeSlot: '19:30', professionalId: 'ana' }]);
  assert.deepEqual(slots('2026-12-15'), []);
  const varias = [clase('t', 'yoga', 2, '18:00', 'ana'), clase('m', 'yoga', 2, '08:30', 'carlos')];
  assert.deepEqual(
    slots('2026-12-15', { classTimes: varias }).map(s => s.timeSlot),
    ['08:30', '18:00']
  );
});

test('R5.4, R6.9 — classSlotsFor: sin las canceladas ni las de maestros ocultos', () => {
  const cancelada: ClassCancellation = { id: 'x', classTimeId: 'y-lun', classDate: '2026-12-21' };
  assert.deepEqual(slots('2026-12-21', { cancellations: [cancelada] }), []);
  // La cancelación es solo de esa fecha
  assert.equal(slots('2026-12-28', { cancellations: [cancelada] }).length, 1);
  assert.deepEqual(slots('2026-12-21', { activePros: ['ana'] }), []);
});

test('R5.12 — classSlotsFor: hoy solo las clases que todavía no empiezan', () => {
  const hoy = (nowMinutes: number) => slots(HOY, { now: { todayKey: HOY, nowMinutes } });
  assert.equal(hoy(6 * 60 + 59).length, 1); // 6:59, la de las 7:00 todavía no llega
  assert.equal(hoy(7 * 60).length, 0); // a la hora
  assert.equal(hoy(7 * 60 + 1).length, 0); // después
  // Otro día salen todas, y una fecha pasada ninguna
  assert.equal(slots('2026-12-21', { now: { todayKey: HOY, nowMinutes: 23 * 60 } }).length, 1);
  assert.equal(slots('2026-12-07').length, 0);
});

test('R1.4 — classSlotsFor: sin horas si la clase se quedó sin sucursal o es de otra', () => {
  assert.deepEqual(slots('2026-12-21', { location: { ok: false }, selected: 'A' }), []);
  assert.deepEqual(slots('2026-12-21', { location: { ok: true, locationId: 'A' }, selected: 'B' }), []);
  assert.equal(slots('2026-12-21', { location: { ok: true, locationId: 'A' }, selected: 'A' }).length, 1);
});

test('R5.12 — mexicoNow da el día y los minutos de Ciudad de México', () => {
  // 15 dic 2026 03:30 UTC = 14 dic 21:30 en Ciudad de México (UTC-6)
  assert.deepEqual(mexicoNow(new Date('2026-12-15T03:30:00Z')), { todayKey: '2026-12-14', nowMinutes: 21 * 60 + 30 });
  // Cerca de la medianoche
  assert.deepEqual(mexicoNow(new Date('2026-12-15T05:59:00Z')), { todayKey: '2026-12-14', nowMinutes: 23 * 60 + 59 });
  assert.deepEqual(mexicoNow(new Date('2026-12-15T06:00:00Z')), { todayKey: '2026-12-15', nowMinutes: 0 });
});

test('R1.2, R1.9 — classTimesFromForm: una fila por día, y sin días un error', () => {
  const r = classTimesFromForm({ businessId: 'n', serviceId: 'yoga', weekdays: [3, 1, 3], timeSlot: '07:00', professionalId: 'carlos' });
  assert.ok('rows' in r);
  assert.deepEqual(r.rows, [
    { businessId: 'n', serviceId: 'yoga', weekday: 1, timeSlot: '07:00', professionalId: 'carlos' },
    { businessId: 'n', serviceId: 'yoga', weekday: 3, timeSlot: '07:00', professionalId: 'carlos' }
  ]);
  assert.deepEqual(
    classTimesFromForm({ businessId: 'n', serviceId: 'yoga', weekdays: [], timeSlot: '07:00', professionalId: 'carlos' }),
    { error: 'Elige al menos un día.' }
  );
});

test('R1.7 — classEndsAfterMidnight', () => {
  assert.equal(classEndsAfterMidnight('23:00', 60), false);
  assert.equal(classEndsAfterMidnight('23:00', 61), true);
  assert.equal(classEndsAfterMidnight('23:30', 90), true);
});

test('R1.6 — fixedClassOverlap: el mismo maestro el mismo día, con la duración de cada clase', () => {
  // Box Matutino de Ana el lunes 7:00 (90 min); otra clase de Ana el lunes 8:00 se cruza
  assert.equal(
    fixedClassOverlap({ serviceId: 'yoga', weekday: 1, timeSlot: '08:00', professionalId: 'ana' }, CLASES, SERVICIOS, MAESTROS),
    'Ana ya tiene Box Matutino a las 7:00 a.m. ese día.'
  );
  // A las 8:30 ya terminó
  assert.equal(
    fixedClassOverlap({ serviceId: 'yoga', weekday: 1, timeSlot: '08:30', professionalId: 'ana' }, CLASES, SERVICIOS, MAESTROS),
    null
  );
  // Otro día u otro maestro, no
  assert.equal(fixedClassOverlap({ serviceId: 'yoga', weekday: 2, timeSlot: '07:00', professionalId: 'ana' }, CLASES, SERVICIOS, MAESTROS), null);
  // Al cambiar una clase, no choca consigo misma
  assert.equal(fixedClassOverlap({ id: 'b-lun', serviceId: 'box', weekday: 1, timeSlot: '07:30', professionalId: 'ana' }, CLASES, SERVICIOS, MAESTROS), null);
  // "a la" con la 1
  const una = [clase('u', 'yoga', 4, '13:00', 'carlos')];
  assert.equal(
    fixedClassOverlap({ serviceId: 'box', weekday: 4, timeSlot: '12:30', professionalId: 'carlos' }, una, SERVICIOS, MAESTROS),
    'Carlos ya tiene Yoga a la 1:00 p.m. ese día.'
  );
});

test('R4.2 — cancelDateError: hoy antes de la hora sí; después, ayer u otro día no', () => {
  const lunes = CLASES[0]; // 7:00
  const msg = 'Esa clase ya pasó o no es día de esa clase.';
  assert.equal(cancelDateError(HOY, lunes, HOY, 6 * 60), '');
  assert.equal(cancelDateError(HOY, lunes, HOY, 7 * 60), msg);
  assert.equal(cancelDateError('2026-12-07', lunes, HOY, 0), msg);
  assert.equal(cancelDateError('2026-12-15', lunes, HOY, 0), msg);
  assert.equal(cancelDateError('2026-12-21', lunes, HOY, 23 * 60), '');
});

test('R2.1, R2.2 — bookingsOfClassTime: las próximas de esa clase fija, también las que la juntan con otro servicio', () => {
  const lunes = CLASES[0];
  const futura = cita('2026-12-21', '07:00', ['yoga'], 'carlos');
  const junta = cita('2026-12-28', '07:00', ['yoga', 'corte'], 'carlos');
  const deHoyYaPaso = cita(HOY, '07:00', ['yoga'], 'carlos');
  const otraHora = cita('2026-12-21', '08:00', ['yoga'], 'carlos');
  const otroServicio = cita('2026-12-21', '07:00', ['box'], 'ana');
  const otroDia = cita('2026-12-16', '07:00', ['yoga'], 'carlos');
  const todas = [futura, junta, deHoyYaPaso, otraHora, otroServicio, otroDia];
  assert.deepEqual(bookingsOfClassTime(todas, lunes, AHORA).map(b => b.id), [futura.id, junta.id]);
  // De hoy antes de la hora, sí
  assert.deepEqual(
    bookingsOfClassTime([deHoyYaPaso], lunes, { todayKey: HOY, nowMinutes: 6 * 60 }).map(b => b.id),
    [deHoyYaPaso.id]
  );
  // Con fecha: solo las de esa fecha, aunque ya haya pasado la hora (la lista de la cancelación)
  assert.deepEqual(bookingsOfClassTime(todas, lunes, AHORA, '2026-12-28').map(b => b.id), [junta.id]);
});

test('R2.3 — bookingsOutsideClassTimes: las próximas de la clase que no caen en sus clases fijas', () => {
  const dentro = cita('2026-12-21', '07:00', ['yoga'], 'carlos');
  const fuera = cita('2026-12-22', '09:00', ['yoga'], 'carlos');
  const pasada = cita('2026-12-08', '09:00', ['yoga'], 'carlos');
  const otra = cita('2026-12-22', '09:00', ['box'], 'ana');
  assert.deepEqual(
    bookingsOutsideClassTimes([dentro, fuera, pasada, otra], 'yoga', CLASES, AHORA).map(b => b.id),
    [fuera.id]
  );
});

test('R4.4 — isCancelledClassBooking, también en una cita de hace 10 días', () => {
  const cancelaciones: ClassCancellation[] = [
    { id: 'x1', classTimeId: 'y-lun', classDate: '2026-12-21' },
    { id: 'x2', classTimeId: 'y-lun', classDate: '2026-12-07' } // hace 7 días
  ];
  assert.equal(isCancelledClassBooking(cita('2026-12-21', '07:00', ['yoga'], 'carlos'), CLASES, cancelaciones), true);
  assert.equal(isCancelledClassBooking(cita('2026-12-04', '07:00', ['yoga'], 'carlos'), CLASES, [
    { id: 'x3', classTimeId: 'y-lun', classDate: '2026-12-04' }
  ]), false); // 4 de diciembre es viernes: no es de la clase del lunes
  const hace10 = cita('2026-12-07', '07:00', ['yoga'], 'carlos');
  assert.equal(isCancelledClassBooking(hace10, CLASES, cancelaciones), true);
  assert.equal(isCancelledClassBooking(cita('2026-12-21', '07:00', ['box'], 'ana'), CLASES, cancelaciones), false);
  assert.equal(isCancelledClassBooking(cita('2026-12-28', '07:00', ['yoga'], 'carlos'), CLASES, cancelaciones), false);
});

test('R5.7 — teacherBusyWithClass: las horas que se cruzan con su clase fija ese día', () => {
  // Ana: Box Matutino el lunes 7:00 a 8:30
  assert.equal(teacherBusyWithClass('ana', '2026-12-21', '08:00', 30, CLASES, SERVICIOS, []), true);
  assert.equal(teacherBusyWithClass('ana', '2026-12-21', '06:30', 30, CLASES, SERVICIOS, []), false);
  assert.equal(teacherBusyWithClass('ana', '2026-12-21', '06:30', 31, CLASES, SERVICIOS, []), true);
  assert.equal(teacherBusyWithClass('ana', '2026-12-21', '08:30', 60, CLASES, SERVICIOS, []), false);
  assert.equal(teacherBusyWithClass('ana', '2026-12-22', '08:00', 30, CLASES, SERVICIOS, []), false);
  assert.equal(teacherBusyWithClass('carlos', '2026-12-21', '08:00', 30, CLASES, SERVICIOS, []), false);
  // Si esa fecha está cancelada, queda libre
  assert.equal(
    teacherBusyWithClass('ana', '2026-12-21', '08:00', 30, CLASES, SERVICIOS, [{ id: 'x', classTimeId: 'b-lun', classDate: '2026-12-21' }]),
    false
  );
});

test('R1.1 — sortClassTimes: de lunes a domingo, y por hora', () => {
  const lista = [
    clase('dom', 'yoga', 0, '09:00', 'ana'),
    clase('lun-tarde', 'yoga', 1, '18:00', 'ana'),
    clase('sab', 'yoga', 6, '09:00', 'ana'),
    clase('lun-temprano', 'yoga', 1, '07:00', 'ana')
  ];
  assert.deepEqual(sortClassTimes(lista).map(c => c.id), ['lun-temprano', 'lun-tarde', 'sab', 'dom']);
  assert.equal(lista[0].id, 'dom', 'no cambia la lista original');
});

test('R1.2 a R6.10 — classErrorMessage da el texto de cada código', () => {
  const casos: [string, string][] = [
    ['class_duplicate', 'Esa clase ya está ese día a esa hora.'],
    ['class_overlap: Carlos ya tiene Box Matutino a las 7:00 a.m. ese día.', 'Carlos ya tiene Box Matutino a las 7:00 a.m. ese día.'],
    ['class_needs_capacity', 'Primero pon cuántos lugares tiene esta clase: Dueño o Gerencia lo hacen en Servicios.'],
    ['class_keeps_capacity', 'Esta clase tiene horario fijo: necesita sus lugares por clase.'],
    ['class_needs_location', 'Esta clase necesita una sucursal: Dueño o Gerencia la eligen en Servicios.'],
    ['teacher_not_available', 'Elige un maestro activo de esa sucursal.'],
    ['class_after_midnight', 'La clase terminaría después de la medianoche.'],
    ['one_change_at_a_time', 'Cambia primero el maestro y luego el día o la hora.'],
    ['invalid_cancel_date', 'Esa clase ya pasó o no es día de esa clase.'],
    ['class_already_cancelled', 'Esa fecha ya estaba cancelada.'],
    ['invalid_restore_date', 'Esa clase ya pasó: no se puede reactivar.'],
    ['not_a_class_time', 'Esa hora ya no está disponible. Elige otra.'],
    ['past_time', 'Esa hora ya no está disponible. Elige otra.'],
    ['class_alone', 'Esta clase se aparta sola: quita lo demás para elegirla.'],
    ['invalid_class', 'No se pudo guardar: la clase o el maestro no son de este negocio, o tu plan no incluye clases fijas. Recarga la página.'],
    ['too_many_classes', 'Llegaste al límite de 300 clases fijas: quita alguna antes de agregar otra.'],
    ['too_many_cancellations', 'Llegaste al límite de 500 fechas canceladas: reactiva alguna antes de cancelar otra.'],
    ['class_changes_limit', 'Hiciste muchos cambios seguidos. Espera unos minutos.'],
    ['deadlock detected', 'Alguien cambió esta clase al mismo tiempo. Intenta de nuevo.'],
    ['new row violates row-level security policy for table "class_times"', 'No tienes permiso para cambiar esta clase, o alguien ya la cambió. Recarga la página.'],
    ['not_saved', 'No tienes permiso para cambiar esta clase, o alguien ya la cambió. Recarga la página.']
  ];
  for (const [codigo, texto] of casos) assert.equal(classErrorMessage(codigo), texto, codigo);
  // Un error que no es de clases fijas no tiene texto propio
  assert.equal(classErrorMessage('Failed to fetch'), '');
  assert.equal(classErrorMessage(''), '');
});

test('R3.2, R3.4 — teacherCanEditClass: la clase fija y su servicio con su nombre', () => {
  const lunes = CLASES[0]; // de Carlos
  assert.equal(teacherCanEditClass('carlos', lunes, servicio('yoga', { professionalId: 'carlos' })), true);
  assert.equal(teacherCanEditClass('carlos', lunes, servicio('yoga', { professionalId: null })), false);
  assert.equal(teacherCanEditClass('carlos', lunes, servicio('yoga', { professionalId: 'ana' })), false);
  assert.equal(teacherCanEditClass('ana', lunes, servicio('yoga', { professionalId: 'ana' })), false);
  assert.equal(teacherCanEditClass(null, lunes, servicio('yoga', { professionalId: 'carlos' })), false);
});

test('R2.7 — fixedClassesNotice: servicio y maestro con 0, 1 y 3 clases fijas y citas', () => {
  const yoga = CLASES.filter(c => c.serviceId === 'yoga'); // 2
  const tres = [...yoga, clase('y-vie', 'yoga', 5, '07:00', 'carlos')];
  const citas3 = [
    cita('2026-12-21', '07:00', ['yoga'], 'carlos'),
    cita('2026-12-16', '19:30', ['yoga'], 'ana'),
    cita('2026-12-18', '07:00', ['yoga'], 'carlos'),
    cita('2026-12-07', '07:00', ['yoga'], 'carlos') // pasada, no cuenta
  ];
  assert.equal(fixedClassesNotice('servicio', 'Yoga', [], citas3, AHORA), null);
  assert.equal(
    fixedClassesNotice('servicio', 'Yoga', tres, citas3, AHORA),
    'Esta clase tiene 3 clases fijas: se quitarán con ella. Sus 3 citas próximas no se cancelan solas.'
  );
  assert.equal(
    fixedClassesNotice('servicio', 'Yoga', [CLASES[0]], citas3, AHORA),
    'Esta clase tiene 1 clase fija: se quitará con ella. Su cita próxima no se cancela sola.'
  );
  assert.equal(
    fixedClassesNotice('servicio', 'Yoga', [CLASES[0]], [], AHORA),
    'Esta clase tiene 1 clase fija: se quitará con ella. No tiene citas próximas.'
  );
  assert.equal(
    fixedClassesNotice('maestro', 'Carlos', tres.filter(c => c.professionalId === 'carlos'), citas3, AHORA),
    'Carlos tiene 2 clases fijas: dejarán de ofrecerse hasta que las pases a otro maestro en «Clases». Sus 2 citas próximas no se cancelan solas.'
  );
  assert.equal(
    fixedClassesNotice('maestro', 'Ana', [CLASES[1]], [], AHORA),
    'Ana tiene 1 clase fija: dejará de ofrecerse hasta que la pases a otro maestro en «Clases». No tiene citas próximas.'
  );
  assert.equal(
    fixedClassesNotice('maestro', 'Carlos', tres, [], AHORA),
    'Carlos tiene 3 clases fijas: dejarán de ofrecerse hasta que las pases a otro maestro en «Clases». No tienen citas próximas.'
  );
});

test('R1.6, R2.1, R4.3 — esTime, esAt, esWeekdayPlural y esDate escriben igual que la base', () => {
  assert.equal(esTime('07:00'), '7:00 a.m.');
  assert.equal(esTime('12:00'), '12:00 p.m.');
  assert.equal(esTime('00:30'), '12:30 a.m.');
  assert.equal(esAt('07:00'), 'a las 7:00 a.m.');
  assert.equal(esAt('13:00'), 'a la 1:00 p.m.');
  assert.equal(esAt('01:30'), 'a la 1:30 a.m.');
  assert.equal(esAt('12:00'), 'a las 12:00 p.m.');
  assert.equal(esWeekdayPlural(1), 'los lunes');
  assert.equal(esWeekdayPlural(6), 'los sábados');
  assert.equal(esWeekdayPlural(0), 'los domingos');
  assert.equal(esDate('2026-12-21'), 'lunes 21 de diciembre');
  assert.equal(esDate('2026-12-22'), 'martes 22 de diciembre');
  assert.equal(esDate('2026-12-19'), 'sábado 19 de diciembre');
  assert.equal(esDate('2027-01-03'), 'domingo 3 de enero');
});

test('R5.5 — canAddService: una clase fija se aparta sola', () => {
  const yoga = servicio('yoga');
  const corte = servicio('corte');
  const aviso = 'Esta clase se aparta sola: quita lo demás para elegirla.';
  assert.deepEqual(canAddService([], yoga, CLASES), { ok: true, message: '' });
  assert.deepEqual(canAddService([corte], yoga, CLASES), { ok: false, message: aviso });
  assert.deepEqual(canAddService([yoga], corte, CLASES), { ok: false, message: aviso });
  assert.deepEqual(canAddService([corte], servicio('otro'), CLASES), { ok: true, message: '' });
  // Quitar la que ya está elegida siempre se puede
  assert.deepEqual(canAddService([yoga], yoga, CLASES), { ok: true, message: '' });
});

test('R2.6 — bookingsOverlappingTeacherClass: citas libres del maestro que se cruzan', () => {
  const nueva = clase('n', 'yoga', 2, '18:00', 'carlos'); // martes 18:00 a 19:00
  const cruza = cita('2026-12-15', '18:30', ['corte'], 'carlos', 30);
  const antes = cita('2026-12-15', '17:00', ['corte'], 'carlos', 60); // termina a las 18:00
  const otroMaestro = cita('2026-12-15', '18:30', ['corte'], 'ana', 30);
  const pasada = cita('2026-12-08', '18:30', ['corte'], 'carlos', 30);
  const deLaClase = cita('2026-12-15', '18:00', ['yoga'], 'carlos');
  const todas = [cruza, antes, otroMaestro, pasada, deLaClase];
  assert.deepEqual(bookingsOverlappingTeacherClass(todas, nueva, SERVICIOS, AHORA).map(b => b.id), [cruza.id]);
  // Con el día o la hora cambiados, o con otro maestro
  assert.deepEqual(bookingsOverlappingTeacherClass(todas, { ...nueva, timeSlot: '17:30' }, SERVICIOS, AHORA).map(b => b.id), [antes.id]);
  assert.deepEqual(bookingsOverlappingTeacherClass(todas, { ...nueva, weekday: 3 }, SERVICIOS, AHORA), []);
  assert.deepEqual(bookingsOverlappingTeacherClass(todas, { ...nueva, professionalId: 'ana' }, SERVICIOS, AHORA).map(b => b.id), [otroMaestro.id]);
});

test('R1.1 — canSeeClassesTab: solo negocios de clases con plan Completa, y no para el Maestro', () => {
  assert.equal(isClassBusiness('estudio'), true);
  for (const role of ['owner', 'manager', 'reception'] as const) {
    assert.equal(canSeeClassesTab(role, 'completa', true), true, role);
    assert.equal(canSeeClassesTab(role, 'basica', true), false, role);
    assert.equal(canSeeClassesTab(role, 'completa', false), false, role);
  }
  assert.equal(canSeeClassesTab('teacher', 'completa', true), false);
  assert.equal(canSeeClassesTab(null, 'completa', true), false);
});

test('R4.4 — addDaysKey suma y resta días sin la zona del celular', () => {
  assert.equal(addDaysKey('2026-12-15', -60), '2026-10-16');
  assert.equal(addDaysKey('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysKey('2028-03-01', -1), '2028-02-29');
});

test('R4.2, R4.6 — nextClassDates y upcomingCancellations solo dan fechas próximas de su día', () => {
  const lunes: ClassTime = { id: 'ct1', serviceId: 's1', weekday: 1, timeSlot: '07:00', professionalId: 'p1' };
  // Lunes 21 de diciembre a las 8:00: la de hoy ya pasó
  const ahora = { todayKey: '2026-12-21', nowMinutes: 8 * 60 };
  assert.deepEqual(nextClassDates(lunes, ahora, 3), ['2026-12-28', '2027-01-04', '2027-01-11']);
  assert.deepEqual(nextClassDates(lunes, { todayKey: '2026-12-21', nowMinutes: 6 * 60 }, 1), ['2026-12-21']);
  const fechas = [
    { id: 'x1', classTimeId: 'ct1', classDate: '2027-01-04' },
    { id: 'x2', classTimeId: 'ct1', classDate: '2026-12-21' },
    { id: 'x3', classTimeId: 'otra', classDate: '2026-12-28' },
    { id: 'x4', classTimeId: 'ct1', classDate: '2026-12-28' }
  ];
  assert.deepEqual(upcomingCancellations(lunes, fechas, ahora).map(x => x.id), ['x4', 'x1']);
});

test('R1.4 — activeLocationIds: solo las sucursales activas cuentan para la sucursal de la clase', () => {
  const sucursales = [{ id: 'l1', active: true }, { id: 'l2', active: false }];
  assert.deepEqual(activeLocationIds(sucursales), ['l1']);
  // Una activa y otra oculta: la clase sin sucursal es de la activa, no "necesita sucursal"
  assert.deepEqual(classLocationOf({ locationId: null }, activeLocationIds(sucursales)), { ok: true, locationId: 'l1' });
  // Solo una oculta: la clase es de todo el negocio
  assert.deepEqual(classLocationOf({ locationId: null }, activeLocationIds([{ id: 'l2', active: false }])), { ok: true, locationId: null });
});
