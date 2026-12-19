// ¿El negocio es de clases? Los estudios de pole, yoga o baile apartan clases con cupo y maestro;
// los demás giros son negocios de citas y no ven nada de clases ni de maestros.
// Sin imports a propósito (solo tipos): así las pruebas lo pueden cargar sin constants.ts (spec #23).
// La base usa el mismo criterio (category = 'estudio') al dar el nivel Maestro (add_business_admin, spec #25) y en las
// clases fijas (spec #22): si cambia esta lista, cambian también en supabase/schema.sql.

import type { Booking, ClassCancellation, ClassTime, Professional, Service } from '../types';

export const CLASS_CATEGORIES: readonly string[] = ['estudio'];

export const isClassBusiness = (category: string | null | undefined): boolean =>
  typeof category === 'string' && CLASS_CATEGORIES.includes(category);

// ---------------------------------------------------------------
// Clases con horario fijo semanal (spec #22)
// La base de datos aplica las mismas reglas; aquí se usan para que la página y el panel no ofrezcan
// lo que la base rechazaría. Días: 0 = domingo … 6 = sábado, como en JavaScript y en Postgres.
// ---------------------------------------------------------------

// "AAAA-MM-DD" más (o menos) días, sin pasar por la zona horaria del celular
export const addDaysKey = (dateKey: string, days: number): string => {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
};

// Las próximas fechas (desde hoy) que caen en el día de una clase fija y todavía no llegan, para cancelar una (R4.2)
export const nextClassDates = (classTime: ClassTime, now: MexicoNow, count: number): string[] => {
  const dates: string[] = [];
  for (let i = 0; dates.length < count && i < 7 * count + 7; i++) {
    const key = addDaysKey(now.todayKey, i);
    if (weekdayOf(key) === classTime.weekday && isUpcoming(key, classTime.timeSlot, now)) dates.push(key);
  }
  return dates;
};

// Fechas canceladas próximas de una clase fija (R3.1, R4.6), en orden
export const upcomingCancellations = (
  classTime: ClassTime,
  cancellations: ClassCancellation[],
  now: MexicoNow
): ClassCancellation[] =>
  cancellations
    .filter(x => x.classTimeId === classTime.id && isUpcoming(x.classDate, classTime.timeSlot, now))
    .sort((a, b) => a.classDate.localeCompare(b.classDate));

// Fecha y minutos de ahora en Ciudad de México (todayKey "AAAA-MM-DD")
export interface MexicoNow {
  todayKey: string;
  nowMinutes: number;
}

export type ClassLocation = { ok: true; locationId: string | null } | { ok: false };

export interface ClassSlot {
  classTimeId: string;
  timeSlot: string;
  professionalId: string;
}

export interface NewClassTime {
  businessId: string;
  serviceId: string;
  weekday: number;
  timeSlot: string;
  professionalId: string;
}

const toMinutes = (slot: string): number => {
  const [h, m] = slot.split(':').map(Number);
  return h * 60 + m;
};

const dateKeyOf = (booking: Booking): string => booking.date.slice(0, 10);

const serviceIdsOf = (booking: Booking): string[] =>
  booking.serviceIds && booking.serviceIds.length > 0
    ? booking.serviceIds
    : (booking.selectedServices || []).map(s => s.id);

// ¿Es próxima? De una fecha futura, o de hoy cuya hora todavía no llega
const isUpcoming = (dateKey: string, slot: string, now: MexicoNow): boolean =>
  dateKey > now.todayKey || (dateKey === now.todayKey && toMinutes(slot) > now.nowMinutes);

// Lee "AAAA-MM-DD" como fecha local (new Date(texto) la leería en UTC y daría el día anterior)
export const weekdayOf = (dateKey: string): number => {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
};

export const hasFixedTimes = (serviceId: string, classTimes: ClassTime[]): boolean =>
  classTimes.some(c => c.serviceId === serviceId);

// Las sucursales que cuentan para la regla de R1.4: solo las activas, igual que class_location en la base
export const activeLocationIds = (locations: { id: string; active?: boolean }[]): string[] =>
  locations.filter(l => l.active !== false).map(l => l.id);

// Sucursal de la clase: la suya; si no tiene, la única sucursal activa; sin sucursales, todo el negocio;
// con 2 o más y sin sucursal, no existe (R1.4). La misma regla que la base.
export const classLocationOf = (
  service: { locationId?: string | null },
  activeLocationIds: string[]
): ClassLocation => {
  if (service.locationId) return { ok: true, locationId: service.locationId };
  if (activeLocationIds.length === 0) return { ok: true, locationId: null };
  if (activeLocationIds.length === 1) return { ok: true, locationId: activeLocationIds[0] };
  return { ok: false };
};

