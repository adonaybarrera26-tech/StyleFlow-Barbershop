// Pruebas del bloque de la tarjeta de lealtad en la base (supabase/schema.sql). Spec: .kiro/specs/24-tarjeta-lealtad/
// La comprobación contra la base de verdad está en supabase/pruebas/24-tarjeta-lealtad.sql (se corre en Supabase y se revierte).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// npm test corre desde la raíz del repo
const SCHEMA = fs.readFileSync(path.resolve('supabase', 'schema.sql'), 'utf8');

// Solo el bloque de este cambio, entre sus dos marcas
const bloque = (): string => {
  const inicio = SCHEMA.indexOf('-- 24-tarjeta-lealtad: inicio');
  const fin = SCHEMA.indexOf('-- 24-tarjeta-lealtad: fin');
  assert.ok(inicio >= 0 && fin > inicio, 'falta el bloque 24-tarjeta-lealtad en schema.sql');
  return SCHEMA.slice(inicio, fin);
};

const junto = (texto: string): string => texto.replace(/\s+/g, ' ').trim();
const veces = (texto: string, parte: string): number => texto.split(parte).length - 1;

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

// Texto de una política: desde "create policy <nombre>" hasta su ";"
const politica = (nombre: string): string => {
  const sql = bloque();
  const desde = sql.indexOf(`create policy ${nombre}`);
  assert.ok(desde >= 0, `falta la política ${nombre}`);
  return junto(sql.slice(desde, sql.indexOf(';', desde)));
};

const FUNCIONES = [
  'loyalty_phone_key', 'loyalty_visits', 'loyalty_counts', 'loyalty_stamps', 'loyalty_programs_touch',
  'get_loyalty_balances', 'get_loyalty_dates', 'redeem_loyalty', 'get_loyalty_program', 'get_my_loyalty',
];
const PANEL = ['get_loyalty_balances', 'get_loyalty_dates', 'redeem_loyalty'];
const PUBLICAS = ['get_loyalty_program', 'get_my_loyalty'];
const INTERNAS = ['loyalty_phone_key', 'loyalty_visits', 'loyalty_counts', 'loyalty_stamps', 'loyalty_programs_touch'];

test('R5.1, R5.2 y R5.4 — tablas de la tarjeta y de los canjes, con sus check y sin nombres', () => {
  const lp = tabla('loyalty_programs');
  assert.ok(lp.includes('business_id uuid primary key references public.businesses (id) on delete cascade'));
  assert.ok(lp.includes('enabled boolean not null default false'));
  assert.ok(lp.includes('goal smallint not null default 10 check (goal between 3 and 50)'));
  assert.ok(lp.includes('char_length(reward) between 3 and 80'));
  assert.ok(lp.includes('reward = btrim(reward)'));
  assert.ok(lp.includes("reward !~ '[[:cntrl:]]'"), 'R5.4: sin saltos de línea ni tabuladores');
  assert.ok(lp.includes("reward !~ '[\\u0080-\\u009f]'"), 'R5.4: sin los caracteres de control U+0080 a U+009F, sin depender del idioma de la base');
  assert.ok(lp.includes('strpos(reward, chr(8232)) = 0') && lp.includes('strpos(reward, chr(8233)) = 0'), 'R5.4: sin U+2028 ni U+2029');
  assert.ok(lp.includes('starts_at timestamptz not null default now()'));

  const lr = tabla('loyalty_redemptions');
  assert.ok(lr.includes('business_id uuid not null references public.businesses (id) on delete cascade'));
  assert.ok(lr.includes("phone_key text not null check (phone_key ~ '^[0-9]{10}$')"));
  assert.ok(lr.includes('stamps_used smallint not null check (stamps_used between 3 and 50)'));
  assert.ok(lr.includes('created_by uuid default auth.uid()'));
  // R5.2: solo celular (10 dígitos), cuándo, sellos y quién
  const columnas = lr.slice(lr.indexOf('(') + 1).split(/,(?![^(]*\))/).map((c) => c.trim().split(' ')[0]);
  assert.deepEqual(columnas, ['id', 'business_id', 'phone_key', 'stamps_used', 'created_at', 'created_by']);
  assert.doesNotMatch(lr, /name|nombre|customer/i);
});

