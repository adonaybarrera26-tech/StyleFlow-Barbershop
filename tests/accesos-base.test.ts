// El nivel Maestro solo se da en negocios de clases, también en la base (supabase/schema.sql, sección 18).
// Spec: .kiro/specs/25-maestro-solo-estudios/
// La comprobación contra la base de verdad está en supabase/pruebas/25-maestro-solo-estudios.sql (se corre en Supabase y se revierte).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CLASS_CATEGORIES } from '../services/classes';

// npm test corre desde la raíz del repo
const SCHEMA = fs.readFileSync(path.resolve('supabase', 'schema.sql'), 'utf8');

// La ÚLTIMA definición de una función, sin comentarios y en una línea: schema.sql define dos veces varias de las
// de accesos (la versión vieja en la sección 17 y la vigente en la 18), y en la base queda la última.
const funcion = (nombre: string): string => {
  const inicio = SCHEMA.lastIndexOf(`create or replace function public.${nombre}(`);
  assert.ok(inicio >= 0, `falta la función ${nombre} en schema.sql`);
  const cuerpo = SCHEMA.indexOf('as $$', inicio);
  const fin = SCHEMA.indexOf('$$;', cuerpo + 5);
  assert.ok(cuerpo > 0 && fin > cuerpo, `no se encontró el cuerpo de ${nombre}`);
  return SCHEMA.slice(inicio, fin).replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
};

const REVISION =
  "if p_role = 'teacher' and not exists ( select 1 from public.businesses where id = p_business and category = 'estudio' ) then raise exception 'invalid_role'; end if;";

test('R1.1 — add_business_admin rechaza el nivel Maestro si el negocio no es estudio, antes de guardar nada', () => {
  const f = funcion('add_business_admin');
  const revision = f.indexOf(REVISION);
  assert.ok(revision > 0, 'falta la revisión del giro en la última definición de add_business_admin');
  // Después de revisar los permisos (R4.1: sin permiso se responde forbidden, sin importar el giro)…
  const permiso = f.indexOf("if not public.can_grant_role(v_role, p_role) then raise exception 'forbidden'; end if;");
  assert.ok(permiso > 0 && permiso < revision, 'la revisión del giro va después de can_grant_role');
  // …y antes de crear la ficha o el acceso (R1.2)
  assert.ok(f.indexOf('insert into') > revision, 'la revisión del giro va antes del primer insert');
  assert.doesNotMatch(f, /exception when/, 'nadie se traga el error');
});

test('R1.1 — la base y el panel usan el mismo criterio de "negocio de clases"', () => {
  assert.deepEqual([...CLASS_CATEGORIES], ['estudio'], 'si cambia CLASS_CATEGORIES, cambia también la revisión de add_business_admin');
});

test('R3.1 — ver, cambiar y quitar accesos no depende del giro', () => {
  for (const nombre of ['can_grant_role', 'list_business_admins', 'set_business_admin_role', 'remove_business_admin']) {
    assert.doesNotMatch(funcion(nombre), /category|businesses/, `${nombre} mira el giro: un Maestro viejo quedaría escondido`);
  }
  assert.match(funcion('set_business_admin_role'), /p_role not in \('owner', 'manager', 'reception'\) then raise exception 'invalid_role'/);
});

test('R4.2 — la función conserva security definer, search_path fijo y sus permisos', () => {
  const f = funcion('add_business_admin');
  assert.match(f, /security definer set search_path = public/);
  const permisos = SCHEMA.slice(SCHEMA.lastIndexOf('create or replace function public.add_business_admin('));
  const firma = 'public.add_business_admin(uuid, text, text, text, text, uuid)';
  assert.ok(permisos.includes(`revoke all on function ${firma} from public, anon, authenticated;`));
  assert.ok(permisos.includes(`grant execute on function ${firma} to authenticated;`));
  assert.doesNotMatch(SCHEMA, /grant execute on function public\.add_business_admin\([^)]*\) to [^;]*anon/);
});
