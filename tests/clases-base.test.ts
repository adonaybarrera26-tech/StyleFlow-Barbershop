// Pruebas del bloque de clases con horario fijo en la base (supabase/schema.sql). Spec: .kiro/specs/22-clases-fijas/
// La comprobación contra la base de verdad está en supabase/pruebas/22-clases-fijas.sql (se corre en Supabase y se revierte).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CLASS_CATEGORIES } from '../services/classes';

// npm test corre desde la raíz del repo
const SCHEMA = fs.readFileSync(path.resolve('supabase', 'schema.sql'), 'utf8');
const RESPALDO = fs.readFileSync(path.resolve('supabase', 'respaldos', '22-antes.sql'), 'utf8');

// Solo el bloque de este cambio, entre sus dos marcas
const bloque = (): string => {
  const inicio = SCHEMA.indexOf('-- 22-clases-fijas: inicio');
  const fin = SCHEMA.indexOf('-- 22-clases-fijas: fin');
  assert.ok(inicio >= 0 && fin > inicio, 'falta el bloque 22-clases-fijas en schema.sql');
  return SCHEMA.slice(inicio, fin);
};

const junto = (texto: string): string => texto.replace(/\s+/g, ' ').trim();
const veces = (texto: string, parte: string): number => texto.split(parte).length - 1;

// Texto de "create table if not exists public.<tabla> ( … );"
const tabla = (nombre: string): string => {
  const sql = bloque();
  const desde = sql.indexOf(`create table if not exists public.${nombre} (`);
  assert.ok(desde >= 0, `falta la tabla ${nombre}`);
  return junto(sql.slice(desde, sql.indexOf(');', desde)));
};

// Texto de una función del bloque: desde "create or replace function public.<nombre>(" hasta su "$$;"
const funcion = (nombre: string): string => {
  const sql = bloque();
  const desde = sql.indexOf(`create or replace function public.${nombre}(`);
  assert.ok(desde >= 0, `falta la función ${nombre}`);
  return sql.slice(desde, sql.indexOf('$$;', sql.indexOf('as $$', desde)) + 3);
};

// Un "do $p22$ … $p22$;" del bloque que parcha una función
const parche = (nombre: string): string => {
  const sql = bloque();
  const marca = `pg_get_functiondef('public.${nombre}(`;
  const en = sql.indexOf(marca);
  assert.ok(en >= 0, `falta el parche de ${nombre}`);
  const desde = sql.lastIndexOf('do $p22$', en);
  return sql.slice(desde, sql.indexOf('$p22$;', en) + 6);
};

test('R1.2 y R6.6 — tablas de clases fijas, fechas canceladas y tope de avisos, sin datos de clientes', () => {
  const ct = tabla('class_times');
  assert.ok(ct.includes('business_id uuid not null references public.businesses (id) on delete cascade'));
  assert.ok(ct.includes('service_id uuid not null references public.services (id) on delete cascade'));
  assert.ok(ct.includes('professional_id uuid not null references public.professionals (id) on delete no action'), 'R6.9: la ficha con clases fijas no se borra');
  assert.ok(ct.includes('weekday smallint not null check (weekday between 0 and 6)'));
  assert.ok(ct.includes(String.raw`time_slot text not null check (time_slot ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')`));
  assert.ok(ct.includes('unique (service_id, weekday, time_slot)'));
  assert.doesNotMatch(ct, /\bactive\b/, 'quitar una clase fija es borrar la fila');

  const cc = tabla('class_cancellations');
  assert.ok(cc.includes('class_time_id uuid not null references public.class_times (id) on delete cascade'));
  assert.ok(cc.includes('class_date date not null'));
  assert.ok(cc.includes('unique (class_time_id, class_date)'));

  const cn = tabla('class_notices');
  assert.ok(cn.includes('business_id uuid not null references public.businesses (id) on delete cascade'));

  for (const t of [ct, cc, cn]) {
    assert.doesNotMatch(t, /customer|phone|celular|nombre|\bname\b/i, 'R6.6: sin datos de clientes');
  }
  for (const indice of ['class_times (business_id, weekday)', 'class_times (professional_id, weekday)', 'class_cancellations (business_id, class_date)']) {
    assert.ok(bloque().includes(indice), `falta el índice ${indice}`);
  }
});

