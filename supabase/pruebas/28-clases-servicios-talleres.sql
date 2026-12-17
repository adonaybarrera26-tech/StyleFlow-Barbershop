-- Comprobación de las secciones Clases, Servicios y Talleres en la base. Spec: .kiro/specs/28-clases-servicios-talleres/
--
-- Se corre en Supabase (editor de SQL o conector) después de aplicar el bloque "28-clases-servicios-talleres" de
-- schema.sql. No deja nada guardado: todo va dentro de un bloque que al final lanza un error a propósito, y ese error
-- revierte todos los cambios. El resultado viene en el mensaje de ese error:
--   "RESULTADO: N casos bien de N. Fallos: ninguno"
-- No toca negocios de clientes ni los demo que ya existen: crea sus propios negocios de prueba (demo-prueba-28-*),
-- con sus actividades y accesos, y todo se revierte al final. No toca la columna activity_sections de ningún
-- negocio que ya existe ni la sección de ninguna actividad que ya existe.
--
-- Cada caso dice lo que se espera: 'ok', 'rls' (lo rechaza un permiso o una política: 42501), un sqlstate de
-- 5 caracteres (23514 es un check) o 'filas:N' (la consulta regresa N). Las sesiones se simulan con
-- request.jwt.claims y "set local role authenticated" (o anon), como supabase/pruebas/24-tarjeta-lealtad.sql.

do $prueba$
declare
  -- negocios de prueba
  e uuid; otro uuid;
  -- actividades de prueba
  pole uuid; spa uuid; ajena uuid;
  -- correos de prueba
  m_dueno constant text := 'dueno@prueba28.test';
  m_recep constant text := 'recepcion@prueba28.test';
  m_otro constant text := 'otro@prueba28.test';
  v_total integer;
  v_bien integer;
  v_fallos text;
