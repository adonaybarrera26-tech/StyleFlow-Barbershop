-- Comprobación de las clases con horario fijo en la base. Spec: .kiro/specs/22-clases-fijas/
--
-- Se corre en Supabase (editor de SQL) después de aplicar el bloque "22-clases-fijas" de schema.sql.
-- No deja nada guardado: todo va dentro de un bloque que al final lanza un error a propósito, y ese error
-- revierte todos los cambios (también los avisos de Telegram que se pusieron en la fila de envío: pg_net solo manda
-- lo que se guarda). El resultado viene en el mensaje de ese error:
--   "RESULTADO: N casos bien de N. Fallos: ninguno"
-- No toca negocios de clientes ni los demo que ya existen: crea sus propios negocios de prueba (demo-prueba-22-*),
-- con su equipo, servicios, accesos y chats de prueba, y todo se revierte al final.
--
-- Cada caso dice lo que se espera: 'ok' (se acepta), el código del error (por ejemplo 'class_duplicate'),
-- 'rls' (lo rechaza un permiso o una política: 42501), un sqlstate de 5 caracteres, o 'filas:N' (la consulta
-- regresa N). Para simular sesiones se usa request.jwt.claims y "set local role authenticated" (o anon).
-- Las fechas salen de hoy en Ciudad de México, así que se puede correr cualquier día. Un caso usa la hora 23:59
-- de hoy: si se corre justo a las 11:59 p.m., ese caso falla.

do $prueba$
declare
  v_hoy date := (now() at time zone 'America/Mexico_City')::date;
  v_dow integer := extract(dow from (now() at time zone 'America/Mexico_City')::date)::integer;
  v_dom date; v_lun date; v_mar date; v_mie date; v_jue date; v_vie date; v_sab date;
  -- negocios de prueba
  e uuid; barb uuid; basica uuid; suc uuid; lim uuid;
  -- equipo
  pa uuid; pb uuid; pc uuid; ph uuid; barb_pro uuid; bas_pro uuid; ps uuid; pl1 uuid; lp1 uuid; lp2 uuid;
  -- servicios
  yoga uuid; pilates uuid; libre uuid; sinlug uuid; corto uuid; spin uuid; temporal uuid;
  barb_svc uuid; bas_svc uuid; barre uuid; aereo uuid; lcorto uuid;
  -- sucursales
  l1 uuid; l2 uuid;
  -- clases fijas y citas
  ct_mon uuid; ct_t uuid; ct_t2 uuid; ct_k uuid; ct_k2 uuid; ct_q uuid; ct_kc1 uuid; ct_kc2 uuid; ct_rx uuid; ct_tmp uuid;
  ct_spin uuid; ct_spin_vie uuid; ct_wed uuid; ct_lim uuid;
  b_pasada uuid; b1 uuid; b2 uuid; b3 uuid; b4 uuid; s1 uuid; s2 uuid; s_hoy uuid; s_nuevo uuid;
  v_q bigint; v_n integer; v_k integer; v_ct uuid;
  -- correos de prueba
  m_dueno constant text := 'dueno@prueba22.test';
  m_recep constant text := 'recepcion@prueba22.test';
  m_ana constant text := 'ana@prueba22.test';
  m_beto constant text := 'beto@prueba22.test';
  m_otro constant text := 'otro@prueba22.test';
  v_total integer;
  v_bien integer;
  v_fallos text;
