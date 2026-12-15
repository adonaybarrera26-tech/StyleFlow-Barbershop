// Pruebas de las reglas de horas en la base (supabase/schema.sql). Spec: .kiro/specs/21-medias-horas/
// La comprobación contra la base de verdad está en supabase/pruebas/21-medias-horas.sql (se corre en Supabase).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// npm test corre desde la raíz del repo
const SCHEMA = fs.readFileSync(path.resolve('supabase', 'schema.sql'), 'utf8');
const HORA = String.raw`'^([01][0-9]|2[0-3]):[0-5][0-9]$'`;
const COLUMNAS = ['work_start', 'work_end', 'break_start', 'break_end'];

// Solo el bloque de este cambio, entre sus dos marcas
const bloque = (): string => {
  const inicio = SCHEMA.indexOf('-- 21-medias-horas: inicio');
  const fin = SCHEMA.indexOf('-- 21-medias-horas: fin');
  assert.ok(inicio >= 0 && fin > inicio, 'falta el bloque 21-medias-horas en schema.sql');
  return SCHEMA.slice(inicio, fin);
};

// Texto de una regla: desde "add constraint <nombre>" hasta el punto y coma
const regla = (nombre: string): string => {
  const sql = bloque();
  const desde = sql.indexOf(`add constraint ${nombre} check`);
  assert.ok(desde >= 0, `falta la regla ${nombre}`);
  return sql.slice(desde, sql.indexOf(';', desde)).replace(/\s+/g, ' ');
};

// "x" sin espacios de más, para comparar condiciones
const junto = (texto: string): string => texto.replace(/\s+/g, ' ').trim();

test('R3.2 — las tres tablas exigen una hora válida (00:00 a 23:59) en cada una de sus cuatro horas', () => {
  const settings = regla('settings_times_format');
  assert.ok(settings.includes(`work_start ~ ${HORA}`), 'settings: work_start');
  assert.ok(settings.includes(`work_end ~ ${HORA}`), 'settings: work_end');
  assert.ok(settings.includes(`(break_start is null or break_start ~ ${HORA})`), 'settings: break_start');
  assert.ok(settings.includes(`(break_end is null or break_end ~ ${HORA})`), 'settings: break_end');
  // Las dos horas de trabajo de settings no pueden ir con "or": deben cumplirse las dos
  assert.doesNotMatch(settings, /work_start ~ [^)]* or work_end/);

  for (const tabla of ['locations', 'professionals']) {
    const sql = regla(`${tabla}_times_format`);
    for (const columna of COLUMNAS) {
      assert.ok(sql.includes(`(${columna} is null or ${columna} ~ ${HORA})`), `${tabla}: ${columna}`);
    }
  }
  // Todas las condiciones de formato van unidas con "and"
  for (const nombre of ['settings_times_format', 'locations_times_format', 'professionals_times_format']) {
    assert.doesNotMatch(regla(nombre), /\) or \(/, `${nombre} une condiciones con "or"`);
  }
});

test('R3.3 — las tres tablas exigen el orden de las horas y descansos completos', () => {
  const settings = regla('settings_times_order');
  for (const condicion of [
    'work_end > work_start',
    '(break_start is null) = (break_end is null)',
    '(break_start is null or break_end > break_start)',
  ]) {
    assert.ok(settings.includes(junto(condicion)), `settings_times_order: ${condicion}`);
  }
  for (const tabla of ['locations', 'professionals']) {
    const sql = regla(`${tabla}_times_order`);
    for (const condicion of [
      '(work_start is null) = (work_end is null)',
      '(work_start is null or work_end > work_start)',
      '(break_start is null) = (break_end is null)',
      '(break_start is null or (break_end > break_start and work_start is not null))',
    ]) {
      assert.ok(sql.includes(junto(condicion)), `${tabla}_times_order: ${condicion}`);
    }
  }
});

test('R3.4 — el intervalo sigue entre 5 y 240 minutos en settings y en locations', () => {
  assert.match(SCHEMA, /slot_interval integer not null default 30 check \(slot_interval between 5 and 240\)/);
  assert.match(SCHEMA, /slot_interval integer check \(slot_interval is null or slot_interval between 5 and 240\)/);
});

test('R3.1, R3.5 — el bloque nuevo solo agrega reglas: sin políticas, permisos ni cambios de datos', () => {
  const sql = bloque().toLowerCase();
  for (const palabra of ['policy', 'grant', 'revoke', 'update', 'insert', 'delete', 'truncate', 'not valid']) {
    assert.ok(!new RegExp(`\\b${palabra}\\b`).test(sql), `el bloque trae "${palabra}"`);
  }
  // Las reglas se agregan a las tres tablas, cada una con su "drop constraint if exists" (se puede volver a correr)
  for (const nombre of [
    'settings_times_format', 'settings_times_order',
    'locations_times_format', 'locations_times_order',
    'professionals_times_format', 'professionals_times_order',
  ]) {
    assert.ok(sql.includes(`drop constraint if exists ${nombre}`), `falta el drop de ${nombre}`);
  }
});