test('Solo negocios de clases — los giros que acepta el bloque son los de CLASS_CATEGORIES', () => {
  const guard = funcion('class_times_guard');
  const giros = [...guard.matchAll(/v_biz\.category is distinct from '([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(giros, [...CLASS_CATEGORIES]);
  assert.ok(guard.includes(`v_biz.plan is distinct from 'completa'`), 'solo plan Completa');
});

test('R6.4 — RLS, políticas y permisos exactos', () => {
  const sql = junto(bloque());
  for (const t of ['class_times', 'class_cancellations', 'class_notices']) {
    assert.ok(sql.includes(`alter table public.${t} enable row level security;`), `RLS en ${t}`);
  }
  assert.ok(sql.includes('revoke all on public.class_times, public.class_cancellations, public.class_notices from anon, authenticated;'));
  assert.ok(sql.includes('grant select on public.class_times, public.class_cancellations to anon, authenticated;'));
  assert.ok(sql.includes('grant insert, delete on public.class_times, public.class_cancellations to authenticated;'));
  assert.ok(sql.includes('grant update (weekday, time_slot, professional_id) on public.class_times to authenticated;'));
  assert.doesNotMatch(sql, /grant [^;]*class_notices/, 'class_notices sin permisos');
  assert.doesNotMatch(sql, /policy \w+ on public\.class_notices/, 'class_notices sin políticas');

  assert.ok(sql.includes('create policy class_times_insert on public.class_times for insert to authenticated with check (public.can_edit_class(business_id, service_id, professional_id));'));
  assert.ok(sql.includes('create policy class_times_update on public.class_times for update to authenticated using (public.can_edit_class(business_id, service_id, professional_id)) with check (public.can_edit_class(business_id, service_id, professional_id));'));
  assert.ok(sql.includes('create policy class_times_delete on public.class_times for delete to authenticated using (public.can_edit_class(business_id, service_id, professional_id));'));
  assert.ok(sql.includes('create policy class_times_read on public.class_times for select to anon, authenticated using (true);'));
  assert.ok(sql.includes('create policy class_cancellations_read on public.class_cancellations for select to anon, authenticated using (true);'));
  for (const accion of ['insert', 'delete']) {
    const desde = sql.indexOf(`create policy class_cancellations_${accion}`);
    const politica = sql.slice(desde, sql.indexOf(';', desde));
    assert.ok(politica.includes('public.can_edit_class(c.business_id, c.service_id, c.professional_id)'), `class_cancellations_${accion}`);
    assert.ok(politica.includes('c.business_id = class_cancellations.business_id'), `class_cancellations_${accion}: mismo negocio`);
  }
});

test('R3.2 y R3.3 — can_edit_class: Dueño, Gerencia y Recepción; el Maestro solo con la clase fija y el servicio a su nombre', () => {
  const f = junto(funcion('can_edit_class'));
  assert.ok(f.includes(`public.my_admin_role(p_business) in ('owner', 'manager', 'reception') then true`));
  assert.ok(f.includes(`public.my_admin_role(p_business) = 'teacher' then p_professional = public.my_professional(p_business)`));
  assert.ok(f.includes('s.professional_id = public.my_professional(p_business)'));
  assert.ok(f.includes('security definer'));
  const sql = junto(bloque());
  assert.ok(sql.includes('revoke all on function public.can_edit_class(uuid, uuid, uuid) from public, anon, authenticated;'));
  assert.ok(sql.includes('grant execute on function public.can_edit_class(uuid, uuid, uuid) to authenticated;'));
});

test('Seguridad — toda función del bloque fija su search_path, y ninguna más que can_edit_class tiene permiso', () => {
  const sql = bloque();
  const nombres = [...sql.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
  assert.ok(nombres.length >= 20, 'faltan funciones');
  for (const nombre of nombres) {
    assert.ok(funcion(nombre).includes('set search_path = public'), `${nombre} sin search_path`);
    assert.ok(junto(sql).includes(`revoke all on function public.${nombre}(`), `${nombre} sin revoke`);
  }
  const grants = [...sql.matchAll(/grant execute on function public\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(grants, ['can_edit_class']);
  assert.doesNotMatch(sql, /drop function/i);
});

test('R1.2 a R1.8 — reglas al capturar, en su orden, con el candado del negocio', () => {
  const guard = funcion('class_times_guard');
  const orden = ['invalid_class', 'class_needs_capacity', 'one_change_at_a_time', 'class_duplicate', 'class_needs_location',
    'teacher_not_available', 'class_after_midnight', 'class_overlap: ', 'too_many_classes', 'class_take_notice'];
  let antes = guard.indexOf(`pg_advisory_xact_lock(hashtext('class_times:' || new.business_id::text))`);
  assert.ok(antes >= 0, 'falta el candado class_times:<negocio>');
  for (const codigo of orden) {
    const en = guard.indexOf(codigo, antes);
    assert.ok(en > antes, `${codigo} fuera de orden`);
    antes = en;
  }
  assert.ok(guard.includes('>= 300'), 'R6.7: 300 clases fijas por negocio');
  assert.ok(guard.includes(`' ya tiene ' || v_other.title || ' ' || public.es_at(v_other.time_slot) || ' ese día.'`), 'R1.6: el texto del cruce');
  assert.ok(guard.includes('> 1440'), 'R1.7');
  const capacidad = funcion('services_keep_class_capacity');
  assert.ok(capacidad.includes(`pg_advisory_xact_lock(hashtext('class_times:' || new.business_id::text))`));
  assert.ok(capacidad.includes('class_keeps_capacity'));
});

test('R2.1, R2.5 y R2.8 — al cambiar el maestro pasan las citas próximas; al cambiar el día se quitan las fechas canceladas próximas', () => {
  const f = junto(funcion('class_times_after_change'));
  assert.ok(f.includes(`b.services @> jsonb_build_array(jsonb_build_object('id', new.service_id))`));
  assert.ok(f.includes('b.business_id = new.business_id'));
  assert.ok(f.includes('public.class_is_upcoming(b.booking_date, b.time_slot)'));
  assert.ok(f.includes('array[new.professional_id], true'), 'el aviso va solo al maestro nuevo');
  assert.ok(f.includes('if new.weekday <> old.weekday then delete from public.class_cancellations'));
  assert.ok(f.includes('public.class_is_upcoming(x.class_date, old.time_slot)'), 'R2.5: con la hora de antes del cambio');
  assert.doesNotMatch(f, /time_slot <> old\.time_slot/, 'R2.8: cambiar solo la hora no toca las fechas canceladas');
});

test('R4.1 a R4.8 y R6.10 — cancelar y reactivar: primero la fila, luego el candado; tope de avisos en los "before"', () => {
  const guard = funcion('class_cancellations_guard');
  const fila = guard.indexOf('for update');
  const candado = guard.indexOf(`pg_advisory_xact_lock(hashtext('class_times:'`);
  assert.ok(fila >= 0 && candado > fila, 'primero for update de la fila, luego el candado');
  let antes = candado;
  for (const codigo of ['class_already_cancelled', 'invalid_cancel_date', 'too_many_cancellations', 'class_take_notice']) {
    const en = guard.indexOf(codigo, antes);
    assert.ok(en > antes, `${codigo} fuera de orden`);
    antes = en;
  }
  assert.ok(guard.includes('>= 500'), 'R6.7: 500 fechas canceladas próximas');

  const borrar = funcion('class_cancellations_before_delete');
  assert.ok(borrar.includes('pg_trigger_depth() > 1'), 'no bloquea cascadas ni el borrado de R2.5');
  assert.ok(borrar.indexOf('for update') < borrar.indexOf(`hashtext('class_times:'`));
  assert.ok(borrar.indexOf('invalid_restore_date') < borrar.indexOf('class_take_notice'), 'R4.8 antes del tope');

  const reactivar = funcion('class_cancellations_after_delete');
  assert.ok(reactivar.includes('pg_trigger_depth() > 1'), 'R4.5: sin aviso al borrarse sola');
  assert.ok(reactivar.includes('extract(dow from old.class_date)::integer <> v_ct.weekday'));

  const tope = junto(funcion('class_notices_left'));
  assert.ok(tope.includes(`select 30 - count(*)::integer`));
  assert.ok(tope.includes(`n.created_at > now() - interval '10 minutes'`));
  const anota = funcion('class_take_notice');
  assert.ok(anota.includes('class_changes_limit'));
  // Los "after" solo mandan el aviso: no anotan en el tope
  for (const nombre of ['class_times_after_change', 'class_cancellations_after_insert', 'class_cancellations_after_delete']) {
    assert.ok(!funcion(nombre).includes('class_take_notice'), `${nombre} no debe anotar en el tope`);
  }
  assert.ok(junto(funcion('class_cancellations_after_insert')).includes('array[v_ct.professional_id], false'), 'R4.3: a todo el negocio y al maestro');
});

test('R6.8 — el parche de create_booking cuenta sus anclas, conserva lo que ya hacía y compara permisos', () => {
  const p = parche('create_booking');
  assert.ok(p.includes(`raise exception 'create_booking cambió: revisar el parche de la sección 22'`));
  assert.ok(p.includes(`if position('-- 22: clase con horario fijo' in v_def) > 0 then`), 'no se repite');
  for (const ancla of ['v_a_declare', 'v_a_pro', 'v_a_rule20', 'v_a_start', 'v_a_work', 'v_phone_start', 'v_phone_end', 'v_a_cupo', 'v_a_loop_end']) {
    assert.ok(p.includes(`(length(v_def) - length(replace(v_def, ${ancla}, ''))) / length(${ancla}) <> 1`), `ancla ${ancla} sin contar`);
  }
  for (const sigue of [`position('rate_limited' in v_def) = 0`, `position('slot_taken' in v_def) = 0`,
    `position('''whatsapp'', s.whatsapp' in v_def) = 0`, `position('''professionalId'', s.professional_id' in v_def) = 0`,
    `position('invalid_professional' in v_def) = 0`, `position(v_a_rule20 in v_def) = 0`]) {
    assert.ok(p.includes(sigue), `falta comprobar ${sigue}`);
  }
  assert.ok(p.includes('if v_phone_new is distinct from v_phone_old then'), 'el bloque del celular idéntico');
  assert.ok(p.includes(`has_function_privilege('anon', 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)', 'execute') <> v_anon_before`));
  assert.ok(p.includes(`has_function_privilege('authenticated', 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)', 'execute') <> v_auth_before`));
});

test('R6.8 — saltos: tres abiertos y tres cerrados; ninguno abierto a través del bloque del celular', () => {
  const p = parche('create_booking');
  assert.equal(veces(p, 'if not v_clase_fija then -- 22: salto'), 3);
  assert.equal(veces(p, 'end if; -- 22: fin del salto'), 3);
  // Los horarios se cierran antes del celular y el ciclo "Cupo por clase" se abre después
  assert.ok(p.includes('v_new := replace(v_new, v_a_start, v_close_before_start || v_a_start);'));
  assert.ok(p.includes('v_new := replace(v_new, v_phone_start, v_close_before_phone || v_phone_start);'));
  assert.ok(p.includes('v_new := replace(v_new, v_a_cupo, v_open_cupo || v_a_cupo);'));
  assert.ok(p.includes('v_new := replace(v_new, v_a_loop_end, v_a_loop_end || v_close_cupo);'));
  assert.ok(p.includes(`position('-- 22: salto' in v_phone_new) > 0`), 'se revisa que no haya saltos dentro del bloque del celular');
  // En la función de antes, el celular va entre los horarios y el cupo
  const antes = RESPALDO.slice(RESPALDO.indexOf('CREATE OR REPLACE FUNCTION public.create_booking('));
  assert.ok(antes.indexOf('  if v_break_start is not null') < antes.indexOf('  -- Límite de citas próximas por celular'));
  assert.ok(antes.indexOf(`raise exception 'too_many_bookings'`) < antes.indexOf('  -- Cupo por clase'));
});

test('R5.2, R6.1 y R6.3 — clase fija en dos pasos, con su maestro y su cupo después de los candados', () => {
  const p = parche('create_booking');
  // Primer paso: for share de la fila, por negocio, sin mirar las cancelaciones
  const desde = p.indexOf('select ct.* into v_ct');
  const primero = p.slice(desde, p.indexOf('for share;', desde));
  assert.ok(desde >= 0 && primero.includes('where ct.business_id = p_business'));
  assert.ok(!primero.includes('class_cancellations'), 'la cancelación va en otra consulta');
  // Segundo paso: otra consulta con la cancelación, el maestro activo, los lugares y la sucursal efectiva
  const segundo = p.slice(p.indexOf('for share;', desde), p.indexOf(`raise exception 'past_time'`, desde));
  for (const parte of ['public.class_location(p_business, s.location_id)', 'v_ct_capacity is null', 'v_location is distinct from v_ct_location',
    'from public.class_cancellations x', 't.active', `raise exception 'not_a_class_time'`]) {
    assert.ok(segundo.includes(parte), `segundo paso sin ${parte}`);
  }
  assert.ok(p.includes(`raise exception 'class_alone'`));
  assert.ok(p.includes('p_professional := v_ct.professional_id;'), 'R6.3');
  assert.ok(p.includes('if not public.class_is_upcoming(p_date, p_time_slot) then'), 'R5.12');
  // El paso va antes de las revisiones de profesional
  assert.ok(p.includes('v_new := replace(v_new, v_a_pro, v_step || v_a_pro);'));
  // Cupo: candado class: y conteo sin maestro
  const cupo = p.slice(p.indexOf('v_close_cupo constant text'));
  const candado = cupo.indexOf(`pg_advisory_xact_lock(hashtext('class:' || v_ct_service::text || ':' || p_date::text || ':' || p_time_slot))`);
  assert.ok(candado >= 0 && cupo.indexOf('select count(*) into v_ct_taken') > candado);
  const conteo = cupo.slice(cupo.indexOf('select count(*) into v_ct_taken'), cupo.indexOf('if v_ct_taken >= v_ct_capacity'));
  assert.doesNotMatch(conteo, /professional_id|location_id/, 'R5.2: sin filtrar por maestro ni sucursal');
  assert.ok(p.includes(`position('hashtext(''class:''' in v_def) > position('hashtext(''bookings:''' in v_def)`));
  // R5.7: la cita libre no se cruza con la clase fija de su maestro
  assert.ok(p.includes('and ct.professional_id = v_pro.id'));
});

test('R5.9 y R6.9 — reagendar avisa al maestro nuevo; la ficha con clases fijas no se borra', () => {
  const core = parche('reschedule_booking_core');
  assert.ok(core.includes('select b.professional_id into v_pro from public.bookings b where b.id = v_new;'));
  assert.ok(core.includes(`position('array[v_old.professional_id' in v_def) = 0`));
  const mio = parche('reschedule_my_booking');
  assert.ok(mio.includes('select b.professional_id into v_nuevo from public.bookings b where b.id = v_new;'));
  assert.ok(mio.includes(`'array[v_old.professional_id, v_nuevo]'`));
  assert.ok(mio.includes(`'where pr.id = v_nuevo)'`));
  const quitar = parche('remove_business_admin');
  assert.ok(quitar.includes('and not exists (select 1 from public.class_times ct where ct.professional_id = v_card) then'));
  assert.ok(quitar.includes(`raise exception 'remove_business_admin cambió: revisar el parche de la sección 22'`));
});

test('Respaldo — 22-antes.sql trae las cuatro funciones de antes', () => {
  for (const f of ['create_booking', 'reschedule_booking_core', 'reschedule_my_booking', 'remove_business_admin']) {
    assert.equal(veces(RESPALDO, `CREATE OR REPLACE FUNCTION public.${f}(`), 1, f);
  }
  assert.ok(!RESPALDO.includes('class_times'), 'el respaldo es de antes del cambio');
});