test('R5.1 — RLS y políticas: la tarjeta la cambian Dueño y Gerencia con tarjeta activa y plan Completa; los canjes de hoy se deshacen', () => {
  const sql = junto(bloque());
  assert.ok(sql.includes('alter table public.loyalty_programs enable row level security'));
  assert.ok(sql.includes('alter table public.loyalty_redemptions enable row level security'));

  assert.ok(politica('loyalty_programs_select').includes('for select to authenticated using (public.is_business_admin(business_id))'));
  const upd = politica('loyalty_programs_update');
  assert.ok(upd.includes('for update to authenticated'));
  for (const parte of ['using (', 'with check (']) {
    const desde = upd.indexOf(parte);
    assert.ok(desde >= 0, `falta ${parte}`);
  }
  assert.equal(veces(upd, "public.my_admin_role(business_id) in ('owner', 'manager')"), 2);
  assert.equal(veces(upd, 'enabled'), 2, 'R1.6: con la tarjeta activa');
  assert.equal(veces(upd, "b.plan = 'completa'"), 2, 'R1.6: con plan Completa');

  assert.ok(politica('loyalty_redemptions_select').includes("public.my_admin_role(business_id) in ('owner', 'manager', 'reception')"));
  const del = politica('loyalty_redemptions_delete');
  assert.ok(del.includes('for delete to authenticated'));
  assert.ok(del.includes("public.my_admin_role(business_id) in ('owner', 'manager')"));
  assert.ok(del.includes("(created_at at time zone 'America/Mexico_City')::date = (now() at time zone 'America/Mexico_City')::date"), 'R5.6: solo los de hoy');
  // R1.2: nadie del panel crea ni borra tarjetas, ni crea canjes directo
  assert.doesNotMatch(sql, /create policy \w+ on public\.loyalty_programs for (insert|delete)/);
  assert.doesNotMatch(sql, /create policy \w+ on public\.loyalty_redemptions for insert/);
  // La regla del día va en la política, no en un disparador (así se puede borrar un negocio completo)
  assert.doesNotMatch(sql, /trigger \w+ before delete on public\.loyalty_redemptions/);
});

