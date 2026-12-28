import type { BusinessLocation, BusinessSettings, ClassCancellation, ClassTime, EndNotice, Professional, Service } from '../types';
import { teacherBusyWithClass, weekdayOf } from './classes';
import type { ClassSlot, MexicoNow } from './classes';
import { effectiveSchedule, endNotice, freeSpotsForServices, generateTimeSlots, mergeSlots, toMinutes } from './slots';
import type { BookedSpan } from './slots';

// Las horas que se ofrecen un día. Lo usan la página de reservas y el conector de IA (spec #39), para que los dos
// contesten lo mismo. No sabe de pantallas ni de zonas horarias: recibe la fecha "AAAA-MM-DD" y la hora de ahora.

export interface DaySlot {
  time: string;
  free: number;
  pro: Professional | null;
  notice: EndNotice | null;
}

// Una cita apartada, con la fecha que se ve en el calendario
export interface DayBooking extends BookedSpan {
  dateKey: string;
  professionalId?: string | null;
}

// La cita que se está moviendo (al reagendar): su lugar no cuenta como ocupado y su misma hora no se ofrece
export interface MovingBooking {
  dateKey: string;
  timeSlot: string;
  serviceIds: string[];
}

export interface OpenDayRequest {
  dateKey: string;
  now: MexicoNow;
  location: BusinessLocation | null;
  settings: BusinessSettings;
  // null = el negocio no tiene profesionales en esa sucursal; si no, a quiénes revisar (uno, o todos para "cualquiera")
  professionals: Professional[] | null;
  chosenServices: Pick<Service, 'id' | 'durationMinutes' | 'capacity'>[];
  // Duración con la que se avisa si la cita termina tarde (al reagendar puede ser otra que la de chosenServices)
  noticeMinutes: number;
  bookings: DayBooking[];
  services: Service[];
  classTimes: ClassTime[];
  cancellations: ClassCancellation[];
  moving?: MovingBooking | null;
}

// Profesionales que atienden en una sucursal (los que no tienen sucursal atienden en todas)
export const prosAt = (professionals: Professional[], locationId: string | null): Professional[] =>
  professionals.filter(p => p.active && (!p.locationId || p.locationId === locationId));

// Quita la cita que se mueve: a esa hora, la que tiene los mismos servicios (si no hay otra, la primera)
const withoutMoving = (dayBookings: DayBooking[], moving: MovingBooking): DayBooking[] => {
  const atThatTime = dayBookings.map((b, i) => ({ b, i })).filter(x => x.b.timeSlot === moving.timeSlot);
  const own = (atThatTime.find(x => moving.serviceIds.every(id => x.b.serviceIds?.includes(id))) ?? atThatTime[0])?.i ?? -1;
  return own >= 0 ? dayBookings.filter((_, i) => i !== own) : dayBookings;
};

// Horas libres de un día para lo que se eligió (que no sea una clase con horario fijo). null = ese día nadie atiende.
export const openDaySlots = (r: OpenDayRequest): DaySlot[] | null => {
  const locationId = r.location?.id ?? null;
  const dayOfWeek = weekdayOf(r.dateKey);
  const moving = r.moving && r.moving.dateKey === r.dateKey ? r.moving : null;

  // La duración de lo que el cliente eligió también cuenta: un servicio de 2 horas
  // no debe caber en un hueco de 30 minutos.
  const bookingMinutes = r.chosenServices.reduce((sum, s) => sum + s.durationMinutes, 0);
  const neededMinutes = Math.max(bookingMinutes, effectiveSchedule(r.location, r.settings).slotInterval);

  // Horarios libres de un día para un profesional (null = día de descanso)
  const slotsFor = (pro: Professional | null): DaySlot[] | null => {
    const sch = effectiveSchedule(r.location, r.settings, pro);
    if (sch.offDays.includes(dayOfWeek)) return null;

    // Citas del día: las del profesional o, si no hay profesionales, las de la sucursal
    let dayBookings = r.bookings.filter(
      b => b.dateKey === r.dateKey && (pro ? b.professionalId === pro.id : (b.locationId ?? null) === locationId)
    );
    if (moving) dayBookings = withoutMoving(dayBookings, moving);

    // Un horario sigue disponible mientras queden lugares: en cada momento de la cita
    // puede haber hasta "capacity" citas a la vez (con un profesional es una a la vez).
    return generateTimeSlots(sch)
      .map(time => ({
        time,
        free: freeSpotsForServices(toMinutes(time), neededMinutes, sch, r.chosenServices, dayBookings, sch.slotInterval, Boolean(pro), locationId),
        pro,
        // Solo avisa: la hora se sigue ofreciendo (spec #35, R1.1)
        notice: endNotice(time, r.noticeMinutes, sch, pro ? pro.name.split(/\s+/)[0] : null)
      }))
      .filter(slot => slot.free > 0)
      // Sin las horas que se cruzan con una clase fija del profesional (spec #22, R5.7)
      .filter(slot => !(pro && teacherBusyWithClass(pro.id, r.dateKey, slot.time, bookingMinutes, r.classTimes, r.services, r.cancellations)));
  };

  const perCandidate = (r.professionals ?? [null]).map(slotsFor);
  // Con "cualquiera", es día de descanso solo si nadie atiende
  if (perCandidate.every(slots => slots === null)) return null;

  // Cada horario aparece una vez; si varios profesionales lo tienen libre, se asigna el primero con el que la cita
  // termina a tiempo y, si con ninguno, el primero libre (spec #35, R1.7)
  return mergeSlots(perCandidate)
    .filter(slot => !(moving && slot.time === moving.timeSlot))
    .filter(slot => r.dateKey !== r.now.todayKey || toMinutes(slot.time) > r.now.nowMinutes);
};

// Lugares de una clase con horario fijo, a las horas que ya dio classSlotsFor. No usa el horario del negocio ni el día
// de descanso (spec #22, R5.6). Cuentan todas las citas de esa clase a esa hora, sin importar el maestro (R5.2).
export const fixedDaySlots = (r: {
  dateKey: string;
  service: Pick<Service, 'id' | 'capacity'>;
  classSlots: ClassSlot[];
  bookings: DayBooking[];
  professionals: Professional[];
  moving?: MovingBooking | null;
}): DaySlot[] =>
  r.classSlots
    .filter(c => !(r.moving && r.moving.dateKey === r.dateKey && c.timeSlot === r.moving.timeSlot))
    .map(c => {
      const taken = r.bookings.filter(
        b => b.dateKey === r.dateKey && b.timeSlot === c.timeSlot && (b.serviceIds ?? []).includes(r.service.id)
      ).length;
      return {
        time: c.timeSlot,
        free: (r.service.capacity ?? 1) - taken,
        pro: r.professionals.find(p => p.id === c.professionalId) ?? null,
        notice: null
      };
    })
    .filter(slot => slot.free > 0);
