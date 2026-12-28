import { BusinessLocation, BusinessSettings, EndNotice, Professional } from '../types';

// Horario, días de descanso y lugares por horario que rigen en una cita.
// Manda lo del profesional; lo que no define usa lo de la sucursal y, si tampoco, lo de la configuración general
// (igual que en la base de datos). Un profesional atiende a una persona a la vez.

export interface Schedule {
  workStartTime: string;
  workEndTime: string;
  breakStartTime: string | null;
  breakEndTime: string | null;
  offDays: number[];
  slotInterval: number;
  capacity: number;
}

export const effectiveSchedule = (
  location: BusinessLocation | null,
  settings: BusinessSettings,
  professional: Professional | null = null
): Schedule => {
  // Si el profesional (o la sucursal) tiene su horario, también tiene su propio descanso (que puede ser "sin descanso")
  const proHours = Boolean(professional && professional.workStartTime !== null);
  const locHours = Boolean(location && location.workStartTime !== null);

  let breakStartTime = settings.breakStartTime;
  let breakEndTime = settings.breakEndTime;
  if (proHours) {
    breakStartTime = professional!.breakStartTime;
    breakEndTime = professional!.breakEndTime;
  } else if (locHours) {
    breakStartTime = location!.breakStartTime;
    breakEndTime = location!.breakEndTime;
  }

  return {
    workStartTime: professional?.workStartTime ?? location?.workStartTime ?? settings.workStartTime,
    workEndTime: professional?.workEndTime ?? location?.workEndTime ?? settings.workEndTime,
    breakStartTime,
    breakEndTime,
    offDays: professional?.offDays ?? location?.offDays ?? settings.offDays,
    slotInterval: location?.slotInterval ?? settings.slotInterval,
    capacity: professional ? 1 : location?.capacity ?? settings.capacity ?? 1
  };
};

// "14:30" -> minutos desde la medianoche
export const toMinutes = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

