// Pruebas del bloque "una persona del equipo a la vez" en la base (supabase/schema.sql). Spec: .kiro/specs/37-una-persona-a-la-vez/
// La comprobación contra la base de verdad está en supabase/pruebas/37-una-persona-a-la-vez.sql (se corre en Supabase y se revierte).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// npm test corre desde la raíz del repo
const SCHEMA = fs.readFileSync(path.resolve('supabase', 'schema.sql'), 'utf8');
const RESPALDO = fs.readFileSync(path.resolve('supabase', 'respaldos', '37-antes.sql'), 'utf8');

// Solo el bloque de este cambio, entre sus dos marcas
const bloque = (): string => {
  const inicio = SCHEMA.indexOf('-- 37-una-persona-a-la-vez: inicio');
  const fin = SCHEMA.indexOf('-- 37-una-persona-a-la-vez: fin');
  assert.ok(inicio >= 0 && fin > inicio, 'falta el bloque 37-una-persona-a-la-vez en schema.sql');
  return SCHEMA.slice(inicio, fin);
};
const veces = (texto: string, parte: string): number => texto.split(parte).length - 1;
// Lo que el parche inserta (entre $t$ y $t$)
const regla = (): string => {
  const sql = bloque();
  const desde = sql.indexOf('v_rule constant text := $t$');
  assert.ok(desde >= 0, 'falta v_rule en el bloque');
  const inicio = desde + 'v_rule constant text := $t$'.length;
  return sql.slice(inicio, sql.indexOf('$t$', inicio));
};

test('R3.2 — el bloque está una sola vez y entre sus marcas', () => {
  assert.equal(veces(SCHEMA, '-- 37-una-persona-a-la-vez: inicio'), 1);
  assert.equal(veces(SCHEMA, '-- 37-una-persona-a-la-vez: fin'), 1);
  assert.equal(veces(regla(), '-- 37: una persona del equipo'), 1, 'la marca -- 37: va una sola vez en la regla');
});

test('R3.2 — el respaldo es la función de antes y su md5 es el que exige el parche', () => {
  const md5 = RESPALDO.match(/md5 de la definición: create_booking ([0-9a-f]{32})/)?.[1];
  assert.ok(md5, 'el encabezado del respaldo no trae el md5');
  assert.match(bloque(), new RegExp(`v_md5_antes constant text := '${md5}';`), 'el parche no exige el md5 del respaldo');
  // El cuerpo del respaldo (sin el encabezado ni el ";" final) da ese md5, igual que pg_get_functiondef
  const cuerpo = RESPALDO.slice(RESPALDO.indexOf('CREATE OR REPLACE FUNCTION public.create_booking('), RESPALDO.lastIndexOf('\n;'));
  assert.equal(crypto.createHash('md5').update(cuerpo + '\n').digest('hex'), md5);
  assert.doesNotMatch(cuerpo, /-- 37:/, 'el respaldo ya trae la regla');
});

test('R3.2 — el parche se salta si ya está, falla si la función es otra y exige el orden de los candados', () => {
  const sql = bloque();
  assert.match(sql, /if position\(v_marca in v_def\) > 0 then\s+return;/, 'no se salta si ya está aplicado');
  assert.match(sql, /if md5\(v_def\) <> v_md5_antes then\s+raise exception/, 'no exige el md5');
  assert.match(sql, /v_anchor constant text := '  -- Cupo general: se revisa el momento de inicio';/);
  assert.match(sql, /position\(v_anchor in v_def\) < position\('hashtext\(''pro:''' in v_def\)/, 'no exige que vaya después del candado por profesional');
  assert.match(sql, /v_new := replace\(v_def, v_anchor, v_rule \|\| v_anchor\);/, 'no inserta antes de "Cupo general"');
});

test('R3.2 — el bloque no cambia permisos ni políticas y comprueba permisos, security definer y search_path', () => {
  const sql = bloque().toLowerCase();
  assert.doesNotMatch(sql, /\bgrant\b|\brevoke\b|\bpolicy\b|alter table/, 'el bloque cambia permisos, políticas o tablas');
  assert.match(sql, /has_function_privilege\('anon', v_sig, 'execute'\) <> v_anon/);
  assert.match(sql, /has_function_privilege\('authenticated', v_sig, 'execute'\) <> v_auth/);
  assert.match(sql, /prosecdef and p\.proconfig = array\['search_path=public'\]/);
});

