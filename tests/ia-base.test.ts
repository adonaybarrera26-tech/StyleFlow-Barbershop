// Pruebas de la puerta que rechaza los pases de IA en la API de datos (supabase/schema.sql). Spec: .kiro/specs/39-conectar-ia/
// La comprobación contra la base de verdad está en supabase/pruebas/39-conectar-ia.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const leer = (...p: string[]): string => fs.readFileSync(path.resolve(...p), 'utf8');
const SCHEMA = leer('supabase', 'schema.sql');

const bloque = (): string => {
  const inicio = SCHEMA.indexOf('-- 39-conectar-ia, puerta: inicio');
  const fin = SCHEMA.indexOf('-- 39-conectar-ia, puerta: fin');
  assert.ok(inicio >= 0 && fin > inicio, 'falta el bloque de la puerta en schema.sql');
  // Sin comentarios: así una línea comentada no cuenta como hecha
  return SCHEMA.slice(inicio, fin).replace(/--.*$/gm, '');
};

test('R1.1 — un pase con client_id se rechaza con 403 antes de cada petición a la base', () => {
  const sql = bloque();
  assert.match(sql, /->> 'client_id' is not null then\s+raise sqlstate 'PT403'/);
  assert.match(sql, /alter role authenticator set pgrst\.db_pre_request = 'public\.bloquear_pases_de_ia';/);
  assert.match(sql, /notify pgrst, 'reload config';/);
});

test('R1.1 — nada en schema.sql quita la puerta ni pone otra función en su lugar', () => {
  const sql = SCHEMA.replace(/--.*$/gm, '');
  assert.equal(sql.match(/pgrst\.db_pre_request/g)?.length, 1);
});

test('R1.2 — la función se puede ejecutar con los tres roles de la API y no usa permisos de más', () => {
  const sql = bloque();
  assert.match(sql, /grant execute on function public\.bloquear_pases_de_ia\(\) to anon, authenticated, service_role;/);
  assert.match(sql, /set search_path = ''/);
  assert.doesNotMatch(sql, /security definer/i);
});

test('R1.2 — los permisos se dan antes de encender la puerta, para que la app no se caiga en medio', () => {
  const sql = bloque();
  assert.ok(sql.indexOf('grant execute') < sql.indexOf('alter role authenticator'));
});

test('R1.3 — invite-admin pide el permiso a la base con la sesión de quien llama antes de crear la cuenta', () => {
  const fn = leer('supabase', 'functions', 'invite-admin', 'index.ts');
  const permiso = fn.indexOf("await callAsCaller('add_business_admin', token");
  const cuenta = fn.indexOf('/auth/v1/admin/users');
  assert.ok(permiso > 0 && cuenta > permiso, 'la cuenta se crearía sin pasar por la puerta');
  assert.match(fn.slice(permiso, cuenta), /if \(!added\.ok\) \{[\s\S]*?return json\(status/);
});
