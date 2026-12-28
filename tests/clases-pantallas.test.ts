// Pruebas de las pantallas de clases con horario fijo: leen los archivos. Spec: .kiro/specs/22-clases-fijas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const leer = (archivo: string): string => fs.readFileSync(path.join(process.cwd(), archivo), 'utf8');

const datos = leer('services/dataService.ts');
const panel = leer('pages/admin/AdminDashboard.tsx');
const clases = leer('pages/admin/AdminClasses.tsx');
const equipo = leer('pages/admin/AdminProfessionals.tsx');
const recordatorios = leer('pages/admin/AdminReminders.tsx');
const accesos = leer('pages/admin/AdminAccess.tsx');
const reservas = leer('pages/user/BookingPage.tsx');
const reagendar = leer('pages/admin/AdminReschedule.tsx');

// El cuerpo de una función exportada de dataService.ts, hasta la siguiente
const funcion = (nombre: string): string => {
  const inicio = datos.indexOf(`export const ${nombre} = `);
  assert.ok(inicio >= 0, `no está ${nombre}`);
  const fin = datos.indexOf('\nexport const ', inicio + 1);
  return datos.slice(inicio, fin < 0 ? undefined : fin);
};

// ---------------- Tarea 5: datos ----------------

test('R1.2 — saveClassTimes manda todas las filas en un solo insert', () => {
  const cuerpo = funcion('saveClassTimes');
  assert.equal((cuerpo.match(/supabaseRequest\(/g) || []).length, 1);
  assert.match(cuerpo, /method: 'POST'/);
  assert.match(cuerpo, /body: rows\.map\(/);
});

test('R4.4 — getClassCancellations trae desde la fecha que recibe', () => {
  const cuerpo = funcion('getClassCancellations');
  assert.match(cuerpo, /fromKey: string/);
  assert.match(cuerpo, /class_date=gte\.\$\{fromKey\}/);
});

test('R5.11 — createBooking regresa el maestro que guardó el servidor', () => {
  const cuerpo = funcion('createBooking');
  assert.match(cuerpo, /professionalId\?: string \| null; professionalName\?: string/);
  assert.match(cuerpo, /return \{ id, folio, professionalId, professionalName \}/);
});

// ---------------- Tarea 6: panel ----------------

test('R1.1, R3.1 — la pestaña Clases usa canSeeClassesTab y "Mi horario" va solo en negocios de clases', () => {
  assert.match(panel, /canSeeClassesTab\(/);
  assert.match(panel, /activeTab === 'myschedule' && isTeacher && !tours && classBusiness/);
  assert.match(panel, /teacherId=\{myProfessionalId\}/);
  assert.match(clases, /classTimes\.filter\(c => c\.professionalId === teacherId\)/);
});

test('R1.2 — en Servicios, class_keeps_capacity se dice con classErrorMessage', () => {
  assert.match(panel, /class_keeps_capacity/);
  assert.match(panel, /classErrorMessage\(e\.message\)/);
});

test('R4.4 — el panel pide las fechas canceladas desde hoy menos 60 días', () => {
  assert.match(panel, /getClassCancellations\(business\.id, addDaysKey\(mexicoNow\(new Date\(\)\)\.todayKey, -60\)\)/);
});

test('R2.6, R4.6, R2.1, R2.8 — AdminClasses: cruces, fechas canceladas, citas que pasaron y el aviso de solo hora', () => {
  assert.ok((clases.match(/bookingsOverlappingTeacherClass\(/g) || []).length >= 2, 'falta revisar los cruces');
  assert.match(clases, /upcomingCancellations\(/);
  assert.match(clases, /WhatsApp/);
  assert.match(clases, /Las fechas canceladas siguen canceladas con la hora nueva\./);
});

test('R6.9, R1.4, R1.9, R1.10, R3.5, R2.4 — AdminClasses: marcas, listas vacías, días y última clase fija', () => {
  assert.match(clases, /Maestro oculto/);
  assert.match(clases, /Necesita sucursal/);
  assert.match(clases, /classLocationOf\(/);
  assert.match(clases, /HourSelect/);
  assert.match(clases, /classTimesFromForm\(/);
  assert.match(clases, /Todavía no hay clases fijas\./);
  assert.match(clases, /No tienes clases fijas\./);
  assert.match(clases, /Esta clase volverá a apartarse en cualquier hora libre de su maestro\./);
});

test('R3.4 — en "Mi horario" los botones salen con teacherCanEditClass, y los errores pasan por classErrorMessage', () => {
  assert.match(clases, /teacherCanEditClass\(/);
  assert.match(clases, /classErrorMessage\(/);
});

test('R4.4 — Citas y Recordatorios marcan las citas de una fecha cancelada', () => {
  assert.match(panel, /isCancelledClassBooking\(booking, classTimes, classCancellations\)/);
  assert.match(recordatorios, /isCancelledClassBooking\(/);
  assert.match(recordatorios, /Clase cancelada este día/);
  // Sin "Recordar" ni "Mandar otra vez", y fuera de la cuenta de pending
  assert.match(recordatorios, /cancelledClass\(b\) \? null :/);
  assert.match(recordatorios, /const pending = [^\n]*!cancelledClass\(/);
});

test('R6.9 — Accesos: la casilla sigue igual, la línea chica en negocios de clases y el aviso de ficha con clases fijas', () => {
  assert.match(accesos, /Borrar también su ficha de Equipo\{entry\.professionalName \? ` \(\$\{entry\.professionalName\}\)` : ''\}\./);
  assert.match(accesos, /Si ya tuvo citas o tiene clases fijas, la ficha se queda/);
  assert.match(accesos, /Su ficha se quedó porque tiene clases fijas: pásalas a otro maestro\./);
});

test('R2.7 — Eliminar servicio y Ocultar ficha avisan con fixedClassesNotice', () => {
  assert.match(panel, /fixedClassesNotice\(\s*'servicio'/);
  assert.match(equipo, /fixedClassesNotice\('maestro'/);
});

// ---------------- Tarea 7: página de reservas y reagendado ----------------

test('R5.8, R5.12, R1.4, R5.7 — la página pide las clases fijas solo en negocios de clases y usa classSlotsFor', () => {
  assert.match(reservas, /if \(!isClassBusiness\(business\.category\)\) return/);
  assert.match(reservas, /classSlotsFor\(/);
  assert.match(reservas, /mexicoNow\(new Date\(\)\)/);
  assert.match(reservas, /classLocationOf\(/);
  // R5.7 (no se cruzan con clases fijas del maestro) se prueba con casos en tests/disponibilidad.test.ts
  assert.match(reservas, /openDaySlots\(\{[\s\S]*?classTimes,\s+cancellations: classCancellations,/);
});

test('R5.1, R5.4 — en la tira de fechas, los días sin clase fija dicen "Sin clase"', () => {
  assert.match(reservas, /Sin clase/);
  assert.match(reservas, /fixedSlotsOn\(date\)\.length === 0/);
});

test('R5.13 — la carga de clases fijas va dentro del try de initData', () => {
  const inicio = reservas.indexOf('const initData = async');
  const bloque = reservas.slice(inicio, reservas.indexOf('useEffect(', inicio));
  const enTry = bloque.slice(bloque.indexOf('try {'), bloque.indexOf('} catch'));
  assert.match(enTry, /await loadClassData\(\)/);
  assert.match(bloque.slice(bloque.indexOf('} catch')), /setLoadError\(true\)/);
});

test('R5.6 — en una clase fija no se usa isDayOff', () => {
  assert.match(reservas, /\{!fixedClass && isDayOff \?/);
  const camino = reservas.slice(reservas.indexOf('if (fixedClass) {'), reservas.indexOf('// Minutos de la cita'));
  assert.ok(camino.length > 0);
  assert.doesNotMatch(camino, /offDays/);
});

test('R5.10, R5.12 — con los errores de clase fija vuelve a cargar y regresa a la hora, no al paso pro', () => {
  for (const codigo of ['not_a_class_time', 'past_time', 'teacher_not_available', 'invalid_professional']) {
    assert.match(reservas, new RegExp(`'${codigo}'`));
  }
  const recarga = reservas.slice(reservas.indexOf('const reloadClassSlots'), reservas.indexOf('const totalPrice'));
  assert.match(recarga, /setStep\('time'\)/);
  assert.doesNotMatch(recarga, /setStep\('pro'\)/);
  assert.equal((reservas.match(/fixedClass && CLASS_SLOT_ERRORS\.includes\(code\)/g) || []).length, 2);
});

test('R5.11 — al apartar, el boleto usa el maestro que regresa createBooking', () => {
  assert.match(reservas, /created\.professionalId !== undefined \? created\.professionalId/);
  assert.match(reservas, /professionalId: savedProId/);
});

test('R5.9 — al reagendar una clase fija no se bloquea por maestro oculto ni dice "Con <anterior>", y lee el maestro nuevo', () => {
  assert.match(reservas, /if \(reschedule && !fixedClass && \(\(reschedule\.ticket\.professionalId/);
  assert.match(reservas, /reschedule\.ticket\.professionalName && !fixedClass &&/);
  assert.match(reservas, /getMyBookings\(business\.id, reschedule\.phone\)/);
});

test('R5.5, R5.3 — toggleService usa canAddService y la tarjeta dice "Horario fijo"', () => {
  assert.match(reservas, /canAddService\(selectedServices, service, classTimes\)/);
  assert.match(reservas, /Horario fijo/);
});

test('R5.3, R5.7, R5.10 — AdminReschedule: sin "Con quién" en clases fijas, maestro de la clase y recarga', () => {
  assert.match(reagendar, /hasPros && !fixedClass && \(/);
  assert.match(reagendar, /savedProId = fixedClass \? fixedProOf\(time\)/);
  assert.match(reagendar, /teacherBusyWithClass\(/);
  assert.match(reagendar, /code === 'not_a_class_time' \|\| code === 'past_time'/);
  assert.match(reagendar, /classSlotsFor\(/);
  assert.match(reagendar, /classLocationOf\(/);
});

// ---------------- Revisión en frío ----------------

test('R1.4 — la página, el reagendado y Clases cuentan solo las sucursales activas', () => {
  for (const [nombre, texto] of [['BookingPage', reservas], ['AdminReschedule', reagendar], ['AdminClasses', clases]] as const) {
    assert.match(texto, /activeLocationIds\(locations\)/, nombre);
    assert.doesNotMatch(texto, /classLocationOf\([^)]*locations\.map\(/, nombre);
  }
});

test('R5.1, R5.4, R5.3 — los días sin clase se ven apagados y cada hora dice "con <maestro>"', () => {
  assert.match(reservas, /noClass && !isSelected \? ' opacity-40'/);
  assert.match(reservas, /fixedClass \? `con \$\{pro\.name/);
  assert.match(reagendar, />con \{teacher\.name/);
});

test('R5.9 — AdminReschedule lee el maestro de la cita nueva después de reagendar una clase fija', () => {
  assert.match(reagendar, /getBookingProfessional\(businessId, newId\)/);
  assert.match(funcion('getBookingProfessional'), /select=professional_id/);
  assert.match(reagendar, /professionalId: savedProId/);
});

test('Un cambio de la clase al mismo tiempo (deadlock) se dice con classErrorMessage al apartar y reagendar', () => {
  // Solo en clases fijas: en una cita normal los mensajes siguen igual
  assert.match(reagendar, /\(fixedClass && classErrorMessage\(code\)\) \|\| errorText\(code\)/);
  assert.match(reservas, /\(fixedClass && classErrorMessage\(code\)\) \|\| w\('No pudimos guardar tu cita/);
  assert.match(reservas, /\(fixedClass && classErrorMessage\(code\)\) \|\| w\('No pudimos reagendar tu cita/);
});

test('R1.6, R1.7 — AdminClasses avisa antes de guardar con fixedClassOverlap y classEndsAfterMidnight', () => {
  assert.match(clases, /fixedClassOverlap\(r, classTimes, services, professionals\)/);
  assert.match(clases, /classEndsAfterMidnight\(/);
  assert.equal((clases.match(/const early = precheck\(/g) || []).length, 2);
});