test('R1.1, R1.5, R1.6, R1.7 — la regla: con profesional, fuera de clase fija, mismo día, cualquier sucursal', () => {
  const r = regla().replace(/\s+/g, ' ');
  assert.match(r, /if not v_clase_fija and v_pro\.id is not null and exists \(/);
  assert.match(r, /b\.business_id = p_business and b\.booking_date = p_date and b\.professional_id = v_pro\.id and /);
  // Las citas que cuenta no se filtran por sucursal (R1.5); la sucursal solo decide si es la misma clase
  assert.doesNotMatch(r.slice(r.indexOf('where'), r.indexOf('and ( b.time_slot')), /location_id/, 'la regla no debe filtrar por sucursal (R1.5)');
  assert.match(r, /public\.class_slot_minutes\(b\.time_slot\) < v_end and public\.class_slot_minutes\(b\.time_slot\) \+ b\.total_duration > v_start/);
  assert.match(r, /raise exception 'slot_taken';/);
});

test('R1.1, R1.3, R1.5 — misma clase = mismos servicios (sin orden), misma hora y misma sucursal', () => {
  const r = regla().replace(/\s+/g, ' ');
  assert.match(r, /b\.time_slot <> p_time_slot or b\.location_id is distinct from v_location -- y en la misma sucursal or array\( select distinct e ->> 'id'/);
  assert.match(r, /\) is distinct from array\(select distinct e ->> 'id' from jsonb_array_elements\(v_services\) e order by 1\)/);
  assert.equal(veces(r, 'order by 1'), 2, 'los dos lados se comparan ordenados');
});

// ---------- Revisión en frío del PR #82 ----------

// Segundo do del bloque: agrega la sucursal a "misma clase" sobre la función ya parchada en vivo
const segundo = (): string => {
  const sql = bloque();
  const desde = sql.indexOf('do $p37b$');
  assert.ok(desde >= 0, 'falta el segundo do ($p37b$) del bloque');
  return sql.slice(desde, sql.indexOf('$p37b$;', desde));
};
const constante = (sql: string, nombre: string): string => {
  const m = sql.match(new RegExp(`${nombre} constant text := \\$t\\$([\\s\\S]*?)\\$t\\$;`));
  assert.ok(m, `falta ${nombre}`);
  return m[1];
};

test('R1.5, R3.2 — el segundo do agrega la sucursal solo sobre la función de la primera migración', () => {
  const sql = segundo();
  assert.match(sql, /v_md5_v1 constant text := 'a881bf9b00cf3f827ee7659232e7b694';/);
  assert.match(sql, /if position\(v_new_frag in v_def\) > 0 then\s+return;/, 'no se salta si ya tiene la sucursal');
  assert.match(sql, /if md5\(v_def\) <> v_md5_v1 then\s+raise exception/, 'no exige el md5 de la primera migración');
  assert.match(sql, /v_new := replace\(v_def, v_old_frag, v_new_frag\);/);
  const viejo = constante(sql, 'v_old_frag');
  const nuevo = constante(sql, 'v_new_frag');
  assert.equal(nuevo.replace('        or b.location_id is distinct from v_location  -- y en la misma sucursal\n', ''), viejo, 'el fragmento nuevo solo agrega la línea de la sucursal');
  assert.doesNotMatch(sql.toLowerCase(), /\bgrant\b|\brevoke\b|\bpolicy\b|alter table/);
  assert.match(sql, /has_function_privilege\('anon', v_sig, 'execute'\) <> v_anon/);
  assert.match(sql, /prosecdef and p\.proconfig = array\['search_path=public'\]/);
});

test('R3.2 — base nueva y base en vivo terminan con la misma función', () => {
  const cuerpo = RESPALDO.slice(RESPALDO.indexOf('CREATE OR REPLACE FUNCTION public.create_booking('), RESPALDO.lastIndexOf('\n;')) + '\n';
  const anchor = '  -- Cupo general: se revisa el momento de inicio';
  const final = regla();
  const lineaSucursal = '        or b.location_id is distinct from v_location  -- y en la misma sucursal\n';
  assert.equal(veces(final, lineaSucursal), 1);
  // En vivo: la primera migración (regla sin la sucursal) dio el md5 a881bf9b…
  const v1 = cuerpo.replace(anchor, final.replace(lineaSucursal, '') + anchor);
  assert.equal(crypto.createHash('md5').update(v1).digest('hex'), 'a881bf9b00cf3f827ee7659232e7b694');
  // … y el segundo do le agrega la sucursal
  const sql = segundo();
  const enVivo = v1.replace(constante(sql, 'v_old_frag'), constante(sql, 'v_new_frag'));
  // Base nueva: el primer do ya inserta la regla completa
  const nueva = cuerpo.replace(anchor, final + anchor);
  assert.equal(enVivo, nueva);
});

test('R3.1 — la regla va dentro de create_booking, la función que valida en el servidor', () => {
  assert.match(bloque(), /v_sig constant text := 'public\.create_booking\(uuid,text,text,uuid\[\],date,text,uuid,boolean,uuid\)';/);
  assert.equal(veces(segundo(), "v_sig constant text := 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)';"), 1);
});

test('R3.4 — el parche solo agrega la regla: no quita el freno de abuso ni el límite por celular', () => {
  const sql = bloque();
  assert.match(sql, /v_new := replace\(v_def, v_anchor, v_rule \|\| v_anchor\);/);
  assert.doesNotMatch(regla(), /rate_limited|too_many_bookings|max_bookings_per_phone/);
  assert.match(sql, /position\('rate_limited' in v_def\) = 0/);
  assert.match(sql, /position\('too_many_bookings' in v_def\) = 0/);
  assert.match(segundo(), /position\('rate_limited' in v_def\) = 0/);
  assert.match(segundo(), /position\('too_many_bookings' in v_def\) = 0/);
});
