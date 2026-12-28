// Pruebas del bloque de las secciones Clases, Servicios y Talleres en la base (supabase/schema.sql).
// Spec: .kiro/specs/28-clases-servicios-talleres/
// La comprobación contra la base de verdad está en supabase/pruebas/28-clases-servicios-talleres.sql (se corre en Supabase y se revierte).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// npm test corre desde la raíz del repo
const SCHEMA = fs.readFileSync(path.resolve('supabase', 'schema.sql'), 'utf8');

// Solo el bloque de este cambio, entre sus dos marcas
const bloque = (): string => {
  const inicio = SCHEMA.indexOf('-- 28-clases-servicios-talleres: inicio');
  const fin = SCHEMA.indexOf('-- 28-clases-servicios-talleres: fin');
  assert.ok(inicio >= 0 && fin > inicio, 'falta el bloque 28-clases-servicios-talleres en schema.sql');
  return SCHEMA.slice(inicio, fin);
};

const junto = (texto: string): string => texto.replace(/\s+/g, ' ').trim();
// El bloque sin comentarios: así lo que dicen los comentarios no cuenta como SQL
const sinComentarios = (texto: string): string => texto.replace(/--[^\n]*/g, '');
const sql = (): string => junto(sinComentarios(bloque()));

test('R1.1 — services.activity_type es texto y sin valor por defecto', () => {
  const s = sql();
  assert.ok(s.includes('alter table public.services add column if not exists activity_type text;'), 'falta la columna activity_type');
  const columna = s.slice(s.indexOf('add column if not exists activity_type'), s.indexOf(';', s.indexOf('add column if not exists activity_type')));
  assert.doesNotMatch(columna, /default|not null/, 'activity_type no lleva default ni not null: las filas que ya existen quedan vacías');
  assert.doesNotMatch(s, /update public\.services/, 'el bloque no cambia ninguna actividad');
});

test('R1.2 — check con nombre y los tres valores, agregado solo si no existe', () => {
  const s = sql();
  assert.ok(
    s.includes("if not exists (select 1 from pg_constraint where conname = 'services_activity_type_check' and conrelid = 'public.services'::regclass) then"),
    'el check se agrega solo si no existe, como services_whatsapp_check'
  );
  assert.ok(
    s.includes("alter table public.services add constraint services_activity_type_check check (activity_type in ('clase', 'servicio', 'taller'));"),
    'falta el check con los tres valores'
  );
  assert.match(s, /do \$\$ begin if not exists .* end if; end; \$\$;/, 'el check va dentro de un bloque do $$');
});

test('R1.3 — businesses.activity_sections booleana, nunca vacía y en false por defecto', () => {
  const s = sql();
  assert.ok(s.includes('alter table public.businesses add column if not exists activity_sections boolean not null default false;'));
  assert.doesNotMatch(s, /update public\.businesses/, 'nadie se prende desde schema.sql');
  assert.doesNotMatch(bloque(), /cami|interlomas|slug\s*=/i, 'el bloque no trae ningún slug de cliente');
});

test('R6.1 y R6.2 — solo el grant de la columna en services; nada en businesses, ni políticas ni funciones', () => {
  const s = sql();
  const grants = s.match(/grant [^;]+;/g) ?? [];
  assert.deepEqual(grants, ['grant update (activity_type) on public.services to authenticated;']);
  assert.doesNotMatch(s, /on (table )?public\.businesses/, 'R1.3: ningún grant ni revoke en businesses');
  assert.doesNotMatch(s, /\brevoke\b/, 'el bloque no quita permisos');
  assert.doesNotMatch(s, /create policy|drop policy|alter policy/, 'R6.1: sin cambios de políticas');
  assert.doesNotMatch(s, /\bfunction\b|\btrigger\b/, 'R6.1: sin funciones ni disparadores');
  assert.doesNotMatch(s, /\banon\b/, 'anon no recibe nada');
});

test('el bloque va después del de #24 y del revoke all de las tablas, y nada después le quita el grant', () => {
  const fin24 = SCHEMA.indexOf('-- 24-tarjeta-lealtad: fin');
  const inicio28 = SCHEMA.indexOf('-- 28-clases-servicios-talleres: inicio');
  assert.ok(fin24 > 0 && inicio28 > fin24, 'el bloque de #28 va después del de #24');
  const revoke = SCHEMA.indexOf('revoke all on public.businesses, public.services');
  assert.ok(revoke > 0 && revoke < inicio28, 'el bloque de #28 va después del revoke all');
  assert.equal(SCHEMA.lastIndexOf('revoke all on public.businesses, public.services'), revoke, 'no hay otro revoke all de services después');
  // Los bloques que vienen después (como el 37) no pueden quitar el grant ni la columna: ningún revoke que toque
  // services, activity_type o todas las tablas, y ningún drop de activity_type (un revoke sobre una función sí se vale)
  const resto = SCHEMA.slice(SCHEMA.indexOf('-- 28-clases-servicios-talleres: fin'));
  for (const revoke of resto.match(/\brevoke\b[^;]*;/gi) ?? []) {
    assert.doesNotMatch(revoke, /(public\.)?services\b|activity_type|all tables/i, `después del bloque de #28 hay un revoke que le quita el grant: ${revoke}`);
  }
  assert.doesNotMatch(resto, /drop column (if exists )?activity_type/i, 'después del bloque de #28 se borra activity_type');
});
