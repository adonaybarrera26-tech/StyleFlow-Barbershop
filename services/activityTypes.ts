// Secciones Clases, Servicios y Talleres (spec #28, solo C.A.M.I Interlomas). Cada actividad (fila de services)
// va en una de las tres; vacía cuenta como Clase. Se prenden por negocio con businesses.activity_sections.
// Solo importa tipos: así las pruebas lo pueden cargar sin constants.ts.
import type { Business, Service } from '../types';

export const ACTIVITY_TYPES = ['clase', 'servicio', 'taller'] as const;
export type ActivityType = typeof ACTIVITY_TYPES[number];

const NAMES: Record<ActivityType, string> = { clase: 'Clase', servicio: 'Servicio', taller: 'Taller' };
const PLURALS: Record<ActivityType, string> = { clase: 'Clases', servicio: 'Servicios', taller: 'Talleres' };
// Conteo en minúsculas para el inicio ("1 clase", "2 talleres")
const COUNT_WORDS: Record<ActivityType, [string, string]> = {
  clase: ['clase', 'clases'],
  servicio: ['servicio', 'servicios'],
  taller: ['taller', 'talleres']
};

const isActivityType = (value: unknown): value is ActivityType =>
  typeof value === 'string' && (ACTIVITY_TYPES as readonly string[]).includes(value);

// Vacía o con un valor desconocido cuenta como Clase (R1.4)
export const toActivityType = (value: unknown): ActivityType => (isActivityType(value) ? value : 'clase');

// El ?tipo= de la dirección: solo uno de los tres, tal cual llegó (sin minúsculas ni recortes); si no, null (R6.3)
export const parseTypeParam = (value: string | null): ActivityType | null => (isActivityType(value) ? value : null);

// "Secciones prendidas": el interruptor del negocio, plan Completa (la misma regla que hasAgenda) y no tours.
// Es la única condición que usan el inicio, Reservar y el panel; con false todo se ve como hoy.
export const sectionsOn = (business: Pick<Business, 'activitySections' | 'plan'>, tours: boolean): boolean =>
  business.activitySections === true && business.plan !== 'basica' && !tours;

const emptyCounts = (): Record<ActivityType, number> => ({ clase: 0, servicio: 0, taller: 0 });

// Cuántas actividades de cada tipo puede enseñar Reservar: sin sucursal o de una sucursal activa (R2.1)
export const countByType = (services: Service[], activeLocationIds: string[]): Record<ActivityType, number> => {
  const counts = emptyCounts();
  for (const s of services) {
    if (!s.locationId || activeLocationIds.includes(s.locationId)) counts[toActivityType(s.activityType)]++;
  }
  return counts;
};

// ¿Se ofrece en esa sucursal? Las que no tienen sucursal se ofrecen en todas (igual que la lista de Reservar)
const offeredAt = (service: Service, locationId: string | null): boolean =>
  !service.locationId || service.locationId === locationId;

// Tipos con al menos una actividad en esa sucursal, en orden fijo (R3.1)
export const typesAt = (services: Service[], locationId: string | null): ActivityType[] =>
  ACTIVITY_TYPES.filter(t => services.some(s => offeredAt(s, locationId) && toActivityType(s.activityType) === t));

// "1 clase", "11 clases", "2 talleres"; con 0, "Pronto" (R2.1, R2.3)
export const typeCountLabel = (type: ActivityType, n: number): string => {
  if (n === 0) return 'Pronto';
  const [one, many] = COUNT_WORDS[type];
  return `${n} ${n === 1 ? one : many}`;
};

// Las actividades de esa sucursal y, si hay pestaña, de ese tipo. Sin pestaña es la lista de hoy (R3.1)
export const servicesForTab = (services: Service[], locationId: string | null, tab: ActivityType | null): Service[] =>
  services.filter(s => offeredAt(s, locationId) && (tab === null || toActivityType(s.activityType) === tab));

// La preferida si tiene actividades; si no, la primera que tenga; si ninguna tiene, Clases (R3.2, R3.3)
export const pickTab = (preferred: ActivityType | null, available: ActivityType[]): ActivityType => {
  if (preferred && available.includes(preferred)) return preferred;
  return available[0] ?? 'clase';
};

// Cuántas actividades elegidas hay de cada tipo (R3.4)
export const pickedByType = (selected: Service[]): Record<ActivityType, number> => {
  const counts = emptyCounts();
  for (const s of selected) counts[toActivityType(s.activityType)]++;
  return counts;
};

// Texto de una pestaña: "Clases", "Clases · 1" o "Talleres · pronto" (R3.1, R3.4)
export const typeTab = (type: ActivityType, picked: number, hasActivities: boolean): string => {
  if (!hasActivities) return `${PLURALS[type]} · pronto`;
  return picked > 0 ? `${PLURALS[type]} · ${picked}` : PLURALS[type];
};

// Título del paso de elegir actividades (R3.6)
export const typeTitle = (type: ActivityType): string => `Elige tus ${PLURALS[type].toLowerCase()}`;

export const typeName = (type: ActivityType): string => NAMES[type];
export const typePlural = (type: ActivityType): string => PLURALS[type];

// «Título» (Sección) de cada actividad, separadas por coma
const listWithType = (services: Service[]): string =>
  services.map(s => `«${s.title}» (${PLURALS[toActivityType(s.activityType)]})`).join(', ');

// Se agrega al aviso de horario fijo: todo lo elegido, en el orden en que se eligió (R3.5)
export const chosenNote = (selected: Service[]): string =>
  selected.length === 0 ? '' : `Ya elegiste: ${listWithType(selected)}.`;

// Se agrega al aviso de maestros distintos: todo lo que se quitó (R3.5)
export const removedNote = (removed: Service[]): string =>
  removed.length === 0 ? '' : `Quité: ${listWithType(removed)}.`;