test('R1.2 y R5.1 — revoke all antes de cada grant y los grant exactos', () => {
  const sql = junto(bloque());
  const grants = sql.match(/grant [^;]+;/g) ?? [];
  for (const g of grants) {
    const objeto = g.replace(/^grant .*? on /, '').replace(/ to .*$/, '');
    const revoke = `revoke all on ${objeto} from public, anon, authenticated;`;
    const enRevoke = sql.indexOf(revoke);
    assert.ok(enRevoke >= 0 && enRevoke < sql.indexOf(g), `falta "${revoke}" antes de "${g}"`);
  }
  assert.ok(sql.includes('grant select, update (goal, reward) on table public.loyalty_programs to authenticated;'));
  assert.ok(sql.includes('grant select, delete on table public.loyalty_redemptions to authenticated;'));
  assert.doesNotMatch(sql, /grant [^;]*\b(enabled|starts_at)\b[^;]*;/, 'R1.2: enabled y starts_at no se cambian desde el panel');
  for (const f of PANEL) {
    assert.ok(sql.match(new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to authenticated;`)), `falta el grant de ${f}`);
  }
  for (const f of PUBLICAS) {
    assert.ok(sql.match(new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to anon, authenticated;`)), `falta el grant de ${f}`);
  }
  for (const f of INTERNAS) {
    assert.ok(sql.match(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon, authenticated;`)), `falta el revoke de ${f}`);
    assert.doesNotMatch(sql, new RegExp(`grant [^;]* on function public\\.${f}\\(`), `${f} es interna`);
  }
});

test('el bloque se puede correr varias veces, con search_path fijo y sin datos de clientes', () => {
  const sql = bloque();
  assert.doesNotMatch(sql, /create table (?!if not exists)/);
  assert.equal(veces(sql, 'create policy'), veces(sql, 'drop policy if exists'));
  assert.equal(veces(sql, 'create trigger'), veces(sql, 'drop trigger if exists'));
  assert.doesNotMatch(sql, /create function /);
  for (const f of FUNCIONES) {
    const def = funcion(f);
    assert.ok(def.includes('security definer'), `${f} sin security definer`);
    assert.ok(def.includes('set search_path = public'), `${f} sin search_path fijo`);
  }
  assert.doesNotMatch(sql, /cami|interlomas|slug\s*=/i, 'el bloque no trae ningún slug de cliente');
  assert.doesNotMatch(sql, /insert into public\.loyalty_programs/, 'nadie se activa desde schema.sql');
});

test('el bloque de #24 va después del de #22', () => {
  const fin22 = SCHEMA.indexOf('-- 22-clases-fijas: fin');
  const inicio24 = SCHEMA.indexOf('-- 24-tarjeta-lealtad: inicio');
  assert.ok(fin22 > 0 && inicio24 > fin22);
});

test('R1.4 — "hoy" en Ciudad de México y nunca current_date', () => {
  assert.ok(funcion('loyalty_visits').includes("(now() at time zone 'America/Mexico_City')::date"));
  assert.ok(funcion('loyalty_visits').includes("(lp.starts_at at time zone 'America/Mexico_City')::date"));
  assert.doesNotMatch(bloque(), /current_date/);
});

test('R1.7, R1.8 y R3.3 — loyalty_visits es la única lista: agrupa por fecha y hora, junta los nombres y quita las fechas canceladas', () => {
  const v = junto(funcion('loyalty_visits'));
  assert.ok(v.includes('group by c.phone_key, c.booking_date, c.time_slot'), 'R1.8');
  assert.ok(v.includes("left join lateral (select e ->> 'title' as title from jsonb_array_elements(coalesce(c.services, '[]'::jsonb)) e) s on true"), 'R3.3');
  assert.ok(v.includes("string_agg(distinct s.title, ', ' order by s.title)"));
  assert.ok(v.includes('not exists ( select 1 from public.class_times ct join public.class_cancellations cc on cc.class_time_id = ct.id and cc.class_date = c.booking_date'), 'R1.7');
  assert.ok(v.includes("c.services @> jsonb_build_array(jsonb_build_object('id', ct.service_id))"));
  assert.ok(v.includes('ct.time_slot = c.time_slot'));
  assert.doesNotMatch(v, /weekday/, 'R1.7: no se compara el día de la clase fija');
  assert.ok(junto(funcion('loyalty_counts')).includes('public.loyalty_visits(p_business, p_phone_key, p_all)'));
  assert.ok(junto(funcion('get_loyalty_dates')).includes('public.loyalty_visits(p_business, v_key, false)'));
});

test('R5.9 — p_all sin valor por omisión, filtro del celular antes de agrupar y solo los saldos piden todo el negocio', () => {
  for (const f of ['loyalty_visits', 'loyalty_counts']) {
    const def = junto(funcion(f));
    assert.ok(def.includes(`public.${f}(p_business uuid, p_phone_key text, p_all boolean)`), `${f}: parámetros`);
    assert.doesNotMatch(def.slice(0, def.indexOf(')')), /default/, `${f}: sin default`);
    assert.ok(def.includes('(p_all or'), `${f}: filtra con (p_all or`);
    assert.doesNotMatch(def, /p_phone_key is null or/);
  }
  const v = junto(funcion('loyalty_visits'));
  assert.ok(v.indexOf('(p_all or public.loyalty_phone_key(b.customer_phone) = p_phone_key)') < v.indexOf('group by'), 'antes de agrupar');
  const sql = junto(bloque());
  assert.equal(veces(sql, 'public.loyalty_counts(p_business, null, true)'), 1);
  assert.ok(junto(funcion('get_loyalty_balances')).includes('public.loyalty_counts(p_business, null, true)'));
  assert.ok(junto(funcion('loyalty_stamps')).includes('public.loyalty_counts(p_business, p_phone_key, false)'));
  for (const f of ['get_my_loyalty', 'redeem_loyalty']) {
    assert.ok(junto(funcion(f)).includes('public.loyalty_stamps(p_business, v_key)'), `${f} cuenta solo ese celular`);
  }
  const st = junto(funcion('loyalty_stamps'));
  assert.ok(st.indexOf("if p_phone_key is null then raise exception 'invalid_phone'") >= 0);
  assert.ok(st.indexOf('invalid_phone') < st.indexOf('loyalty_counts'));
});

test('R5.4 — una sola regla del celular, la de get_my_tickets', () => {
  const k = junto(funcion('loyalty_phone_key'));
  assert.ok(k.includes(String.raw`regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')`));
  assert.ok(k.includes('between 10 and 15'));
  assert.ok(k.includes('right(d, 10)'));
});

test('R3.7, R3.8 y R1.9 — una sola cuenta, con full join y coalesce', () => {
  assert.equal(veces(bloque(), 'greatest(0'), 1, 'solo loyalty_counts escribe greatest(0');
  const c = junto(funcion('loyalty_counts'));
  assert.ok(c.includes('greatest(0'));
  assert.ok(c.includes('full join u using (phone_key)'));
  assert.ok(c.includes('coalesce(v.earned, 0)') && c.includes('coalesce(u.used, 0)'));
  assert.ok(c.includes('r.created_at >= p.starts_at'), 'R1.5: canjes desde la hora exacta');
  assert.ok(junto(funcion('loyalty_stamps')).includes('coalesce((select c.stamps from'));
  assert.ok(junto(funcion('get_my_loyalty')).includes('least(coalesce(public.loyalty_stamps(p_business, v_key), 0), v_goal)'));
  assert.ok(junto(funcion('redeem_loyalty')).includes('coalesce(v_stamps, 0) < v_goal'));
  for (const f of ['get_loyalty_balances', 'get_loyalty_dates']) {
    assert.ok(funcion(f).includes("'[]'::jsonb"), `${f} regresa [] y no null`);
  }
});

test('R5.8 y R1.6 — las funciones del panel revisan acceso y tarjeta; las públicas leen enabled con coalesce', () => {
  for (const f of PANEL) {
    const def = junto(funcion(f));
    assert.ok(def.includes('v_role := public.my_admin_role(p_business);'), f);
    assert.ok(def.includes("if v_role is null or v_role not in ('owner', 'manager', 'reception') then raise exception 'not_allowed'"), f);
    assert.doesNotMatch(def, /if not \(?public\.my_admin_role/);
    assert.ok(def.indexOf('not_allowed') < def.indexOf('select lp.enabled'), `${f}: acceso antes que tarjeta`);
    assert.ok(def.includes("if not coalesce(v_enabled, false) or v_plan is distinct from 'completa' then"), f);
  }
  for (const f of PUBLICAS) {
    assert.ok(junto(funcion(f)).includes("if not coalesce(v_enabled, false) or v_plan is distinct from 'completa' then return null;"), f);
  }
  assert.ok(junto(funcion('get_loyalty_balances')).includes("then return '[]'::jsonb;"));
  for (const f of ['get_loyalty_dates', 'redeem_loyalty']) {
    const def = junto(funcion(f));
    assert.ok(def.includes("raise exception 'loyalty_off'"), f);
    assert.ok(def.indexOf('loyalty_off') < def.indexOf('invalid_phone'), `${f}: tarjeta antes que celular`);
  }
  const mine = junto(funcion('get_my_loyalty'));
  assert.ok(mine.indexOf('return null') < mine.indexOf('invalid_phone'), 'get_my_loyalty: tarjeta antes que celular');
});

test('R5.5 — candado por negocio y celular antes de contar, y canje con la meta del día', () => {
  const r = junto(funcion('redeem_loyalty'));
  const candado = r.indexOf("pg_advisory_xact_lock(hashtext('loyalty:' || p_business::text || ':' || v_key))");
  assert.ok(candado >= 0, 'falta el candado');
  assert.ok(candado < r.indexOf('v_stamps := public.loyalty_stamps'), 'el candado va antes de contar');
  assert.ok(r.includes("raise exception 'not_enough_stamps'"));
  assert.ok(r.includes('insert into public.loyalty_redemptions (business_id, phone_key, stamps_used) values (p_business, v_key, v_goal)'));
  assert.doesNotMatch(r, /customer_name|nombre/, 'el canje sin nombres');
});

test('loyalty_programs_touch pone updated_at', () => {
  const sql = junto(bloque());
  assert.ok(junto(funcion('loyalty_programs_touch')).includes('new.updated_at := now();'));
  assert.ok(sql.includes('create trigger loyalty_programs_touch before update on public.loyalty_programs for each row execute function public.loyalty_programs_touch();'));
});
