import { Booking } from '../types';
import { lastTenDigits } from './format';
import { localDay } from './customers';

// Reseñas en Google: qué citas ya terminaron y a quién ya se le pidió la reseña.

// Días hacia atrás que se muestran en "Pedir reseña" (después de una semana ya casi nadie la deja)
export const REVIEW_WINDOW_DAYS = 7;

// Enlace válido: https, sin espacios y no muy largo (la base de datos revisa lo mismo)
export const isValidReviewUrl = (url: string): boolean => {
  const u = url.trim();
  return u.length <= 500 && /^https:\/\/\S+$/i.test(u);
};

// Hora en que termina la cita (día + hora de inicio + duración), en hora local
export const bookingEnd = (b: Booking): Date => {
  const [y, m, d] = localDay(b.date).split('-').map(Number);
  const [h, min] = b.timeSlot.split(':').map(Number);
  return new Date(y, m - 1, d, h, min + Math.max(b.totalDuration || 0, 0));
};

// ¿La cita ya terminó? Solo entonces tiene sentido pedir la reseña
export const hasEnded = (b: Booking, now: Date = new Date()): boolean => bookingEnd(b).getTime() <= now.getTime();

// Citas que terminaron en los últimos días, de la más reciente a la más antigua
export const reviewCandidates = (bookings: Booking[], now: Date = new Date(), days: number = REVIEW_WINDOW_DAYS): Booking[] => {
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  return bookings
    .filter(b => hasEnded(b, now) && bookingEnd(b) >= since)
    .sort((a, b) => bookingEnd(b).getTime() - bookingEnd(a).getTime());
};

// Última vez que se le pidió reseña a cada celular (en cualquiera de sus citas): así el negocio ve si ya se la pidió antes
export const lastReviewByPhone = (bookings: Booking[]): Map<string, string> => {
  const result = new Map<string, string>();
  for (const b of bookings) {
    if (!b.reviewRequestedAt) continue;
    const key = lastTenDigits(b.customerPhone || '');
    if (!key) continue;
    const prev = result.get(key);
    if (!prev || b.reviewRequestedAt > prev) result.set(key, b.reviewRequestedAt);
  }
  return result;
};

// "hoy", "ayer", "el 3 dic": cuándo se le pidió la reseña
export const askedText = (iso: string, now: Date = new Date()): string => {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff <= 0) return 'hoy';
  if (diff === 1) return 'ayer';
  return `el ${new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' }).format(d).replace('.', '')}`;
};
