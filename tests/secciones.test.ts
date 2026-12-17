// Pruebas de la lógica de las secciones Clases, Servicios y Talleres. Spec: .kiro/specs/28-clases-servicios-talleres/
// services/activityTypes.ts solo importa tipos, así se carga sin constants.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVITY_TYPES,
  toActivityType,
  parseTypeParam,
  sectionsOn,
  countByType,
  typesAt,
  typeCountLabel,
  servicesForTab,
  pickTab,
  pickedByType,
  typeTab,
  typeTitle,
  typeName,
  typePlural,
  chosenNote,
  removedNote
} from '../services/activityTypes';
import { serviceBody } from '../services/serviceForm';
import type { Service } from '../types';

// Una actividad de prueba: sin sucursal y sin sección, salvo que se diga otra cosa
const act = (id: string, title: string, extra: Partial<Service> = {}): Service => ({
  id,
  title,
  price: 100,
  durationMinutes: 60,
  description: '',
  locationId: null,
  ...extra
});

const box = act('a1', 'Box Matutino Adultos', { activityType: 'clase' });
const yoga = act('a2', 'Yoga'); // sin sección: cuenta como clase
const spa = act('a3', 'Servicio SPA', { activityType: 'servicio' });
const belleza = act('a4', 'Belleza', { activityType: 'servicio', locationId: 'norte' });
const taller = act('a5', 'Taller de flexibilidad', { activityType: 'taller', locationId: 'sur' }); // sucursal apagada
const rara = act('a6', 'Twerk', { activityType: 'curso' as any }); // valor desconocido: cuenta como clase

// ---------------- Tipos y valores ----------------

test('R1.4 — toActivityType: vacío o desconocido es clase; los tres se conservan', () => {
  assert.deepEqual([...ACTIVITY_TYPES], ['clase', 'servicio', 'taller']);
  assert.equal(toActivityType('clase'), 'clase');
  assert.equal(toActivityType('servicio'), 'servicio');
  assert.equal(toActivityType('taller'), 'taller');
  for (const raro of [null, undefined, '', 'Clase', 'TALLER', ' servicio', 'curso', 0, 1, true, {}, []]) {
    assert.equal(toActivityType(raro), 'clase', `toActivityType(${JSON.stringify(raro)})`);
  }
});

test('R6.3 — parseTypeParam: solo uno de los tres, tal cual llegó', () => {
  assert.equal(parseTypeParam('clase'), 'clase');
  assert.equal(parseTypeParam('servicio'), 'servicio');
  assert.equal(parseTypeParam('taller'), 'taller');
  for (const raro of [null, '', 'CLASE', 'Clase', 'clase ', ' clase', '<script>alert(1)</script>', 'clase<script>', 'talleres', 'xyz', 'constructor', '__proto__']) {
    assert.equal(parseTypeParam(raro), null, `parseTypeParam(${JSON.stringify(raro)})`);
  }
});

test('R2.4 — sectionsOn: solo con el interruptor, plan Completa y sin tours', () => {
  assert.equal(sectionsOn({ activitySections: true, plan: 'completa' }, false), true);
  assert.equal(sectionsOn({ activitySections: false, plan: 'completa' }, false), false, 'interruptor apagado');
  assert.equal(sectionsOn({ activitySections: undefined, plan: 'completa' }, false), false, 'sin dato');
  assert.equal(sectionsOn({ plan: 'completa' }, false), false, 'sin llave');
  assert.equal(sectionsOn({ activitySections: 'true' as any, plan: 'completa' }, false), false, 'solo true cuenta');
  assert.equal(sectionsOn({ activitySections: true, plan: 'basica' }, false), false, 'plan Básica');
  assert.equal(sectionsOn({ activitySections: true, plan: 'completa' }, true), false, 'tours');
});

test('typeName, typePlural y typeTitle', () => {
  assert.deepEqual(ACTIVITY_TYPES.map(typeName), ['Clase', 'Servicio', 'Taller']);
  assert.deepEqual(ACTIVITY_TYPES.map(typePlural), ['Clases', 'Servicios', 'Talleres']);
  assert.deepEqual(ACTIVITY_TYPES.map(typeTitle), ['Elige tus clases', 'Elige tus servicios', 'Elige tus talleres']); // R3.6
});

