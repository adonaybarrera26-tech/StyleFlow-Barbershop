import { BusinessLocation, Departure, Service } from '../types';
import type { Lang } from './LanguageContext';

// Ayudas de los tours: fechas de salida, lugares, boletos y textos en español o inglés.

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// "2026-12-05" -> fecha local a las 12:00 (así nunca se corre de día por la zona horaria)
export const departureDay = (d: Pick<Departure, 'date'>): Date => {
  const [y, m, day] = d.date.split('-').map(Number);
  return new Date(y, m - 1, day, 12);
};

const localeOf = (lang: Lang) => (lang === 'en' ? 'en-US' : 'es-MX');

// Partes de la fecha para el bloque de calendario: { weekday: 'SÁB', day: '5', month: 'DIC' }
export const dateBlock = (d: Pick<Departure, 'date'>, lang: Lang) => {
  const date = departureDay(d);
  const locale = localeOf(lang);
  const clean = (s: string) => s.replace('.', '').toUpperCase();
  return {
    weekday: clean(new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date)),
    day: String(date.getDate()),
    month: clean(new Intl.DateTimeFormat(locale, { month: 'short' }).format(date)),
  };
};

// "Sábado 5 de diciembre" / "Saturday, December 5"
export const longDate = (d: Pick<Departure, 'date'>, lang: Lang): string =>
  capitalize(
    new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long' }).format(departureDay(d))
  );

// "Hoy", "Mañana" o null
export const relativeDay = (d: Pick<Departure, 'date'>, lang: Lang, now: Date = new Date()): string | null => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const diff = Math.round((departureDay(d).getTime() - today.getTime()) / 86400000);
  if (diff === 0) return lang === 'en' ? 'Tonight' : 'Hoy';
  if (diff === 1) return lang === 'en' ? 'Tomorrow' : 'Mañana';
  return null;
};

// "8:00 p.m." / "8:00 PM"
export const formatSlot = (slot: string, lang: Lang): string => {
  const [h, m] = slot.split(':').map(Number);
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  const suffix = lang === 'en' ? (h < 12 ? 'AM' : 'PM') : h < 12 ? 'a.m.' : 'p.m.';
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
};

// "$200": solo la cantidad, sin moneda
export const formatAmount = (amount: number): string =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(amount);

// "$200 MXN": siempre se aclara la moneda, en español y en inglés
export const formatPrice = (amount: number): string => `${formatAmount(amount)} MXN`;

// "2 h", "1 h 30 min"
export const formatDuration = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h} h ${m} min`;
  if (h) return `${h} h`;
  return `${m} min`;
};

export const seatsLeft = (d: Departure): number => Math.max(0, d.capacity - d.seatsTaken);

// Cómo se ve la ocupación: tranquila, se está llenando, últimos lugares o agotado
export type SeatLevel = 'open' | 'filling' | 'last' | 'soldout';
export const seatLevel = (d: Departure): SeatLevel => {
  const left = seatsLeft(d);
  if (left <= 0) return 'soldout';
  if (left <= Math.max(3, Math.ceil(d.capacity * 0.1))) return 'last';
  if (d.seatsTaken / d.capacity >= 0.5) return 'filling';
  return 'open';
};

export const seatText = (d: Departure, lang: Lang): string => {
  const left = seatsLeft(d);
  const level = seatLevel(d);
  if (lang === 'en') {
    if (level === 'soldout') return 'Sold out';
    if (level === 'last') return left === 1 ? 'Last spot!' : `Last ${left} spots!`;
    return `${left} ${left === 1 ? 'spot' : 'spots'} left`;
  }
  if (level === 'soldout') return 'Agotado';
  if (level === 'last') return left === 1 ? '¡Último lugar!' : `¡Últimos ${left} lugares!`;
  return `Quedan ${left} ${left === 1 ? 'lugar' : 'lugares'}`;
};

// "2 adultos, 1 niño" / "2 adults, 1 child"
export const partyText = (adults = 0, children = 0, lang: Lang = 'es'): string => {
  const parts: string[] = [];
  if (lang === 'en') {
    if (adults > 0) parts.push(`${adults} ${adults === 1 ? 'adult' : 'adults'}`);
    if (children > 0) parts.push(`${children} ${children === 1 ? 'child' : 'children'}`);
  } else {
    if (adults > 0) parts.push(`${adults} ${adults === 1 ? 'adulto' : 'adultos'}`);
    if (children > 0) parts.push(`${children} ${children === 1 ? 'niño' : 'niños'}`);
  }
  return parts.join(', ');
};

// Punto de encuentro de una salida: el de la salida, si no el del tour
export const meetingPoint = (
  tour: Service | undefined,
  departure: Departure | undefined,
  locations: BusinessLocation[]
): BusinessLocation | null => {
  const id = departure?.locationId || tour?.locationId || null;
  return id ? locations.find(l => l.id === id) ?? null : null;
};

// Siguiente salida con lugar de un tour
export const nextDepartureOf = (tourId: string, departures: Departure[]): Departure | undefined =>
  departures.find(d => d.serviceId === tourId && seatsLeft(d) > 0);