// Horarios del día según apertura, cierre, descanso y cada cuánto se agenda.
// Al terminar el descanso se vuelve a empezar en su fin (con entrada 7:30 y descanso de 14:00 a 15:00,
// después del descanso siguen 15:00, 16:00...). Si el descanso cae en la cuadrícula, no cambia nada.
export const generateTimeSlots = (schedule: Schedule): string[] => {
  const slots: string[] = [];
  const end = toMinutes(schedule.workEndTime);
  const breakStart = schedule.breakStartTime && schedule.breakEndTime ? toMinutes(schedule.breakStartTime) : null;
  const breakEnd = schedule.breakStartTime && schedule.breakEndTime ? toMinutes(schedule.breakEndTime) : null;

  let t = toMinutes(schedule.workStartTime);
  while (t < end) {
    if (breakStart !== null && breakEnd !== null && t >= breakStart && t < breakEnd) {
      t = breakEnd;
      continue;
    }
    slots.push(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
    t += schedule.slotInterval;
  }
  return slots;
};

const toClock = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// ¿La cita termina después del cierre (o de la salida del profesional) o se cruza con el descanso?
// No quita horas: solo dice si hay que avisar (depende del negocio y se acuerda por WhatsApp).
// Terminar justo al cierre o justo al empezar el descanso no cuenta. null = termina a tiempo.
export const endNotice = (
  start: string,
  durationMinutes: number,
  schedule: Schedule,
  proName: string | null = null
): EndNotice | null => {
  if (!(durationMinutes > 0)) return null;
  const from = toMinutes(start);
  const end = from + durationMinutes;

  const pastClose = end > toMinutes(schedule.workEndTime);
  const hasBreak = Boolean(schedule.breakStartTime && schedule.breakEndTime);
  const breakStart = hasBreak ? toMinutes(schedule.breakStartTime as string) : null;
  const crossesBreak = breakStart !== null && from < breakStart && end > breakStart;
  if (!pastClose && !crossesBreak) return null;

  return {
    end: toClock(end % 1440),
    nextDay: end >= 1440,
    closeTime: pastClose ? schedule.workEndTime : null,
    proName: proName || null,
    breakRange: crossesBreak ? { start: schedule.breakStartTime as string, end: schedule.breakEndTime as string } : null,
  };
};

// Junta los horarios de cada profesional ("Cualquiera disponible"): cada hora una vez y en orden.
// A cada hora le toca el primero (en el orden de la lista) con el que la cita termina a tiempo; si con
// ninguno termina a tiempo, el primero que la tiene libre, como antes. null = ese profesional descansa.
export const mergeSlots = <T extends { time: string; notice?: EndNotice | null }>(perCandidate: (T[] | null)[]): T[] => {
  const merged = new Map<string, T>();
  for (const result of perCandidate) {
    for (const slot of result ?? []) {
      const current = merged.get(slot.time);
      if (!current || (current.notice && !slot.notice)) merged.set(slot.time, slot);
    }
  }
  return Array.from(merged.values()).sort((a, b) => toMinutes(a.time) - toMinutes(b.time));
};

// Lugares que quedan libres si alguien reserva de `start` a `start + needed` minutos.
// Se revisa el inicio y el inicio de cada cita que empieza durante esa franja:
// el peor momento decide (igual que lo valida la base de datos). 0 o menos = no hay lugar.
export const freeSpots = (
  start: number,
  needed: number,
  capacity: number,
  booked: { timeSlot: string; totalDuration: number }[],
  fallbackDuration: number
): number => {
  const end = start + needed;
  const spans = booked.map(b => {
    const from = toMinutes(b.timeSlot);
    return { from, to: from + (b.totalDuration || fallbackDuration) };
  });
  const points = [start, ...spans.map(s => s.from).filter(from => from > start && from < end)];
  let worst = 0;
  for (const t of points) {
    worst = Math.max(worst, spans.filter(s => s.from <= t && s.to > t).length);
  }
  return capacity - worst;
};

// Una cita ya hecha, con lo mínimo para contar lugares (puede traer los servicios completos o solo sus ids)
export interface BookedSpan {
  timeSlot: string;
  totalDuration: number;
  serviceIds?: string[];
  selectedServices?: { id: string }[];
  locationId?: string | null;
}

const bookedHasService = (b: BookedSpan, serviceId: string): boolean =>
  Boolean(b.serviceIds?.includes(serviceId) || b.selectedServices?.some(s => s.id === serviceId));

// ¿La cita apartada es la misma clase que lo que se quiere apartar? Mismos servicios (sin importar el orden), misma
// hora de inicio y misma sucursal. Una cita sin ids cuenta como otra, igual que en la base (bloque 37 de schema.sql).
const isSameClass = (b: BookedSpan, start: number, services: { id: string }[], locationId: string | null): boolean => {
  if (toMinutes(b.timeSlot) !== start) return false;
  if ((b.locationId ?? null) !== locationId) return false;
  const ids = (list: string[]) => Array.from(new Set(list)).sort().join(',');
  const booked = b.serviceIds ?? b.selectedServices?.map(s => s.id) ?? [];
  return ids(booked) === ids(services.map(s => s.id));
};

// ¿Algún servicio elegido tiene sus propios lugares (clase o sesión con cupo)?
export const hasClassCapacity = (services: { capacity?: number | null }[]): boolean =>
  services.some(s => s.capacity != null);

// Lugares libres para lo que el cliente eligió (igual que lo valida la base de datos):
// - Cada servicio con "lugares" cuenta solo las citas de ese mismo servicio a la misma hora.
// - Si todos los servicios tienen lugares, no cuenta el cupo general del horario (varias personas pueden tomar la
//   misma clase con el mismo maestro).
// - Si se mezcla uno con lugares y uno sin ellos, valen las dos reglas y manda la más estricta.
// - onePerson (hay profesional): una persona atiende una sola actividad a la vez. Cualquier otra cita suya que se cruce
//   cierra la hora, salvo que sea la misma clase (mismos servicios, misma hora y misma sucursal: locationId). Solo cierra la hora: no cambia
//   cuántos lugares quedan. Spec: .kiro/specs/37-una-persona-a-la-vez/
export const freeSpotsForServices = (
  start: number,
  needed: number,
  schedule: Schedule,
  services: { id: string; capacity?: number | null }[],
  booked: BookedSpan[],
  fallbackDuration: number,
  onePerson = false,
  locationId: string | null = null
): number => {
  if (onePerson) {
    const others = booked.filter(b => !isSameClass(b, start, services, locationId));
    if (freeSpots(start, needed, 1, others, fallbackDuration) <= 0) return 0;
  }
  const withCapacity = services.filter(s => s.capacity != null);
  const allClasses = services.length > 0 && withCapacity.length === services.length;
  let free = allClasses ? Number.POSITIVE_INFINITY : freeSpots(start, needed, schedule.capacity, booked, fallbackDuration);
  for (const service of withCapacity) {
    const sameClass = booked.filter(b => bookedHasService(b, service.id));
    free = Math.min(free, freeSpots(start, needed, service.capacity as number, sameClass, fallbackDuration));
  }
  return free;
};