// ---------------- Inicio ----------------

test('R2.1 — countByType: sin sucursal o de una sucursal activa; las vacías y las desconocidas cuentan como clase', () => {
  assert.deepEqual(countByType([box, yoga, spa, belleza, taller, rara], ['norte']), { clase: 3, servicio: 2, taller: 0 });
  assert.deepEqual(countByType([box, yoga, spa, belleza, taller, rara], []), { clase: 3, servicio: 1, taller: 0 }, 'sin sucursales activas solo cuentan las que no tienen');
  assert.deepEqual(countByType([box, yoga, spa, belleza, taller, rara], ['norte', 'sur']), { clase: 3, servicio: 2, taller: 1 });
  assert.deepEqual(countByType([], ['norte']), { clase: 0, servicio: 0, taller: 0 });
});

test('R2.1 y R2.3 — typeCountLabel: conteo en singular o plural, y "Pronto" con 0', () => {
  assert.equal(typeCountLabel('clase', 1), '1 clase');
  assert.equal(typeCountLabel('clase', 11), '11 clases');
  assert.equal(typeCountLabel('servicio', 1), '1 servicio');
  assert.equal(typeCountLabel('servicio', 2), '2 servicios');
  assert.equal(typeCountLabel('taller', 1), '1 taller');
  assert.equal(typeCountLabel('taller', 2), '2 talleres');
  for (const t of ACTIVITY_TYPES) assert.equal(typeCountLabel(t, 0), 'Pronto');
});

// ---------------- Reservar ----------------

test('R3.1 — typesAt: tipos con actividades en esa sucursal, en orden fijo', () => {
  assert.deepEqual(typesAt([spa, box], null), ['clase', 'servicio']);
  assert.deepEqual(typesAt([belleza, taller], null), [], 'las de sucursal no salen sin sucursal');
  assert.deepEqual(typesAt([belleza, taller], 'sur'), ['taller']);
  assert.deepEqual(typesAt([taller, belleza, yoga], 'norte'), ['clase', 'servicio']);
  assert.deepEqual(typesAt([], 'norte'), []);
});

test('R3.1 — servicesForTab: las de esa sucursal y, con pestaña, de ese tipo; sin pestaña, la lista de hoy', () => {
  const todas = [box, yoga, spa, belleza, taller, rara];
  assert.deepEqual(servicesForTab(todas, 'norte', null).map(s => s.id), ['a1', 'a2', 'a3', 'a4', 'a6']);
  assert.deepEqual(servicesForTab(todas, null, null).map(s => s.id), ['a1', 'a2', 'a3', 'a6']);
  assert.deepEqual(servicesForTab(todas, 'norte', 'clase').map(s => s.id), ['a1', 'a2', 'a6']);
  assert.deepEqual(servicesForTab(todas, 'norte', 'servicio').map(s => s.id), ['a3', 'a4']);
  assert.deepEqual(servicesForTab(todas, 'norte', 'taller').map(s => s.id), []);
  assert.deepEqual(servicesForTab(todas, 'sur', 'taller').map(s => s.id), ['a5']);
});

test('R3.2 y R3.3 — pickTab: la preferida si tiene actividades; si no, la primera que tenga; sin ninguna, clase', () => {
  assert.equal(pickTab('servicio', ['clase', 'servicio']), 'servicio', 'tipo válido con actividades');
  assert.equal(pickTab('taller', ['clase', 'servicio']), 'clase', 'tipo sin actividades ahí');
  assert.equal(pickTab(null, ['servicio', 'taller']), 'servicio', 'sin tipo: el primero que tenga');
  assert.equal(pickTab(parseTypeParam('xyz'), ['clase', 'taller']), 'clase', 'tipo desconocido');
  assert.equal(pickTab('servicio', []), 'clase', 'nada disponible');
  assert.equal(pickTab(null, []), 'clase', 'nada disponible ni tipo');
  // R3.3: la pestaña tocada no tiene actividades en la sucursal nueva
  const tocada = 'servicio';
  assert.equal(pickTab(tocada, typesAt([box, belleza, taller], 'sur')), 'clase', 'pasa al primer tipo que sí tenga');
  assert.equal(pickTab(tocada, typesAt([box, belleza, taller], 'norte')), 'servicio', 'se queda si sí tiene');
});

