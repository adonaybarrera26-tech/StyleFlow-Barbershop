import { formatTime } from './format';
import { Schedule } from './slots';

const SHORT_DAYS: Record<number, string> = { 1: 'Lun', 2: 'Mar', 3: 'Mié', 4: 'Jue', 5: 'Vie', 6: 'Sáb', 0: 'Dom' };
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // la semana empieza en lunes

// Días que se abre, en palabras cortas: "Lun a Sáb", "Mar a Dom", "Lun, Mié y Vie"
export const describeOpenDays = (offDays: number[]): string => {
  const open = WEEK_ORDER.filter(d => !offDays.includes(d));
  if (open.length === 0) return 'Cerrado';
  if (open.length === 7) return 'Todos los días';

  // Se juntan los días seguidos: [1,2,3,4,5] -> "Lun a Vie"
  const runs: number[][] = [];
  for (const day of open) {
    const last = runs[runs.length - 1];
    if (last && WEEK_ORDER.indexOf(day) === WEEK_ORDER.indexOf(last[last.length - 1]) + 1) last.push(day);
    else runs.push([day]);
  }
  const parts = runs.map(run =>
    run.length >= 3 ? `${SHORT_DAYS[run[0]]} a ${SHORT_DAYS[run[run.length - 1]]}` : run.map(d => SHORT_DAYS[d]).join(' y ')
  );
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : parts[0];
};

// "Lun a Sáb · 10:00 a.m. a 8:00 p.m." (y el descanso, si lo hay)
export const describeHours = (schedule: Schedule): { line: string; breakLine: string } => {
  const days = describeOpenDays(schedule.offDays);
  if (days === 'Cerrado') return { line: days, breakLine: '' };
  return {
    line: `${days} · ${formatTime(schedule.workStartTime)} a ${formatTime(schedule.workEndTime)}`,
    breakLine:
      schedule.breakStartTime && schedule.breakEndTime
        ? `Descanso de ${formatTime(schedule.breakStartTime)} a ${formatTime(schedule.breakEndTime)}`
        : ''
  };
};

// Una hora "HH:MM" de 00:00 a 23:59 (igual que la regla de la base)
export const isValidTime = (value: string | null | undefined): value is string =>
  typeof value === 'string' && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value);

// Las 48 horas del día cada media hora ("00:00" … "23:30")
const HALF_HOURS = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`
);

// Opciones de un selector de hora: cada media hora y, si la hora guardada es válida y no cae en la lista
// (por ejemplo 07:15), también esa, en su lugar, para no cambiarla sin que nadie la toque.
export const hourOptions = (current?: string | null): string[] => {
  if (!isValidTime(current) || HALF_HOURS.includes(current)) return [...HALF_HOURS];
  return [...HALF_HOURS, current].sort();
};

// Las horas de un horario tal como las captura el panel ("" = sin descanso)
export interface WorkHours {
  workStartTime: string;
  workEndTime: string;
  breakStartTime?: string | null;
  breakEndTime?: string | null;
}

// Revisa un horario antes de guardarlo. Devuelve el mensaje para la persona, o '' si está bien.
// "apertura" para Configuración y Sucursales; "entrada" para Equipo y "Mi horario".
export const validateWorkHours = (hours: WorkHours, words: 'apertura' | 'entrada'): string => {
  if (hours.workEndTime <= hours.workStartTime) {
    return words === 'apertura'
      ? 'La hora de cierre debe ser después de la de apertura.'
      : 'La hora de salida debe ser después de la de entrada.';
  }
  if (Boolean(hours.breakStartTime) !== Boolean(hours.breakEndTime)) {
    return 'Elige el inicio y el fin del descanso, o deja los dos en «Sin descanso».';
  }
  if (hours.breakStartTime && hours.breakEndTime && hours.breakEndTime <= hours.breakStartTime) {
    return 'El fin del descanso debe ser después de su inicio.';
  }
  return '';
};

// "Sin descanso" se guarda vacío (null): la base rechaza el texto vacío como hora.
export const cleanWorkHours = <T extends WorkHours>(hours: T): T & { breakStartTime: string | null; breakEndTime: string | null } => ({
  ...hours,
  breakStartTime: hours.breakStartTime || null,
  breakEndTime: hours.breakEndTime || null,
});