begin
  v_dom := v_hoy + ((0 - v_dow + 6) % 7) + 1;
  v_lun := v_hoy + ((1 - v_dow + 6) % 7) + 1;
  v_mar := v_hoy + ((2 - v_dow + 6) % 7) + 1;
  v_mie := v_hoy + ((3 - v_dow + 6) % 7) + 1;
  v_jue := v_hoy + ((4 - v_dow + 6) % 7) + 1;
  v_vie := v_hoy + ((5 - v_dow + 6) % 7) + 1;
  v_sab := v_hoy + ((6 - v_dow + 6) % 7) + 1;

  -- Ayudantes de la prueba (temporales: se revierten con todo lo demás)
  execute $f$create temp table pg_temp.res (n serial, nombre text, fallo text)$f$;
  execute $f$
    create function pg_temp.caso(p_esperado text, p_sql text, p_email text default null) returns text
    language plpgsql as $c$
    declare
      v_msg text;
      v_state text;
      v_n bigint;
    begin
      begin
        if p_email = 'anon' then
          perform set_config('request.jwt.claims', '{"role":"anon"}', true);
          execute 'set local role anon';
        elsif p_email is not null then
          perform set_config('request.jwt.claims', json_build_object('email', p_email, 'role', 'authenticated')::text, true);
          execute 'set local role authenticated';
        end if;
        if p_esperado like 'filas:%' then
          execute p_sql into v_n;
        else
          execute p_sql;
        end if;
        execute 'reset role';
        perform set_config('request.jwt.claims', '', true);
        if p_esperado like 'filas:%' then
          if v_n::text = substr(p_esperado, 7) then return ''; end if;
          return 'dio ' || coalesce(v_n::text, 'nada');
        end if;
        if p_esperado = 'ok' then return ''; end if;
        return 'se aceptó';
      exception when others then
        get stacked diagnostics v_msg = message_text, v_state = returned_sqlstate;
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
  -- cita(): una cita guardada directo (como las de antes de las clases fijas), sin pasar por create_booking
  execute $f$
    create function pg_temp.cita(p_biz uuid, p_svcs uuid[], p_fecha date, p_hora text, p_pro uuid, p_tel text) returns uuid
    language sql as $c$
      insert into public.bookings (business_id, customer_name, customer_phone, services, total_price, total_duration,
                                   booking_date, time_slot, professional_id)
      select p_biz, 'Prueba 22', p_tel,
             (select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title)) from public.services s where s.id = any(p_svcs)),
             0, (select sum(s.duration_minutes) from public.services s where s.id = any(p_svcs)),
             p_fecha, p_hora, p_pro
      returning id
    $c$
  $f$;
  -- avisos(): cuántos avisos de Telegram nuevos (después de p_desde) hay en la fila de envío con un texto
  execute $f$
    create function pg_temp.avisos(p_texto text, p_desde bigint) returns bigint
    language sql as $c$
      select count(*) from net.http_request_queue q where q.id > p_desde and convert_from(q.body, 'UTF8') like '%' || p_texto || '%'
    $c$
  $f$;

  -- ===================================================================================
  -- Negocios, equipo, servicios, accesos y chats de prueba
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-22', 'Prueba 22', 'estudio', 'completa') returning id into e;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-22-barberia', 'Prueba 22 barbería', 'barberia', 'completa') returning id into barb;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-22-basica', 'Prueba 22 básica', 'estudio', 'basica') returning id into basica;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-22-sucursales', 'Prueba 22 sucursales', 'estudio', 'completa') returning id into suc;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-22-limites', 'Prueba 22 límites', 'estudio', 'completa') returning id into lim;
  update public.settings set work_start = '09:00', work_end = '20:00', break_start = null, break_end = null, off_days = '{0}'
  where business_id = e;
  update public.settings set work_start = '09:00', work_end = '20:00', break_start = null, break_end = null, off_days = '{}'
  where business_id = barb;

  insert into public.professionals (business_id, name) values (e, 'Ana') returning id into pa;
  insert into public.professionals (business_id, name) values (e, 'Beto') returning id into pb;
  insert into public.professionals (business_id, name) values (e, 'Caro') returning id into pc;
  insert into public.professionals (business_id, name, active) values (e, 'Hugo', false) returning id into ph;
  insert into public.professionals (business_id, name) values (barb, 'Barbero') returning id into barb_pro;
  insert into public.professionals (business_id, name) values (basica, 'Básico') returning id into bas_pro;
  insert into public.professionals (business_id, name) values (lim, 'Lima') returning id into lp1;
  insert into public.professionals (business_id, name) values (lim, 'Limón') returning id into lp2;

  insert into public.services (business_id, title, price, duration_minutes, capacity) values (e, 'Yoga', 100, 60, 2) returning id into yoga;
  insert into public.services (business_id, title, price, duration_minutes, capacity, professional_id) values (e, 'Pilates', 100, 60, 5, pa) returning id into pilates;
  insert into public.services (business_id, title, price, duration_minutes, whatsapp, professional_id) values (e, 'Masaje', 300, 60, '5215555555555', pa) returning id into libre;
  insert into public.services (business_id, title, price, duration_minutes) values (e, 'Sin lugares', 100, 60) returning id into sinlug;
  insert into public.services (business_id, title, price, duration_minutes, capacity) values (e, 'Corto', 10, 1, 3) returning id into corto;
  insert into public.services (business_id, title, price, duration_minutes, capacity) values (e, 'Spinning', 120, 45, 2) returning id into spin;
  insert into public.services (business_id, title, price, duration_minutes, capacity) values (e, 'Temporal', 100, 60, 2) returning id into temporal;
  insert into public.services (business_id, title, price, duration_minutes, capacity) values (barb, 'Corte', 150, 30, 3) returning id into barb_svc;
  insert into public.services (business_id, title, price, duration_minutes, capacity) values (basica, 'Clase', 100, 60, 3) returning id into bas_svc;
  insert into public.services (business_id, title, price, duration_minutes, capacity) values (lim, 'Minuto', 10, 1, 3) returning id into lcorto;

  insert into public.admins (business_id, email, role) values (e, m_dueno, 'owner');
  insert into public.admins (business_id, email, role) values (e, m_recep, 'reception');
  insert into public.admins (business_id, email, role, professional_id) values (e, m_ana, 'teacher', pa);
  insert into public.admins (business_id, email, role, professional_id) values (e, m_beto, 'teacher', pb);
  insert into public.admins (business_id, email, role) values (basica, m_otro, 'owner');

  -- Un chat de todo el negocio y uno del maestro Beto (ids de prueba: nunca se mandan, todo se revierte)
  insert into public.notify_chats (business_id, chat_id, label) values (e, -2200000001, 'prueba 22');
  insert into public.notify_chats (business_id, chat_id, label, professional_id) values (e, -2200000002, 'prueba 22 Beto', pb);

  -- ===================================================================================
  -- 1) Capturar clases fijas: R1.2 a R1.8, R3.2, R3.3, R6.4, R6.5, R6.7, R6.9
  perform pg_temp.c('R1.2 Recepción crea Yoga los lunes 7:00 con Ana', 'ok',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 1, %L)', e, yoga, pa, '07:00'), m_recep);
  select id into ct_mon from public.class_times where service_id = yoga and weekday = 1 and time_slot = '07:00';
  perform pg_temp.c('R1.2 clase sin lugares', 'class_needs_capacity',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 1, %L)', e, sinlug, pb, '10:00'), m_dueno);
  perform pg_temp.c('R1.2 vaciar los lugares de una clase con clases fijas', 'class_keeps_capacity',
    format('update public.services set capacity = null where id = %L', yoga));
  perform pg_temp.c('R1.2 vaciar los lugares de una clase sin clases fijas', 'ok',
    format('update public.services set capacity = null where id = %L', temporal));
  update public.services set capacity = 2 where id = temporal;
  perform pg_temp.c('R1.5 mismo servicio, día y hora', 'class_duplicate',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 1, %L)', e, yoga, pb, '07:00'), m_dueno);
  perform pg_temp.c('R1.8 cambiar maestro y hora a la vez', 'one_change_at_a_time',
    format('update public.class_times set professional_id = %L, time_slot = %L where id = %L', pb, '08:00', ct_mon), m_dueno);
  perform pg_temp.c('R1.6 cruce a las 7:00 a.m.', 'class_overlap: Ana ya tiene Yoga a las 7:00 a.m. ese día.',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 1, %L)', e, pilates, pa, '07:30'), m_dueno);
  perform pg_temp.c('R1.1 Yoga los miércoles 1:00 p.m. con Ana', 'ok',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 3, %L)', e, yoga, pa, '13:00'), m_dueno);
  select id into ct_wed from public.class_times where service_id = yoga and weekday = 3 and time_slot = '13:00';
  perform pg_temp.c('R1.6 cruce a la 1:00 p.m.', 'class_overlap: Ana ya tiene Yoga a la 1:00 p.m. ese día.',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 3, %L)', e, pilates, pa, '13:30'), m_dueno);
  perform pg_temp.c('R1.7 termina después de la medianoche', 'class_after_midnight',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 2, %L)', e, yoga, pb, '23:30'), m_dueno);
  perform pg_temp.c('R1.3 maestro oculto', 'teacher_not_available',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 4, %L)', e, yoga, ph, '07:00'), m_dueno);
  perform pg_temp.c('R6.5 hora con mal formato', '23514',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 4, %L)', e, yoga, pa, '7:00'), m_dueno);
  perform pg_temp.c('R6.5 día 7', '23514',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 7, %L)', e, yoga, pa, '07:00'), m_dueno);
  perform pg_temp.c('Solo estudio: clase fija en un negocio barbería', 'invalid_class',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 1, %L)', barb, barb_svc, barb_pro, '10:00'));
  perform pg_temp.c('Solo plan Completa: clase fija en plan Básica', 'invalid_class',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 1, %L)', basica, bas_svc, bas_pro, '10:00'));
  perform pg_temp.c('R6.5 servicio de otro negocio', 'invalid_class',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 1, %L)', e, barb_svc, pa, '10:00'));
  perform pg_temp.c('R6.5 cambiar la clase de una clase fija', 'invalid_class',
    format('update public.class_times set service_id = %L where id = %L', pilates, ct_mon));
  perform pg_temp.c('R6.4 dueño de otro negocio no crea clases aquí', 'rls',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 5, %L)', e, yoga, pb, '10:00'), m_otro);
  perform pg_temp.c('R6.4 sin sesión no se crean clases', 'rls',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 5, %L)', e, yoga, pb, '10:00'), 'anon');
  perform pg_temp.c('R3.2 el Maestro no crea en una clase que no es suya', 'rls',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 5, %L)', e, yoga, pa, '07:00'), m_ana);
  perform pg_temp.c('R3.2 el Maestro crea en su clase con su nombre', 'ok',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 5, %L)', e, pilates, pa, '07:00'), m_ana);
  perform pg_temp.c('R3.2 el Maestro no pone a otro maestro en su clase', 'rls',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 5, %L)', e, pilates, pb, '09:00'), m_ana);
  perform pg_temp.c('R3.3 el Maestro no cambia una clase fija ajena', 'filas:0',
    format('with u as (update public.class_times set time_slot = %L where id = %L returning 1) select count(*) from u', '07:15', ct_mon), m_ana);
  perform pg_temp.c('R3.3 el Maestro no quita una clase fija ajena', 'filas:0',
    format('with u as (delete from public.class_times where id = %L returning 1) select count(*) from u', ct_mon), m_ana);
  perform pg_temp.c('R3.3 el Maestro no se pasa una clase fija ajena', 'filas:0',
    format('with u as (update public.class_times set professional_id = %L where id = %L returning 1) select count(*) from u', pb, ct_mon), m_beto);
  -- R3.4: la clase fija tiene el nombre de Ana pero Yoga no: tampoco reactiva una fecha cancelada
  alter table public.class_cancellations disable trigger class_cancellations_guard;
  insert into public.class_cancellations (business_id, class_time_id, class_date) values (e, ct_mon, v_lun + 21);
  alter table public.class_cancellations enable trigger class_cancellations_guard;
  perform pg_temp.c('R3.4 el Maestro no reactiva una fecha de una clase sin su nombre', 'filas:0',
    format('with u as (delete from public.class_cancellations where class_time_id = %L and class_date = %L returning 1) select count(*) from u',
      ct_mon, v_lun + 21), m_ana);
  alter table public.class_cancellations disable trigger class_cancellations_before_delete;
  delete from public.class_cancellations where class_time_id = ct_mon and class_date = v_lun + 21;
  alter table public.class_cancellations enable trigger class_cancellations_before_delete;
  perform pg_temp.c('R6.4 cualquiera ve las clases fijas', 'filas:1',
    format('select count(*) from public.class_times where id = %L', ct_mon), 'anon');
  -- Varios días en una sola petición: si uno falla, no se guarda ninguno
  perform pg_temp.c('R1.1 Yoga sábado 7:00 con Beto', 'ok',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 6, %L)', e, yoga, pb, '07:00'), m_dueno);
  perform pg_temp.c('R1.1 varios días con uno repetido se rechazan completos', 'class_duplicate',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%1$L, %2$L, %3$L, 4, %4$L), (%1$L, %2$L, %3$L, 5, %4$L), (%1$L, %2$L, %3$L, 6, %4$L)', e, yoga, pb, '07:00'), m_dueno);
  perform pg_temp.v('R1.1 … y no se guardó el jueves', not exists (select 1 from public.class_times where service_id = yoga and weekday = 4 and time_slot = '07:00'));
  perform pg_temp.c('R1.1 varios días en una sola petición', 'filas:2',
    format('with i as (insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%1$L, %2$L, %3$L, 4, %4$L), (%1$L, %2$L, %3$L, 5, %4$L) returning 1) select count(*) from i', e, yoga, pb, '18:00'), m_dueno);
  perform pg_temp.c('R6.9 no se borra una ficha con clases fijas', '23503',
    format('delete from public.professionals where id = %L', pa));
  perform pg_temp.v('R6.6 las tablas nuevas no tienen datos de clientes', not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name in ('class_times', 'class_cancellations', 'class_notices')
      and (column_name like '%phone%' or column_name like '%customer%' or column_name like '%name%')));

  -- Sucursal efectiva (R1.3, R1.4)
  insert into public.locations (business_id, name) values (suc, 'Centro') returning id into l1;
  insert into public.professionals (business_id, name) values (suc, 'Sara') returning id into ps;
  insert into public.professionals (business_id, name, location_id) values (suc, 'Lola', l1) returning id into pl1;
  insert into public.services (business_id, title, price, duration_minutes, capacity) values (suc, 'Barre', 100, 60, 4) returning id into barre;
  insert into public.services (business_id, title, price, duration_minutes, capacity, location_id) values (suc, 'Aéreo', 100, 60, 4, l1) returning id into aereo;
  perform pg_temp.c('R1.4 una sucursal, clase sin sucursal, maestro sin sucursal', 'ok',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 1, %L)', suc, barre, ps, '07:00'));
  perform pg_temp.c('R1.4 una sucursal, clase sin sucursal, maestro de esa sucursal', 'ok',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 2, %L)', suc, barre, pl1, '07:00'));
  perform pg_temp.c('R1.4 clase de la sucursal con su maestro', 'ok',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 3, %L)', suc, aereo, pl1, '07:00'));
  perform pg_temp.c('R1.4 con una sucursal, la clase sin sucursal se aparta', 'ok',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L)', suc, 'Prueba 22', '5522000001', barre, v_lun, '07:00'));
  insert into public.locations (business_id, name) values (suc, 'Norte') returning id into l2;
  perform pg_temp.c('R1.4 con dos sucursales, la clase sin sucursal no se aparta en la primera', 'not_a_class_time',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L, %L)', suc, 'Prueba 22', '5522000002', barre, v_lun, '07:00', l1));
  perform pg_temp.c('R1.4 … ni en la segunda', 'not_a_class_time',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L, %L)', suc, 'Prueba 22', '5522000003', barre, v_lun, '07:00', l2));
  perform pg_temp.c('R1.4 clase de la sucursal Centro pedida en Norte', 'not_a_class_time',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L, %L)', suc, 'Prueba 22', '5522000004', aereo, v_mie, '07:00', l2));
  perform pg_temp.c('R1.4 clase de la sucursal Centro pedida en Centro', 'ok',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L, %L)', suc, 'Prueba 22', '5522000005', aereo, v_mie, '07:00', l1));
  perform pg_temp.c('R1.4 con dos sucursales, clase nueva sin sucursal', 'class_needs_location',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 4, %L)', suc, barre, pl1, '07:00'));

  -- ===================================================================================
  -- 2) Cambio de maestro y de día, cancelaciones y avisos: R2.1, R2.5, R2.8, R4.1 a R4.8, R6.10
  delete from public.class_notices where business_id = e;
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, yoga, pa, v_dow, '00:00') returning id into ct_t;
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, yoga, pa, v_dow, '02:00') returning id into ct_t2;
  b_pasada := pg_temp.cita(e, array[yoga], v_hoy, '00:00', pa, '5522100001');
  b1 := pg_temp.cita(e, array[yoga], v_hoy + 7, '00:00', pa, '5522100002');
  b2 := pg_temp.cita(e, array[yoga], v_hoy + 14, '00:00', pa, '5522100003');
  b3 := pg_temp.cita(e, array[yoga, libre], v_hoy + 7, '00:00', pa, '5522100004');
  b4 := pg_temp.cita(e, array[yoga], v_hoy + 7, '02:00', pa, '5522100005');
  v_q := coalesce((select max(id) from net.http_request_queue), 0);
  perform pg_temp.c('R2.1 cambiar el maestro', 'ok', format('update public.class_times set professional_id = %L where id = %L', pb, ct_t), m_recep);
  perform pg_temp.v('R2.1 pasan las citas próximas de esa clase fija (también la que junta otro servicio)',
    (select count(*) from public.bookings where id in (b1, b2, b3) and professional_id = pb) = 3);
  perform pg_temp.v('R2.1 no pasan la de hoy que ya pasó ni la de otra clase fija del mismo servicio',
    (select count(*) from public.bookings where id in (b_pasada, b4) and professional_id = pa) = 2);
  perform pg_temp.v('R2.1 un solo aviso, al chat del maestro nuevo, con el número de clases',
    (select count(*) from net.http_request_queue where id > v_q) = 1
    and pg_temp.avisos('Ahora das Yoga ' || public.es_weekday_plural(v_dow) || ' a las 12:00 a.m.: te pasaron 3 clases.', v_q) = 1
    and pg_temp.avisos('-2200000002', v_q) >= 1,
    (select string_agg(convert_from(body, 'UTF8'), ' / ') from net.http_request_queue q where q.id > v_q));

  -- R2.5: al cambiar el día se quitan solo las fechas canceladas próximas
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, corto, pc, v_dow, '23:59') returning id into ct_k;
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, corto, pc, v_dow, '00:00') returning id into ct_k2;
  alter table public.class_cancellations disable trigger class_cancellations_guard;
  insert into public.class_cancellations (business_id, class_time_id, class_date) values
    (e, ct_k, v_hoy), (e, ct_k, v_hoy + 7), (e, ct_k, v_hoy - 7), (e, ct_k2, v_hoy), (e, ct_k2, v_hoy + 7);
  alter table public.class_cancellations enable trigger class_cancellations_guard;
  v_q := coalesce((select max(id) from net.http_request_queue), 0);
  perform pg_temp.c('R2.5 cambiar el día (hora 11:59 p.m.)', 'ok', format('update public.class_times set weekday = %s where id = %L', (v_dow + 1) % 7, ct_k));
  perform pg_temp.c('R2.5 cambiar el día (hora 12:00 a.m.)', 'ok', format('update public.class_times set weekday = %s where id = %L', (v_dow + 1) % 7, ct_k2));
  perform pg_temp.v('R2.5 se quitan la de hoy que no llega y las futuras; se queda la de hace una semana',
    (select array_agg(class_date order by class_date) from public.class_cancellations where class_time_id = ct_k) = array[v_hoy - 7]);
  perform pg_temp.v('R2.5 se queda la de hoy cuya hora ya llegó',
    (select array_agg(class_date order by class_date) from public.class_cancellations where class_time_id = ct_k2) = array[v_hoy]);
  perform pg_temp.v('R2.5 y R4.5 cambiar el día no manda avisos', not exists (select 1 from net.http_request_queue where id > v_q));

  -- R2.8: al cambiar solo la hora, las fechas canceladas siguen
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, yoga, pa, 4, '07:00') returning id into ct_q;
  insert into public.class_cancellations (business_id, class_time_id, class_date) values (e, ct_q, v_jue);
  v_q := coalesce((select max(id) from net.http_request_queue), 0);
  perform pg_temp.c('R2.8 cambiar solo la hora', 'ok', format('update public.class_times set time_slot = %L where id = %L', '07:15', ct_q), m_dueno);
  perform pg_temp.v('R2.8 la fecha cancelada sigue, sin aviso',
    (select count(*) from public.class_cancellations where class_time_id = ct_q and class_date = v_jue) = 1
    and not exists (select 1 from net.http_request_queue where id > v_q));

  -- Cancelar una fecha: R4.1, R4.2, R4.3, R4.7
  delete from public.class_notices where business_id = e;
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, corto, pc, v_dow, '23:59') returning id into ct_kc1;
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, corto, pc, v_dow, '00:00') returning id into ct_kc2;
  v_q := coalesce((select max(id) from net.http_request_queue), 0);
  perform pg_temp.c('R4.1 Recepción cancela hoy antes de la hora', 'ok',
    format('insert into public.class_cancellations (business_id, class_time_id, class_date) values (%L, %L, %L)', e, ct_kc1, v_hoy), m_recep);
  perform pg_temp.v('R4.3 aviso de la cancelación sin nadie apartado, a todo el negocio',
    pg_temp.avisos('📅 Se canceló Corto del ' || public.es_date(v_hoy) || ' a las 11:59 p.m. No hay nadie apartado.', v_q) = 1
    and (select count(*) from net.http_request_queue where id > v_q) = 1,
    (select string_agg(convert_from(body, 'UTF8'), ' / ') from net.http_request_queue q where q.id > v_q));
  v_n := (select count(*) from public.class_notices where business_id = e);
  v_q := coalesce((select max(id) from net.http_request_queue), 0);
  perform pg_temp.c('R4.7 cancelar otra vez la misma fecha', 'class_already_cancelled',
    format('insert into public.class_cancellations (business_id, class_time_id, class_date) values (%L, %L, %L)', e, ct_kc1, v_hoy), m_recep);
  perform pg_temp.v('R4.7 … sin aviso y sin gastar el tope',
    (select count(*) from public.class_notices where business_id = e) = v_n and not exists (select 1 from net.http_request_queue where id > v_q));
  perform pg_temp.c('R4.5 reactivar una fecha próxima', 'ok',
    format('delete from public.class_cancellations where class_time_id = %L and class_date = %L', ct_kc1, v_hoy), m_recep);
  perform pg_temp.v('R4.5 aviso de "Siempre sí hay clase"',
    pg_temp.avisos('✅ Siempre sí hay Corto el ' || public.es_date(v_hoy) || ' a las 11:59 p.m.', v_q) = 1
    and (select count(*) from net.http_request_queue where id > v_q) = 1);
  perform pg_temp.c('R4.2 hoy después de la hora', 'invalid_cancel_date',
    format('insert into public.class_cancellations (business_id, class_time_id, class_date) values (%L, %L, %L)', e, ct_kc2, v_hoy), m_recep);
  perform pg_temp.c('R4.2 la semana pasada', 'invalid_cancel_date',
    format('insert into public.class_cancellations (business_id, class_time_id, class_date) values (%L, %L, %L)', e, ct_kc1, v_hoy - 7), m_recep);
  perform pg_temp.c('R4.2 otro día de la semana', 'invalid_cancel_date',
    format('insert into public.class_cancellations (business_id, class_time_id, class_date) values (%L, %L, %L)', e, ct_kc1, v_hoy + 1), m_recep);
  perform pg_temp.c('R6.5 cancelación con otro negocio', 'invalid_class',
    format('insert into public.class_cancellations (business_id, class_time_id, class_date) values (%L, %L, %L)', basica, ct_kc1, v_hoy + 7));
  perform pg_temp.c('R6.4 dueño de otro negocio no cancela aquí', 'rls',
    format('insert into public.class_cancellations (business_id, class_time_id, class_date) values (%L, %L, %L)', e, ct_kc1, v_hoy + 7), m_otro);
  perform pg_temp.c('R3.2 el Maestro no cancela una clase fija ajena', 'rls',
    format('insert into public.class_cancellations (business_id, class_time_id, class_date) values (%L, %L, %L)', e, ct_mon, v_lun), m_ana);
  -- R4.8: no se reactiva una fecha que ya pasó
  alter table public.class_cancellations disable trigger class_cancellations_guard;
  insert into public.class_cancellations (business_id, class_time_id, class_date) values (e, ct_kc1, v_hoy - 7), (e, ct_kc2, v_hoy);
  alter table public.class_cancellations enable trigger class_cancellations_guard;
  v_n := (select count(*) from public.class_notices where business_id = e);
  v_q := coalesce((select max(id) from net.http_request_queue), 0);
  perform pg_temp.c('R4.8 reactivar la semana pasada', 'invalid_restore_date',
    format('delete from public.class_cancellations where class_time_id = %L and class_date = %L', ct_kc1, v_hoy - 7), m_recep);
  perform pg_temp.c('R4.8 reactivar hoy cuando ya pasó la hora', 'invalid_restore_date',
    format('delete from public.class_cancellations where class_time_id = %L and class_date = %L', ct_kc2, v_hoy), m_recep);
  perform pg_temp.v('R4.8 … no se borran, sin aviso y sin gastar el tope',
    (select count(*) from public.class_cancellations where class_time_id in (ct_kc1, ct_kc2)) = 2
    and (select count(*) from public.class_notices where business_id = e) = v_n
    and not exists (select 1 from net.http_request_queue where id > v_q));
  -- (se quitan esas dos sin pasar por la regla, para seguir con las pruebas de apartar)
  alter table public.class_cancellations disable trigger class_cancellations_before_delete;
  delete from public.class_cancellations where class_time_id in (ct_kc1, ct_kc2);
  alter table public.class_cancellations enable trigger class_cancellations_before_delete;
  -- R4.5: quitar la clase fija o borrar el servicio no manda "Siempre sí"
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, yoga, pc, 2, '10:00') returning id into ct_rx;
  insert into public.class_cancellations (business_id, class_time_id, class_date) values (e, ct_rx, v_mar);
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, temporal, pc, 2, '12:00') returning id into ct_tmp;
  insert into public.class_cancellations (business_id, class_time_id, class_date) values (e, ct_tmp, v_mar);
  v_q := coalesce((select max(id) from net.http_request_queue), 0);
  perform pg_temp.c('R4.5 quitar una clase fija con una fecha cancelada', 'ok', format('delete from public.class_times where id = %L', ct_rx), m_dueno);
  perform pg_temp.c('R4.5 borrar una clase con una fecha cancelada', 'ok', format('delete from public.services where id = %L', temporal));
  perform pg_temp.v('R4.5 … sin avisos', not exists (select 1 from net.http_request_queue where id > v_q));

  -- Textos (R2.1, R4.3, R4.5, R6.6): iguales a esTime, esAt, esWeekdayPlural y esDate de services/classes.ts
  perform pg_temp.v('texto es_time 7:00', public.es_time('07:00') = '7:00 a.m.', public.es_time('07:00'));
  perform pg_temp.v('texto es_time 12:00', public.es_time('12:00') = '12:00 p.m.', public.es_time('12:00'));
  perform pg_temp.v('texto es_time 0:30', public.es_time('00:30') = '12:30 a.m.', public.es_time('00:30'));
  perform pg_temp.v('texto es_time 19:30', public.es_time('19:30') = '7:30 p.m.', public.es_time('19:30'));
  perform pg_temp.v('texto es_at a la 1', public.es_at('13:00') = 'a la 1:00 p.m.', public.es_at('13:00'));
  perform pg_temp.v('texto es_at a las 7', public.es_at('07:00') = 'a las 7:00 a.m.', public.es_at('07:00'));
  perform pg_temp.v('texto es_weekday_plural sábado y domingo',
    public.es_weekday_plural(6) = 'los sábados' and public.es_weekday_plural(0) = 'los domingos' and public.es_weekday_plural(1) = 'los lunes');
  perform pg_temp.v('texto es_date lunes, sábado y domingo',
    public.es_date('2026-12-21') = 'lunes 21 de diciembre' and public.es_date('2026-12-26') = 'sábado 26 de diciembre'
    and public.es_date('2027-01-03') = 'domingo 3 de enero', public.es_date('2026-12-21'));
  perform pg_temp.v('R2.1 texto con 0, 1 y 3',
    public.class_teacher_change_notice('Yoga', 1, '07:00', 3) = 'Ahora das Yoga los lunes a las 7:00 a.m.: te pasaron 3 clases.'
    and public.class_teacher_change_notice('Yoga', 6, '13:00', 1) = 'Ahora das Yoga los sábados a la 1:00 p.m.: te pasaron 1 clase.'
    and public.class_teacher_change_notice('Yoga', 0, '07:00', 0) = 'Ahora das Yoga los domingos a las 7:00 a.m.: no tenía citas apartadas.');
  perform pg_temp.v('R4.3 texto con 0, 1 y 3',
    public.class_cancel_notice('Yoga', '2026-12-21', '07:00', 3) = '📅 Se canceló Yoga del lunes 21 de diciembre a las 7:00 a.m. Hay 3 personas apartadas: entra al panel para decidir qué hacer con sus clases.'
    and public.class_cancel_notice('Yoga', '2026-12-26', '13:00', 1) = '📅 Se canceló Yoga del sábado 26 de diciembre a la 1:00 p.m. Hay 1 persona apartada: entra al panel para decidir qué hacer con su clase.'
    and public.class_cancel_notice('Yoga', '2026-12-27', '07:00', 0) = '📅 Se canceló Yoga del domingo 27 de diciembre a las 7:00 a.m. No hay nadie apartado.');
  perform pg_temp.v('R4.5 texto',
    public.class_restore_notice('Yoga', '2026-12-21', '13:30') = '✅ Siempre sí hay Yoga el lunes 21 de diciembre a la 1:30 p.m.');

  -- R6.10: tope de 30 avisos cada 10 minutos por negocio (en el negocio de límites, sin chats)
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (lim, lcorto, lp1, 1, '23:00') returning id into ct_lim;
  delete from public.class_notices where business_id = lim;
  for v_n in 1..30 loop
    insert into public.class_cancellations (business_id, class_time_id, class_date) values (lim, ct_lim, v_lun + 7 * v_n);
  end loop;
  perform pg_temp.v('R6.10 30 avisos se aceptan', (select count(*) from public.class_cancellations where class_time_id = ct_lim) = 30);
  perform pg_temp.c('R6.10 el aviso 31 se rechaza', 'class_changes_limit',
    format('insert into public.class_cancellations (business_id, class_time_id, class_date) values (%L, %L, %L)', lim, ct_lim, v_lun + 7 * 31));
  perform pg_temp.c('R6.10 reactivar con el tope lleno', 'class_changes_limit',
    format('delete from public.class_cancellations where class_time_id = %L and class_date = %L', ct_lim, v_lun + 7));
  delete from public.class_notices where business_id = lim;
  insert into public.class_cancellations (business_id, class_time_id, class_date) values (lim, ct_lim, v_lun + 7 * 31);
  delete from public.class_notices where business_id = lim;
  perform pg_temp.c('R6.10 borrar 31 fechas en una petición', 'class_changes_limit',
    format('delete from public.class_cancellations where class_time_id = %L', ct_lim));
  perform pg_temp.v('R6.10 … no se borró ninguna', (select count(*) from public.class_cancellations where class_time_id = ct_lim) = 31);
  perform pg_temp.c('R6.10 cancelar 31 fechas en una petición', 'class_changes_limit',
    format('insert into public.class_cancellations (business_id, class_time_id, class_date) select %L, %L, %L::date + 7 * g from generate_series(40, 70) g', lim, ct_lim, v_lun));
  perform pg_temp.v('R6.10 … no se guardó ninguna', (select count(*) from public.class_cancellations where class_time_id = ct_lim) = 31);
  -- 31 clases fijas de un maestro: cambiar el maestro de todas en una petición
  for v_n in 0..30 loop
    insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot)
    values (lim, lcorto, lp1, 2, '00:' || lpad(v_n::text, 2, '0'));
  end loop;
  delete from public.class_notices where business_id = lim;
  perform pg_temp.c('R6.10 cambiar el maestro de 31 clases fijas en una petición', 'class_changes_limit',
    format('update public.class_times set professional_id = %L where business_id = %L and weekday = 2', lp2, lim));
  perform pg_temp.v('R6.10 … no cambió ninguna', not exists (select 1 from public.class_times where business_id = lim and professional_id = lp2));

  -- R6.7: 300 clases fijas por negocio y 500 fechas canceladas próximas
  for v_n in 0..267 loop
    insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot)
    values (lim, lcorto, lp2, (v_n % 6) + 3 - case when (v_n % 6) + 3 > 6 then 7 else 0 end, '01:' || lpad((v_n / 6)::text, 2, '0'));
  end loop;
  perform pg_temp.v('R6.7 el negocio tiene 300 clases fijas', (select count(*) from public.class_times where business_id = lim) = 300,
    (select count(*) from public.class_times where business_id = lim)::text);
  perform pg_temp.c('R6.7 la clase fija 301', 'too_many_classes',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, 1, %L)', lim, lcorto, lp1, '22:00'));
  -- Una fecha pasada no cuenta en el límite de 500
  alter table public.class_cancellations disable trigger class_cancellations_guard;
  insert into public.class_cancellations (business_id, class_time_id, class_date) values (lim, ct_lim, v_lun - 7);
  alter table public.class_cancellations enable trigger class_cancellations_guard;
  v_n := 0;
  for v_ct in select id from public.class_times where business_id = lim and weekday = 2 order by time_slot loop
    for v_k in 1..16 loop
      exit when (select count(*) from public.class_cancellations x where x.business_id = lim and x.class_date >= v_hoy) >= 500;
      if v_n % 25 = 0 then
        delete from public.class_notices where business_id = lim;
      end if;
      insert into public.class_cancellations (business_id, class_time_id, class_date) values (lim, v_ct, v_mar + 7 * v_k);
      v_n := v_n + 1;
    end loop;
  end loop;
  delete from public.class_notices where business_id = lim;
  perform pg_temp.v('R6.7 hay 500 fechas canceladas próximas',
    (select count(*) from public.class_cancellations x where x.business_id = lim and x.class_date >= v_hoy) = 500);
  perform pg_temp.c('R6.7 la fecha cancelada próxima 501', 'too_many_cancellations',
    format('insert into public.class_cancellations (business_id, class_time_id, class_date) values (%L, %L, %L)', lim, ct_lim, v_lun + 7 * 60));
  perform pg_temp.c('R6.9 borrar un negocio de prueba con clases fijas', 'ok', format('delete from public.businesses where id = %L', lim));
  perform pg_temp.v('R6.9 … y se van sus clases fijas', not exists (select 1 from public.class_times where business_id = lim));

  -- ===================================================================================
  -- 3) Apartar y reagendar: R5.2, R5.6, R5.7, R5.8, R5.9, R5.12, R6.1 a R6.3, R6.8, R6.9
  delete from public.class_notices where business_id = e;
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, spin, pa, 2, '07:00') returning id into ct_spin;
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, spin, pb, 5, '08:00') returning id into ct_spin_vie;
  perform pg_temp.c('R6.1 hora que no es clase fija', 'not_a_class_time',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L)', e, 'Prueba 22', '5522200001', spin, v_mar, '09:00'));
  perform pg_temp.c('R6.2 la clase fija junto con otro servicio', 'class_alone',
    format('select public.create_booking(%L, %L, %L, array[%L, %L]::uuid[], %L::date, %L)', e, 'Prueba 22', '5522200002', spin, libre, v_mar, '07:00'));
  s1 := public.create_booking(e, 'Prueba 22', '5522200003', array[spin], v_mar, '07:00');
  perform pg_temp.v('R5.6 la clase fija de las 7:00 se aparta aunque el negocio abre a las 9:00, con su maestro',
    (select professional_id from public.bookings where id = s1) = pa);
  perform pg_temp.cita(e, array[spin], v_mar, '07:00', pb, '5522200004');
  perform pg_temp.c('R5.2 cupo con dos maestros: la tercera no entra', 'slot_taken',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L)', e, 'Prueba 22', '5522200005', spin, v_mar, '07:00'));
  perform pg_temp.cita(e, array[spin, libre], v_vie, '08:00', pb, '5522200006');
  perform pg_temp.c('R5.2 una cita vieja que junta la clase con otro servicio cuenta: entra una', 'ok',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L)', e, 'Prueba 22', '5522200007', spin, v_vie, '08:00'));
  perform pg_temp.c('R5.2 … y la siguiente ya no', 'slot_taken',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L)', e, 'Prueba 22', '5522200008', spin, v_vie, '08:00'));
  -- R6.8: el límite por celular sigue
  perform pg_temp.cita(e, array[libre], v_hoy + 30, '10:00', pa, '5522200009');
  perform pg_temp.cita(e, array[libre], v_hoy + 31, '10:00', pa, '5522200009');
  perform pg_temp.cita(e, array[libre], v_hoy + 32, '10:00', pa, '5522200009');
  perform pg_temp.c('R6.8 un celular con 3 citas próximas no aparta una clase fija', 'too_many_bookings',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L)', e, 'Prueba 22', '5522200009', yoga, v_lun, '07:00'));
  -- R6.3: el maestro sale de la clase fija
  s2 := public.create_booking(e, 'Prueba 22', '5522200010', array[pilates], v_vie, '07:00', null, false, pb);
  perform pg_temp.v('R6.3 se pide con Beto y queda con Ana, la de la clase fija', (select professional_id from public.bookings where id = s2) = pa);
  s2 := public.create_booking(e, 'Prueba 22', '5522200011', array[yoga], v_sab, '07:00');
  perform pg_temp.v('R6.3 sin maestro, queda con el de la clase fija', (select professional_id from public.bookings where id = s2) = pb);
  -- R5.6: también en un día de descanso del negocio (domingo)
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, yoga, pa, 0, '10:00');
  perform pg_temp.c('R5.6 clase fija en domingo, día de descanso del negocio', 'ok',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L)', e, 'Prueba 22', '5522200012', yoga, v_dom, '10:00'));
  -- R6.1: fecha cancelada
  insert into public.class_cancellations (business_id, class_time_id, class_date) values (e, ct_mon, v_lun + 7);
  perform pg_temp.c('R6.1 fecha cancelada', 'not_a_class_time',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L)', e, 'Prueba 22', '5522200013', yoga, v_lun + 7, '07:00'));
  -- R5.7: una cita libre no se cruza con la clase fija de su maestro
  perform pg_temp.c('R5.7 cita libre con Ana encima de su clase fija', 'slot_taken',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L, null, false, %L)', e, 'Prueba 22', '5522200014', libre, v_mie, '13:30', pa));
  insert into public.class_cancellations (business_id, class_time_id, class_date) values (e, ct_wed, v_mie);
  perform pg_temp.c('R5.7 … si esa fecha se canceló, sí entra', 'ok',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L, null, false, %L)', e, 'Prueba 22', '5522200015', libre, v_mie, '13:30', pa));
  -- R5.8 y R6.8: una cita normal sigue igual y guarda el WhatsApp y el maestro de cada servicio
  s2 := public.create_booking(e, 'Prueba 22', '5522200016', array[libre], v_vie, '10:00', null, false, pa);
  perform pg_temp.v('R5.8 y R6.8 cita normal con professionalId y whatsapp',
    (select services -> 0 ->> 'whatsapp' = '5215555555555' and services -> 0 ->> 'professionalId' = pa::text
     from public.bookings where id = s2));
  perform pg_temp.c('R5.8 un negocio sin clases fijas aparta igual que antes', 'ok',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L, null, false, %L)', barb, 'Prueba 22', '5522200017', barb_svc, v_vie, '10:00', barb_pro));
  -- R5.12: una clase fija de hoy que ya empezó no se aparta ni se reagenda
  perform pg_temp.c('R5.12 clase fija de hoy que todavía no llega', 'ok',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L)', e, 'Prueba 22', '5522200018', corto, v_hoy, '23:59'));
  select id into s_hoy from public.bookings where business_id = e and customer_phone = '5522200018';
  perform pg_temp.c('R5.12 clase fija de hoy que ya empezó', 'past_time',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L)', e, 'Prueba 22', '5522200019', corto, v_hoy, '00:00'));
  perform pg_temp.c('R5.12 reagendar (cliente) a una clase fija de hoy que ya empezó', 'past_time',
    format('select public.reschedule_my_booking(%L, %L, %L, %L::date, %L)', e, s_hoy, '5522200018', v_hoy, '00:00'));
  perform pg_temp.c('R5.12 reagendar (negocio) a una clase fija de hoy que ya empezó', 'past_time',
    format('select public.reschedule_booking_core(%L, %L, %L::date, %L)', e, s_hoy, v_hoy, '00:00'));
  -- R6.1: maestro oculto
  update public.professionals set active = false where id = pc;
  perform pg_temp.c('R6.1 clase fija con su maestro oculto', 'not_a_class_time',
    format('select public.create_booking(%L, %L, %L, array[%L]::uuid[], %L::date, %L)', e, 'Prueba 22', '5522200020', corto, v_hoy + 7, '23:59'));
  -- R5.9: reagendar solo a otra clase fija, con el maestro nuevo, también desde un maestro oculto
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (e, spin, pb, 4, '16:00');
  update public.professionals set active = false where id = pa;
  perform pg_temp.c('R5.9 reagendar (negocio) a una hora que no es clase fija', 'not_a_class_time',
    format('select public.reschedule_booking_core(%L, %L, %L::date, %L)', e, s1, v_jue, '17:00'));
  v_q := coalesce((select max(id) from net.http_request_queue), 0);
  s_nuevo := public.reschedule_booking_core(e, s1, v_jue, '16:00');
  perform pg_temp.v('R5.9 reagendar (negocio) desde un maestro oculto: queda con Beto, el de la clase fija',
    (select professional_id from public.bookings where id = s_nuevo) = pb);
  perform pg_temp.v('R5.9 … el aviso dice "Con Beto" y llega al chat de Beto',
    exists (select 1 from net.http_request_queue q where q.id > v_q
            and convert_from(q.body, 'UTF8') like '%Con Beto%' and convert_from(q.body, 'UTF8') like '%-2200000002%'),
    (select string_agg(convert_from(body, 'UTF8'), ' / ') from net.http_request_queue q where q.id > v_q));
  perform pg_temp.c('R5.9 reagendar (cliente) a una hora que no es clase fija', 'not_a_class_time',
    format('select public.reschedule_my_booking(%L, %L, %L, %L::date, %L)', e, s_nuevo, '5522200003', v_jue + 7, '17:00'));
  update public.bookings set professional_id = pa where id = s_nuevo;
  v_q := coalesce((select max(id) from net.http_request_queue), 0);
  s_nuevo := public.reschedule_my_booking(e, s_nuevo, '5522200003', v_jue + 7, '16:00');
  perform pg_temp.v('R5.9 reagendar (cliente) desde un maestro oculto: queda con Beto',
    (select professional_id from public.bookings where id = s_nuevo) = pb);
  perform pg_temp.v('R5.9 … el aviso dice "Con Beto" y llega al chat de Beto',
    exists (select 1 from net.http_request_queue q where q.id > v_q
            and convert_from(q.body, 'UTF8') like '%Con Beto%' and convert_from(q.body, 'UTF8') like '%-2200000002%'),
    (select string_agg(convert_from(body, 'UTF8'), ' / ') from net.http_request_queue q where q.id > v_q));
  update public.professionals set active = true where id in (pa, pc);
  -- R6.9: quitar el acceso de un Maestro con "borrar ficha": la ficha con clases fijas se queda
  perform pg_temp.c('R6.9 quitar el acceso de Beto y pedir borrar su ficha', 'ok',
    format('select public.remove_business_admin(%L, %L, true)', e, m_beto), m_dueno);
  perform pg_temp.v('R6.9 … se quitó el acceso y la ficha se quedó',
    not exists (select 1 from public.admins where business_id = e and email = m_beto)
    and exists (select 1 from public.professionals where id = pb));
  -- R6.8: create_booking sigue sin permiso directo (lo llama la función reservar, con la llave de servicio)
  perform pg_temp.v('R6.8 create_booking sin permiso para anon ni authenticated',
    not has_function_privilege('anon', 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)', 'execute'));

  -- ===================================================================================
  -- Error a propósito: revierte todo lo de arriba y muestra el resultado
  select count(*), count(*) filter (where fallo = ''), coalesce(string_agg(nombre || ': ' || fallo, ' | ' order by n) filter (where fallo <> ''), 'ninguno')
  into v_total, v_bien, v_fallos
  from pg_temp.res;
  raise exception 'RESULTADO: % casos bien de %. Fallos: %', v_bien, v_total, v_fallos;
end
$prueba$;
