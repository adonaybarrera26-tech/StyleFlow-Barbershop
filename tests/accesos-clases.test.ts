// Pruebas de que Accesos no habla del Maestro fuera de los estudios. Spec: .kiro/specs/23-servicios-etiquetas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROLE_ORDER, canManageAccess, roleHints, rolesToExplain, rolesYouCanGrant, type AdminRole } from '../services/roles';

const NIVELES: (AdminRole | null)[] = ['owner', 'manager', 'reception', 'teacher', null];

test('R2.2 — en un estudio, cada nivel da los mismos niveles que hoy', () => {
  assert.deepEqual(rolesYouCanGrant('owner', true), ['owner', 'manager', 'reception', 'teacher']);
  assert.deepEqual(rolesYouCanGrant('manager', true), ['reception', 'teacher']);
  assert.deepEqual(rolesYouCanGrant('reception', true), ['teacher']);
  assert.deepEqual(rolesYouCanGrant('teacher', true), []);
  assert.deepEqual(rolesYouCanGrant(null, true), []);
});

test('R2.2 — fuera de los estudios, nadie puede dar el nivel Maestro', () => {
  assert.deepEqual(rolesYouCanGrant('owner', false), ['owner', 'manager', 'reception']);
  assert.deepEqual(rolesYouCanGrant('manager', false), ['reception']);
  assert.deepEqual(rolesYouCanGrant('reception', false), []);
  assert.deepEqual(rolesYouCanGrant('teacher', false), []);
  assert.deepEqual(rolesYouCanGrant(null, false), []);
  for (const nivel of NIVELES) assert.ok(!rolesYouCanGrant(nivel, false).includes('teacher'), `${nivel} puede dar Maestro`);
});

test('R2.2 — quién ve la sección Accesos: fuera de los estudios, Recepción ya no', () => {
  const esperado: Record<string, [boolean, boolean]> = {
    owner: [true, true],
    manager: [true, true],
    reception: [true, false],
    teacher: [false, false],
    null: [false, false]
  };
  for (const nivel of NIVELES) {
    const [estudio, otro] = esperado[String(nivel)];
    assert.equal(canManageAccess(nivel, true), estudio, `${nivel} en un estudio`);
    assert.equal(canManageAccess(nivel, false), otro, `${nivel} fuera de los estudios`);
  }
});

test('R2.2 — la lista que explica los niveles no menciona al Maestro fuera de los estudios', () => {
  assert.deepEqual(rolesToExplain(true), ROLE_ORDER);
  assert.deepEqual(rolesToExplain(false), ['owner', 'manager', 'reception']);
});

test('R2.2 — las ayudas de cada nivel, con los textos exactos', () => {
  assert.deepEqual(roleHints(true), {
    owner: 'Todo, y agrega a cualquier nivel.',
    manager: 'La agenda y también servicios, precios, horarios, equipo y avisos. Agrega Recepción y Maestros.',
    reception: 'Atiende la agenda y los clientes. Agrega Maestros.',
    teacher: 'Ve solo su agenda y cambia su propio horario.'
  });
  const otro = roleHints(false);
  assert.equal(otro.owner, 'Todo, y agrega a cualquier nivel.');
  assert.equal(otro.manager, 'La agenda y también servicios, precios, horarios, equipo y avisos. Agrega Recepción.');
  assert.equal(otro.reception, 'Atiende la agenda y los clientes.');
  for (const nivel of rolesToExplain(false)) assert.doesNotMatch(otro[nivel], /aestro/, `la ayuda de ${nivel} habla del Maestro`);
});

// Pruebas de archivo: las pantallas usan las funciones con el tipo de negocio
const leer = (archivo: string): string => fs.readFileSync(path.resolve('pages', 'admin', archivo), 'utf8');

test('R2.2 — el panel pasa el tipo de negocio a canManageAccess y a AdminAccess', () => {
  const panel = leer('AdminDashboard.tsx');
  assert.match(panel, /canManageAccess\(role, classBusiness\)/, 'canManageAccess no recibe classBusiness');
  const acceso = panel.slice(panel.indexOf('<AdminAccess'), panel.indexOf('/>', panel.indexOf('<AdminAccess')));
  assert.match(acceso, /classBusiness=\{classBusiness\}/, 'AdminAccess no recibe classBusiness');
});

test('R2.2 — Accesos usa las funciones con el tipo de negocio y no filtra la lista de accesos', () => {
  const accesos = leer('AdminAccess.tsx');
  assert.match(accesos, /classBusiness: boolean;/, 'AdminAccess no pide classBusiness');
  assert.doesNotMatch(accesos, /ROLE_HINTS\[/, 'todavía usa ROLE_HINTS');
  assert.doesNotMatch(accesos, /ROLE_ORDER\.map/, 'todavía explica todos los niveles con ROLE_ORDER');
  assert.match(accesos, /rolesYouCanGrant\(myRole, classBusiness\)/);
  assert.match(accesos, /rolesToExplain\(classBusiness\)\.map/);
  assert.match(accesos, /roleHints\(classBusiness\)\[role\]/);
  assert.doesNotMatch(accesos, /entries\??\.filter\(/, 'la lista de accesos se filtra');
});