const isCancelledOn = (classTimeId: string, dateKey: string, cancellations: ClassCancellation[]): boolean =>
  cancellations.some(x => x.classTimeId === classTimeId && x.classDate === dateKey);

// De lunes a domingo, y por hora. No cambia la lista original.
export const sortClassTimes = (classTimes: ClassTime[]): ClassTime[] =>
  [...classTimes].sort((a, b) => (a.weekday + 6) % 7 - (b.weekday + 6) % 7 || a.timeSlot.localeCompare(b.timeSlot));

// Las horas de una clase fija en una fecha, con su maestro (R5.1, R5.3, R5.4, R5.12, R6.9, R1.4)
export const classSlotsFor = (
  serviceId: string,
  dateKey: string,
  classTimes: ClassTime[],
  cancellations: ClassCancellation[],
  activeProIds: string[],
  todayKey: string,
  nowMinutes: number,
  classLocation: ClassLocation,
  selectedLocationId: string | null
): ClassSlot[] => {
  if (!classLocation.ok) return [];
  if ((classLocation.locationId ?? null) !== (selectedLocationId ?? null)) return [];
  const weekday = weekdayOf(dateKey);
  const now = { todayKey, nowMinutes };
  return sortClassTimes(classTimes)
    .filter(
      c =>
        c.serviceId === serviceId &&
        c.weekday === weekday &&
        activeProIds.includes(c.professionalId) &&
        !isCancelledOn(c.id, dateKey, cancellations) &&
        isUpcoming(dateKey, c.timeSlot, now)
    )
    .map(c => ({ classTimeId: c.id, timeSlot: c.timeSlot, professionalId: c.professionalId }));
};

// Fecha y minutos de ahora en Ciudad de México, aunque el celular tenga otra zona
export const mexicoNow = (date: Date): MexicoNow => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '00';
  return {
    todayKey: `${get('year')}-${get('month')}-${get('day')}`,
    nowMinutes: (Number(get('hour')) % 24) * 60 + Number(get('minute'))
  };
};

// Una fila por día elegido (R1.2). Sin días, el error de R1.9 y no se llama a la base.
export const classTimesFromForm = (form: {
  businessId: string;
  serviceId: string;
  weekdays: number[];
  timeSlot: string;
  professionalId: string;
}): { rows: NewClassTime[] } | { error: string } => {
  const days = [...new Set(form.weekdays)].sort((a, b) => (a + 6) % 7 - (b + 6) % 7);
  if (days.length === 0) return { error: 'Elige al menos un día.' };
  return {
    rows: days.map(weekday => ({
      businessId: form.businessId,
      serviceId: form.serviceId,
      weekday,
      timeSlot: form.timeSlot,
      professionalId: form.professionalId
    }))
  };
};

export const classEndsAfterMidnight = (time: string, duration: number): boolean => toMinutes(time) + duration > 1440;

const overlaps = (startA: number, minutesA: number, startB: number, minutesB: number): boolean =>
  startA < startB + minutesB && startB < startA + minutesA;

const durationOf = (serviceId: string, services: Service[]): number =>
  services.find(s => s.id === serviceId)?.durationMinutes ?? 0;

// Hora con a.m./p.m.: "7:00 a.m." (igual que es_time de la base)
export const esTime = (slot: string): string => {
  const [h, m] = slot.split(':').map(Number);
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a.m.' : 'p.m.'}`;
};

// "a las 7:00 a.m.", pero "a la 1:30 p.m." (igual que es_at)
export const esAt = (slot: string): string => {
  const h = Number(slot.split(':')[0]);
  return `${h % 12 === 1 ? 'a la' : 'a las'} ${esTime(slot)}`;
};

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const WEEKDAYS_PLURAL = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const esWeekdayPlural = (weekday: number): string => `los ${WEEKDAYS_PLURAL[weekday]}`;

// "lunes 22 de diciembre"
export const esDate = (dateKey: string): string => {
  const [, m, d] = dateKey.split('-').map(Number);
  return `${WEEKDAYS[weekdayOf(dateKey)]} ${d} de ${MONTHS[m - 1]}`;
};