test('R3.4 — pickedByType y typeTab: cuántas hay elegidas en cada pestaña', () => {
  assert.deepEqual(pickedByType([]), { clase: 0, servicio: 0, taller: 0 });
  assert.deepEqual(pickedByType([box, yoga, spa, rara]), { clase: 3, servicio: 1, taller: 0 });
  assert.equal(typeTab('clase', 0, true), 'Clases');
  assert.equal(typeTab('clase', 1, true), 'Clases · 1');
  assert.equal(typeTab('servicio', 2, true), 'Servicios · 2');
  assert.equal(typeTab('taller', 0, false), 'Talleres · pronto'); // R3.1
  assert.equal(typeTab('servicio', 0, false), 'Servicios · pronto');
});

test('R3.5 — chosenNote: todo lo elegido, en el orden en que se eligió, con su sección', () => {
  assert.equal(chosenNote([]), '');
  assert.equal(chosenNote([box]), 'Ya elegiste: «Box Matutino Adultos» (Clases).');
  assert.equal(chosenNote([box, spa]), 'Ya elegiste: «Box Matutino Adultos» (Clases), «Servicio SPA» (Servicios).');
  assert.equal(chosenNote([spa, yoga, taller]), 'Ya elegiste: «Servicio SPA» (Servicios), «Yoga» (Clases), «Taller de flexibilidad» (Talleres).');
});

test('R3.5 — removedNote: todo lo que se quitó, con su sección', () => {
  assert.equal(removedNote([]), '');
  assert.equal(removedNote([rara]), 'Quité: «Twerk» (Clases).');
  assert.equal(removedNote([rara, belleza]), 'Quité: «Twerk» (Clases), «Belleza» (Servicios).');
});

// ---------------- Panel: lo que se manda al guardar ----------------

const pole: Service = {
  id: '23bca803-3435-441d-9826-36deafcabf55',
  title: 'Pole nivel 1',
  price: 150,
  durationMinutes: 60,
  description: 'Para empezar',
  locationId: null,
  capacity: 6,
  professionalId: 'p-ana',
  whatsapp: '525512345678'
};

test('R4.1 y R4.2 — serviceBody con el campo Sección: manda activity_type; vacía o desconocida va como clase', () => {
  assert.equal(serviceBody({ ...pole, activityType: null }, false, true).activity_type, 'clase', 'sin sección');
  assert.equal(serviceBody({ ...pole }, false, true).activity_type, 'clase', 'alta nueva, sin la llave');
  assert.equal(serviceBody({ ...pole, activityType: 'clase' }, false, true).activity_type, 'clase');
  assert.equal(serviceBody({ ...pole, activityType: 'servicio' }, false, true).activity_type, 'servicio', 'se conserva al editar otra cosa');
  assert.equal(serviceBody({ ...pole, activityType: 'taller' }, true, true).activity_type, 'taller');
  assert.equal(serviceBody({ ...pole, activityType: 'curso' as any }, false, true).activity_type, 'clase', 'desconocida');
});

test('R4.2 — serviceBody sin el campo Sección: lo mismo de hoy, sin activity_type', () => {
  const conSeccion: Service = { ...pole, activityType: 'servicio' };
  assert.deepEqual(serviceBody(conSeccion, false, false), {
    title: 'Pole nivel 1',
    price: 150,
    duration_minutes: 60,
    description: 'Para empezar',
    location_id: null
  });
  assert.deepEqual(serviceBody(conSeccion, true, false), {
    title: 'Pole nivel 1',
    price: 150,
    duration_minutes: 60,
    description: 'Para empezar',
    location_id: null,
    capacity: 6,
    professional_id: 'p-ana',
    whatsapp: '525512345678'
  });
});