begin
  -- Ayudantes de la prueba (temporales: se revierten con todo lo demás)
  execute $f$create temp table pg_temp.res (n serial, nombre text, fallo text)$f$;
  -- sesion(): pone la sesión simulada; sin_sesion(): vuelve a postgres
  execute $f$
    create function pg_temp.sesion(p_email text) returns void
    language plpgsql as $c$
    begin
      if p_email = 'anon' then
        perform set_config('request.jwt.claims', '{"role":"anon"}', true);
        execute 'set local role anon';
      elsif p_email is not null then
        perform set_config('request.jwt.claims', json_build_object('email', p_email, 'role', 'authenticated')::text, true);
        execute 'set local role authenticated';
      end if;
    end
    $c$
  $f$;
  execute $f$
    create function pg_temp.sin_sesion() returns void
    language plpgsql as $c$
    begin
      execute 'reset role';
      perform set_config('request.jwt.claims', '', true);
    end
    $c$
  $f$;
  execute $f$
    create function pg_temp.caso(p_esperado text, p_sql text, p_email text default null) returns text
    language plpgsql as $c$
    declare
      v_msg text;
      v_state text;
      v_n bigint;
    begin
      begin
        perform pg_temp.sesion(p_email);
        if p_esperado like 'filas:%' then
          execute p_sql into v_n;
        else
          execute p_sql;
        end if;
        perform pg_temp.sin_sesion();
        if p_esperado like 'filas:%' then
          if v_n::text = substr(p_esperado, 7) then return ''; end if;
          return 'dio ' || coalesce(v_n::text, 'nada');
        end if;
        if p_esperado = 'ok' then return ''; end if;
        return 'se aceptó';
      exception when others then
        get stacked diagnostics v_msg = message_text, v_state = returned_sqlstate;
        perform pg_temp.sin_sesion();
        if p_esperado = v_msg or (p_esperado = 'rls' and v_state = '42501') or p_esperado = v_state then
          return '';
        end if;
        return 'error ' || v_state || ': ' || v_msg;
      end;
    end
    $c$
  $f$;
  -- c(): corre un caso y anota el resultado
  execute $f$
    create function pg_temp.c(p_nombre text, p_esperado text, p_sql text, p_email text default null) returns void
    language plpgsql as $c$
    begin
      insert into pg_temp.res (nombre, fallo) values (p_nombre, pg_temp.caso(p_esperado, p_sql, p_email));
    end
    $c$
  $f$;
  -- v(): anota una comprobación directa
  execute $f$
    create function pg_temp.v(p_nombre text, p_bien boolean, p_detalle text default '') returns void
    language plpgsql as $c$
    begin
      insert into pg_temp.res (nombre, fallo) values (p_nombre, case when coalesce(p_bien, false) then '' else 'no: ' || coalesce(p_detalle, '') end);
    end
    $c$
  $f$;

  -- ===================================================================================
  -- Columnas y permisos, leídos del catálogo
  perform pg_temp.v('R1.1 activity_type es texto, acepta vacío y no tiene valor por defecto',
    exists (select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'services' and column_name = 'activity_type'
              and data_type = 'text' and is_nullable = 'YES' and column_default is null));
  perform pg_temp.v('R1.2 existe el check services_activity_type_check',
    exists (select 1 from pg_constraint where conname = 'services_activity_type_check' and conrelid = 'public.services'::regclass and contype = 'c'));
  perform pg_temp.v('R1.3 activity_sections es booleana, nunca vacía y en false por defecto',
    exists (select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'businesses' and column_name = 'activity_sections'
              and data_type = 'boolean' and is_nullable = 'NO' and column_default = 'false'));
  perform pg_temp.v('R6.1 authenticated puede actualizar activity_type (grant de columna)',
    has_column_privilege('authenticated', 'public.services', 'activity_type', 'UPDATE'));
  perform pg_temp.v('R6.2 anon no puede actualizar activity_type',
    not has_column_privilege('anon', 'public.services', 'activity_type', 'UPDATE'));
  perform pg_temp.v('R1.3 y R6.2 authenticated no puede actualizar activity_sections',
    not has_column_privilege('authenticated', 'public.businesses', 'activity_sections', 'UPDATE'));
  perform pg_temp.v('R1.3 y R6.2 anon no puede actualizar activity_sections',
    not has_column_privilege('anon', 'public.businesses', 'activity_sections', 'UPDATE'));

  -- ===================================================================================
  -- Negocios, actividades y accesos de prueba
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-28', 'Prueba 28', 'estudio', 'completa') returning id into e;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-28-otro', 'Prueba 28 otro', 'estudio', 'completa') returning id into otro;

  insert into public.services (business_id, title, price, duration_minutes) values (e, 'Pole nivel 1', 100, 60) returning id into pole;
  insert into public.services (business_id, title, price, duration_minutes) values (e, 'Masaje', 300, 60) returning id into spa;
  insert into public.services (business_id, title, price, duration_minutes) values (otro, 'Yoga', 100, 60) returning id into ajena;

  insert into public.admins (business_id, email, role) values (e, m_dueno, 'owner');
  insert into public.admins (business_id, email, role) values (e, m_recep, 'reception');
  insert into public.admins (business_id, email, role) values (otro, m_otro, 'owner');

  -- ===================================================================================
  -- R1.1 y R1.3: lo nuevo nace vacío y apagado
  perform pg_temp.v('R1.1 una alta sin el dato queda vacía',
    (select activity_type is null from public.services where id = pole));
  perform pg_temp.v('R1.3 un negocio nuevo queda en false',
    (select activity_sections = false from public.businesses where id = e));
  perform pg_temp.c('R1.1 el Dueño da de alta una actividad sin el dato', 'ok',
    format('insert into public.services (business_id, title, price, duration_minutes) values (%L, %L, 100, 60)', e, 'Alta sin sección'), m_dueno);
  perform pg_temp.v('R1.1 … queda vacía',
    (select activity_type is null from public.services where business_id = e and title = 'Alta sin sección'));
  perform pg_temp.c('R4.2 el Dueño da de alta un taller (insert ya está dado a toda la tabla)', 'ok',
    format('insert into public.services (business_id, title, price, duration_minutes, activity_type) values (%L, %L, 500, 120, %L)', e, 'Taller de flexibilidad', 'taller'), m_dueno);
  perform pg_temp.v('R4.2 … queda como taller',
    (select activity_type = 'taller' from public.services where business_id = e and title = 'Taller de flexibilidad'));

  -- ===================================================================================
  -- R1.2: el check rechaza cualquier otro valor, sin importar quién lo mande
  perform pg_temp.c('R1.2 postgres guarda "yoga"', '23514', format('update public.services set activity_type = %L where id = %L', 'yoga', pole));
  perform pg_temp.c('R1.2 postgres guarda "Clase" (con mayúscula)', '23514', format('update public.services set activity_type = %L where id = %L', 'Clase', pole));
  perform pg_temp.c('R1.2 postgres guarda "clase " (con espacio)', '23514', format('update public.services set activity_type = %L where id = %L', 'clase ', pole));
  perform pg_temp.c('R1.2 postgres guarda cadena vacía', '23514', format('update public.services set activity_type = %L where id = %L', '', pole));
  perform pg_temp.c('R1.2 el Dueño guarda "curso"', '23514', format('update public.services set activity_type = %L where id = %L', 'curso', pole), m_dueno);
  perform pg_temp.c('R1.2 el Dueño da de alta con "<script>"', '23514',
    format('insert into public.services (business_id, title, price, duration_minutes, activity_type) values (%L, %L, 100, 60, %L)', e, 'Mala', '<script>'), m_dueno);
  perform pg_temp.v('R1.2 … la actividad sigue vacía', (select activity_type is null from public.services where id = pole));

  -- ===================================================================================
  -- R6.1: el admin del negocio cambia lo suyo
  perform pg_temp.c('R6.1 el Dueño pone su actividad en Servicio', 'filas:1',
    format('with x as (update public.services set activity_type = %L where id = %L returning 1) select count(*) from x', 'servicio', spa), m_dueno);
  perform pg_temp.v('R6.1 … quedó en servicio', (select activity_type = 'servicio' from public.services where id = spa));
  perform pg_temp.c('R6.1 el Dueño pone su actividad en Taller', 'filas:1',
    format('with x as (update public.services set activity_type = %L where id = %L returning 1) select count(*) from x', 'taller', pole), m_dueno);
  perform pg_temp.c('R6.1 el Dueño la pone en Clase', 'filas:1',
    format('with x as (update public.services set activity_type = %L where id = %L returning 1) select count(*) from x', 'clase', pole), m_dueno);
  perform pg_temp.v('R6.1 … quedó en clase', (select activity_type = 'clase' from public.services where id = pole));

  -- R6.1 (riesgo aceptado): Recepción del mismo negocio también puede, igual que con los demás campos de servicios
  perform pg_temp.c('R6.1 Recepción del mismo negocio cambia la sección (riesgo aceptado)', 'filas:1',
    format('with x as (update public.services set activity_type = %L where id = %L returning 1) select count(*) from x', 'taller', spa), m_recep);
  perform pg_temp.v('R6.1 … quedó en taller', (select activity_type = 'taller' from public.services where id = spa));

  -- ===================================================================================
  -- R6.2: sin sesión o de otro negocio no se cambia nada
  perform pg_temp.c('R6.2 anon intenta cambiar la sección', 'rls',
    format('update public.services set activity_type = %L where id = %L', 'servicio', pole), 'anon');
  perform pg_temp.v('R6.2 … sigue en clase', (select activity_type = 'clase' from public.services where id = pole));
  perform pg_temp.c('R6.2 el admin de otro negocio intenta cambiar la sección', 'filas:0',
    format('with x as (update public.services set activity_type = %L where id = %L returning 1) select count(*) from x', 'servicio', pole), m_otro);
  perform pg_temp.v('R6.2 … sigue en clase', (select activity_type = 'clase' from public.services where id = pole));
  perform pg_temp.c('R6.2 el Dueño intenta cambiar la sección de una actividad de otro negocio', 'filas:0',
    format('with x as (update public.services set activity_type = %L where id = %L returning 1) select count(*) from x', 'taller', ajena), m_dueno);
  perform pg_temp.v('R6.2 … sigue vacía', (select activity_type is null from public.services where id = ajena));

  -- R6.2: nadie authenticated (tampoco el admin del propio negocio) ni anon prende las secciones
  perform pg_temp.c('R6.2 el Dueño intenta prender las secciones de su negocio', 'rls',
    format('update public.businesses set activity_sections = true where id = %L', e), m_dueno);
  perform pg_temp.c('R6.2 Recepción intenta prender las secciones de su negocio', 'rls',
    format('update public.businesses set activity_sections = true where id = %L', e), m_recep);
  perform pg_temp.c('R6.2 el admin de otro negocio intenta prender las secciones', 'rls',
    format('update public.businesses set activity_sections = true where id = %L', e), m_otro);
  perform pg_temp.c('R6.2 anon intenta prender las secciones', 'rls',
    format('update public.businesses set activity_sections = true where id = %L', e), 'anon');
  perform pg_temp.v('R6.2 … el negocio sigue en false', (select activity_sections = false from public.businesses where id = e));

  -- ===================================================================================
  -- Error a propósito: revierte todo lo de arriba y muestra el resultado
  select count(*), count(*) filter (where fallo = ''), coalesce(string_agg(nombre || ': ' || fallo, ' | ' order by n) filter (where fallo <> ''), 'ninguno')
  into v_total, v_bien, v_fallos
  from pg_temp.res;
  raise exception 'RESULTADO: % casos bien de %. Fallos: %', v_bien, v_total, v_fallos;
end
$prueba$;