// ¿El maestro quedaría con dos clases fijas que se cruzan ese día? El texto de R1.6, o null.
// Con id (al cambiar una clase fija) no choca consigo misma.
export const fixedClassOverlap = (
  candidate: { id?: string; serviceId: string; weekday: number; timeSlot: string; professionalId: string },
  classTimes: ClassTime[],
  services: Service[],
  professionals: Professional[]
): string | null => {
  const start = toMinutes(candidate.timeSlot);
  const minutes = durationOf(candidate.serviceId, services);
  const other = sortClassTimes(classTimes).find(
    c =>
      c.id !== candidate.id &&
      c.professionalId === candidate.professionalId &&
      c.weekday === candidate.weekday &&
      overlaps(start, minutes, toMinutes(c.timeSlot), durationOf(c.serviceId, services))
  );
  if (!other) return null;
  const teacher = professionals.find(p => p.id === other.professionalId)?.name ?? 'El maestro';
  const title = services.find(s => s.id === other.serviceId)?.title ?? 'otra clase';
  return `${teacher} ya tiene ${title} ${esAt(other.timeSlot)} ese día.`;
};

// R4.2: solo fechas próximas que caen en el día de la clase
export const cancelDateError = (dateKey: string, classTime: ClassTime, todayKey: string, nowMinutes: number): string =>
  isUpcoming(dateKey, classTime.timeSlot, { todayKey, nowMinutes }) && weekdayOf(dateKey) === classTime.weekday
    ? ''
    : 'Esa clase ya pasó o no es día de esa clase.';

// ¿La cita es de esa clase fija? Trae su servicio (también si lo junta con otro), cae en su día y a su hora.
const isOfClassTime = (booking: Booking, classTime: ClassTime): boolean =>
  serviceIdsOf(booking).includes(classTime.serviceId) &&
  booking.timeSlot === classTime.timeSlot &&
  weekdayOf(dateKeyOf(booking)) === classTime.weekday;

// Las citas de una clase fija: las próximas, o con dateKey las de esa fecha (R2.1, R2.2, R4.4)
export const bookingsOfClassTime = (
  bookings: Booking[],
  classTime: ClassTime,
  now: MexicoNow,
  dateKey?: string
): Booking[] =>
  bookings.filter(
    b =>
      isOfClassTime(b, classTime) &&
      (dateKey ? dateKeyOf(b) === dateKey : isUpcoming(dateKeyOf(b), b.timeSlot, now))
  );

// Las citas próximas de la clase que no caen en ninguna de sus clases fijas (R2.3)
export const bookingsOutsideClassTimes = (
  bookings: Booking[],
  serviceId: string,
  classTimes: ClassTime[],
  now: MexicoNow
): Booking[] => {
  const own = classTimes.filter(c => c.serviceId === serviceId);
  return bookings.filter(
    b =>
      serviceIdsOf(b).includes(serviceId) &&
      isUpcoming(dateKeyOf(b), b.timeSlot, now) &&
      !own.some(c => isOfClassTime(b, c))
  );
};

// La marca "Clase cancelada este día" (R4.4)
export const isCancelledClassBooking = (
  booking: Booking,
  classTimes: ClassTime[],
  cancellations: ClassCancellation[]
): boolean =>
  classTimes.some(c => isOfClassTime(booking, c) && isCancelledOn(c.id, dateKeyOf(booking), cancellations));

// ¿El maestro tiene una clase fija que se cruza con esa hora ese día? (R5.7). Una fecha cancelada queda libre.
export const teacherBusyWithClass = (
  proId: string,
  dateKey: string,
  start: string,
  minutes: number,
  classTimes: ClassTime[],
  services: Service[],
  cancellations: ClassCancellation[]
): boolean => {
  const weekday = weekdayOf(dateKey);
  return classTimes.some(
    c =>
      c.professionalId === proId &&
      c.weekday === weekday &&
      !isCancelledOn(c.id, dateKey, cancellations) &&
      overlaps(toMinutes(start), minutes, toMinutes(c.timeSlot), durationOf(c.serviceId, services))
  );
};

// Citas próximas de cita libre del maestro que se cruzan con la clase fija, tal como quedaría al guardar (R2.6)
export const bookingsOverlappingTeacherClass = (
  bookings: Booking[],
  classTime: Pick<ClassTime, 'serviceId' | 'weekday' | 'timeSlot' | 'professionalId'>,
  services: Service[],
  now: MexicoNow
): Booking[] => {
  const start = toMinutes(classTime.timeSlot);
  const minutes = durationOf(classTime.serviceId, services);
  return bookings.filter(
    b =>
      b.professionalId === classTime.professionalId &&
      !serviceIdsOf(b).includes(classTime.serviceId) &&
      weekdayOf(dateKeyOf(b)) === classTime.weekday &&
      isUpcoming(dateKeyOf(b), b.timeSlot, now) &&
      overlaps(start, minutes, toMinutes(b.timeSlot), b.totalDuration)
  );
};

// R5.5: una clase con clases fijas se aparta sola
export const canAddService = (
  selected: Service[],
  candidate: Service,
  classTimes: ClassTime[]
): { ok: boolean; message: string } => {
  const others = selected.filter(s => s.id !== candidate.id);
  if (selected.length === others.length && others.length > 0) {
    const mixes = hasFixedTimes(candidate.id, classTimes) || others.some(s => hasFixedTimes(s.id, classTimes));
    if (mixes) return { ok: false, message: 'Esta clase se aparta sola: quita lo demás para elegirla.' };
  }
  return { ok: true, message: '' };
};

// El Maestro solo cambia una clase fija si ella y su servicio tienen su nombre (igual que can_edit_class, R3.2)
export const teacherCanEditClass = (
  myProId: string | null | undefined,
  classTime: ClassTime,
  service: Pick<Service, 'professionalId'> | undefined
): boolean => Boolean(myProId) && classTime.professionalId === myProId && service?.professionalId === myProId;

// Aviso antes de borrar una clase o de ocultar a un maestro con clases fijas (R2.7), o null si no tiene
export const fixedClassesNotice = (
  kind: 'servicio' | 'maestro',
  name: string,
  classTimes: ClassTime[],
  bookings: Booking[],
  now: MexicoNow
): string | null => {
  const n = classTimes.length;
  if (n === 0) return null;
  const ids = new Set<string>();
  for (const c of classTimes) for (const b of bookingsOfClassTime(bookings, c, now)) ids.add(b.id);
  const m = ids.size;
  const one = n === 1;
  const classes = one ? '1 clase fija' : `${n} clases fijas`;
  const first =
    kind === 'servicio'
      ? `Esta clase tiene ${classes}: ${one ? 'se quitará' : 'se quitarán'} con ella.`
      : `${name} tiene ${classes}: ${one ? 'dejará' : 'dejarán'} de ofrecerse hasta que ${one ? 'la' : 'las'} pases a otro maestro en «Clases».`;
  const second =
    m === 0
      ? `No ${one ? 'tiene' : 'tienen'} citas próximas.`
      : m === 1
        ? 'Su cita próxima no se cancela sola.'
        : `Sus ${m} citas próximas no se cancelan solas.`;
  return `${first} ${second}`;
};

const NO_PERMISSION = 'No tienes permiso para cambiar esta clase, o alguien ya la cambió. Recarga la página.';
const SLOT_GONE = 'Esa hora ya no está disponible. Elige otra.';

const CLASS_ERRORS: Record<string, string> = {
  class_duplicate: 'Esa clase ya está ese día a esa hora.',
  class_needs_capacity: 'Primero pon cuántos lugares tiene esta clase: Dueño o Gerencia lo hacen en Servicios.',
  class_keeps_capacity: 'Esta clase tiene horario fijo: necesita sus lugares por clase.',
  class_needs_location: 'Esta clase necesita una sucursal: Dueño o Gerencia la eligen en Servicios.',
  teacher_not_available: 'Elige un maestro activo de esa sucursal.',
  class_after_midnight: 'La clase terminaría después de la medianoche.',
  one_change_at_a_time: 'Cambia primero el maestro y luego el día o la hora.',
  invalid_cancel_date: 'Esa clase ya pasó o no es día de esa clase.',
  class_already_cancelled: 'Esa fecha ya estaba cancelada.',
  invalid_restore_date: 'Esa clase ya pasó: no se puede reactivar.',
  not_a_class_time: SLOT_GONE,
  past_time: SLOT_GONE,
  class_alone: 'Esta clase se aparta sola: quita lo demás para elegirla.',
  invalid_class:
    'No se pudo guardar: la clase o el maestro no son de este negocio, o tu plan no incluye clases fijas. Recarga la página.',
  too_many_classes: 'Llegaste al límite de 300 clases fijas: quita alguna antes de agregar otra.',
  too_many_cancellations: 'Llegaste al límite de 500 fechas canceladas: reactiva alguna antes de cancelar otra.',
  class_changes_limit: 'Hiciste muchos cambios seguidos. Espera unos minutos.',
  not_saved: NO_PERMISSION
};

// El texto en español de un error de clases fijas, o '' si el error no es de clases fijas
export const classErrorMessage = (message: string | null | undefined): string => {
  const text = String(message ?? '').trim();
  if (!text) return '';
  if (text.startsWith('class_overlap:')) return text.slice('class_overlap:'.length).trim();
  const code = text.match(/^[a-z_]+/)?.[0] ?? '';
  if (code && CLASS_ERRORS[code]) return CLASS_ERRORS[code];
  if (/deadlock detected/i.test(text)) return 'Alguien cambió esta clase al mismo tiempo. Intenta de nuevo.';
  if (/row-level security/i.test(text)) return NO_PERMISSION;
  return '';
};
