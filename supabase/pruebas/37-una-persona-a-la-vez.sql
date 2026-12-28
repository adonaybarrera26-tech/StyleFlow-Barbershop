-- Comprobación de que una persona del equipo no tiene dos citas a la misma hora. Spec: .kiro/specs/37-una-persona-a-la-vez/
--
-- Se corre en Supabase (editor de SQL o conector) después de aplicar el bloque "37-una-persona-a-la-vez" de schema.sql.
-- Antes del parche debe reportar fallos (empezando por "2 R1.1"): así se ve que detecta el problema.
-- No deja nada guardado: todo va dentro de un bloque que al final lanza un error a propósito, y ese error revierte
-- todos los cambios. El resultado viene en el mensaje de ese error:
--   "RESULTADO: N casos bien de N. Fallos: ninguno"
-- No toca negocios de clientes ni los demo que ya existen: crea sus propios negocios de prueba (demo-prueba-37-*),
-- sin chats de Telegram, con su equipo y servicios, y todo se revierte al final.
--
-- Cada caso dice lo que se espera: 'ok' (se acepta) o el código del error ('slot_taken'). Los números son los de la
-- tabla de design.md. Las fechas salen de hoy en Ciudad de México (una semana después), así que se puede correr
-- cualquier día.

do $prueba$
declare
  v_dia date := (now() at time zone 'America/Mexico_City')::date + 7;
  -- negocios de prueba: con equipo y dos sucursales, y sin profesionales
  e uuid; sinpro uuid;
  l1 uuid; l2 uuid;
  ana uuid; beto uuid;
  sa uuid; sb uuid; sl uuid; sg uuid; sg2 uuid; ss uuid; sf uuid; na uuid; nb uuid;
  ct_f uuid;
  b_1230 uuid; b_1100 uuid; v_id uuid;
  v_q bigint;
  v_def text;
  v_n integer := 0;
  v_total integer;
  v_bien integer;
  v_fallos text;
begin
  -- Ayudantes de la prueba (temporales: se revierten con todo lo demás)
  execute $f$create temp table pg_temp.res (n serial, nombre text, fallo text)$f$;
  execute $f$
    create function pg_temp.caso(p_esperado text, p_sql text) returns text
    language plpgsql as $c$
    declare
      v_msg text;
      v_state text;
    begin
      begin
        execute p_sql;
        if p_esperado = 'ok' then return ''; end if;
        return 'se aceptó';
      exception when others then
        get stacked diagnostics v_msg = message_text, v_state = returned_sqlstate;
        if p_esperado = v_msg or p_esperado = v_state then
          return '';
        end if;
        return 'error ' || v_state || ': ' || v_msg;
      end;
    end
    $c$
  $f$;
  -- c(): corre un caso y anota el resultado
  execute $f$
    create function pg_temp.c(p_nombre text, p_esperado text, p_sql text) returns void
    language plpgsql as $c$
    begin
      insert into pg_temp.res (nombre, fallo) values (p_nombre, pg_temp.caso(p_esperado, p_sql));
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
  -- r(): llamada a create_booking con un celular distinto cada vez (hay máximo 3 citas por celular)
  execute $f$
    create function pg_temp.r(p_biz uuid, p_svcs uuid[], p_fecha date, p_hora text, p_loc uuid, p_pro uuid, p_tel text) returns text
    language sql as $c$
      select format('select public.create_booking(%L, %L, %L, %L::uuid[], %L::date, %L, %L::uuid, true, %L::uuid)',
                    p_biz, 'Prueba 37', p_tel, p_svcs, p_fecha, p_hora, p_loc, p_pro)
    $c$
  $f$;

  perform set_config('app.skip_notify', '1', true);
  v_q := coalesce((select max(id) from net.http_request_queue), 0);

  -- ===================================================================================
  -- Negocios, sucursales, equipo y servicios de prueba
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-37', 'Prueba 37', 'estudio', 'completa') returning id into e;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-37-sin-equipo', 'Prueba 37 sin equipo', 'estudio', 'completa') returning id into sinpro;
  update public.settings set work_start = '09:00', work_end = '20:00', break_start = null, break_end = null, off_days = '{}'
  where business_id in (e, sinpro);

  insert into public.locations (business_id, name) values (e, 'Sucursal 1') returning id into l1;
  insert into public.locations (business_id, name) values (e, 'Sucursal 2') returning id into l2;

  insert into public.professionals (business_id, name, location_id) values (e, 'Ana', null) returning id into ana;   -- todas las sucursales
  insert into public.professionals (business_id, name, location_id) values (e, 'Beto', l1) returning id into beto;  -- solo la 1

  insert into public.services (business_id, title, price, duration_minutes, capacity, sort_order) values (e, 'A', 100, 30, 1, 1) returning id into sa;
  insert into public.services (business_id, title, price, duration_minutes, capacity, sort_order) values (e, 'B', 100, 60, 1, 2) returning id into sb;
  insert into public.services (business_id, title, price, duration_minutes, capacity, sort_order) values (e, 'L', 100, 120, 1, 3) returning id into sl;
  insert into public.services (business_id, title, price, duration_minutes, capacity, sort_order) values (e, 'G', 100, 60, 4, 4) returning id into sg;
  insert into public.services (business_id, title, price, duration_minutes, capacity, sort_order) values (e, 'G2', 100, 60, 4, 5) returning id into sg2;
  insert into public.services (business_id, title, price, duration_minutes, sort_order) values (e, 'S', 100, 30, 6) returning id into ss;
  insert into public.services (business_id, title, price, duration_minutes, capacity, sort_order, location_id) values (e, 'F', 100, 60, 4, 7, l1) returning id into sf;  -- con sucursales, la clase fija va en una
  insert into public.services (business_id, title, price, duration_minutes, capacity) values (sinpro, 'A', 100, 30, 1) returning id into na;
  insert into public.services (business_id, title, price, duration_minutes, capacity) values (sinpro, 'B', 100, 60, 1) returning id into nb;

  -- Clase fija F con Ana a las 19:00 del día de la prueba
  insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot)
  values (e, sf, ana, extract(dow from v_dia)::integer, '19:00') returning id into ct_f;

  -- ===================================================================================
  -- 0) El parche está aplicado
  v_def := pg_get_functiondef('public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)'::regprocedure);
  perform pg_temp.v('0 R3.2 create_booking tiene la regla 37', position('-- 37: una persona del equipo' in v_def) > 0);
  perform pg_temp.v('0 R1.5 la regla 37 compara la sucursal', position('or b.location_id is distinct from v_location' in v_def) > 0);

  -- 1) a 8): una persona, servicios distintos con 1 lugar
  perform pg_temp.c('1 A a las 12:00 con Ana', 'ok', pg_temp.r(e, array[sa], v_dia, '12:00', l1, ana, '5537000001'));
  perform pg_temp.c('2 R1.1 B a las 12:00 con Ana (otro servicio, misma hora)', 'slot_taken', pg_temp.r(e, array[sb], v_dia, '12:00', l1, ana, '5537000002'));
  perform pg_temp.c('3 R1.1 L a las 10:30 con Ana (se cruza con A)', 'slot_taken', pg_temp.r(e, array[sl], v_dia, '10:30', l1, ana, '5537000003'));
  perform pg_temp.c('4 R1.1 L a las 12:15 con Ana (A empezó y sigue)', 'slot_taken', pg_temp.r(e, array[sl], v_dia, '12:15', l1, ana, '5537000004'));
  perform pg_temp.c('5 R1.4 B a las 12:30 con Ana (A termina a las 12:30)', 'ok', pg_temp.r(e, array[sb], v_dia, '12:30', l1, ana, '5537000005'));
  select id into b_1230 from public.bookings where business_id = e and customer_phone = '5537000005';
  perform pg_temp.c('6 R1.4 B a las 11:00 con Ana (termina cuando empieza A)', 'ok', pg_temp.r(e, array[sb], v_dia, '11:00', l1, ana, '5537000006'));
  select id into b_1100 from public.bookings where business_id = e and customer_phone = '5537000006';
  perform pg_temp.c('7 B a las 12:00 con Beto (otra persona)', 'ok', pg_temp.r(e, array[sb], v_dia, '12:00', l1, beto, '5537000007'));
  perform pg_temp.c('8 R1.3 A a las 12:00 con Ana otra vez (1 lugar)', 'slot_taken', pg_temp.r(e, array[sa], v_dia, '12:00', l1, ana, '5537000008'));

  -- 9) a 13): clase grupal G (4 lugares)
  perform pg_temp.c('9 R1.3 G a las 16:00 con Ana', 'ok', pg_temp.r(e, array[sg], v_dia, '16:00', l1, ana, '5537000009'));
  perform pg_temp.c('10 R1.1 G a las 16:30 con Ana (mismo servicio, otra hora)', 'slot_taken', pg_temp.r(e, array[sg], v_dia, '16:30', l1, ana, '5537000010'));
  perform pg_temp.c('11a R1.3 G a las 16:00 con Ana (2 de 4)', 'ok', pg_temp.r(e, array[sg], v_dia, '16:00', l1, ana, '5537000011'));
  perform pg_temp.c('11b R1.3 G a las 16:00 con Ana (3 de 4)', 'ok', pg_temp.r(e, array[sg], v_dia, '16:00', l1, ana, '5537000012'));
  perform pg_temp.c('11c R1.3 G a las 16:00 con Ana (4 de 4)', 'ok', pg_temp.r(e, array[sg], v_dia, '16:00', l1, ana, '5537000013'));
  perform pg_temp.c('12 R1.3 G a las 16:00 con Ana, quinta (cupo)', 'slot_taken', pg_temp.r(e, array[sg], v_dia, '16:00', l1, ana, '5537000014'));
  perform pg_temp.c('13 R1.1 A a las 16:00 con Ana (choca con la clase G)', 'slot_taken', pg_temp.r(e, array[sa], v_dia, '16:00', l1, ana, '5537000015'));

  -- 14) a 16): citas de varios servicios
  perform pg_temp.c('14 {G, G2} a las 14:00 con Ana', 'ok', pg_temp.r(e, array[sg, sg2], v_dia, '14:00', l1, ana, '5537000016'));
  update public.services set sort_order = 9 where id = sg;  -- ahora G2 va antes que G al guardar
  perform pg_temp.c('15 R1.3 {G2, G} a las 14:00 con Ana (mismos servicios, otro orden)', 'ok', pg_temp.r(e, array[sg2, sg], v_dia, '14:00', l1, ana, '5537000017'));
  perform pg_temp.v('15 … las dos citas guardaron sus servicios en distinto orden',
    (select count(distinct services::text) from public.bookings where business_id = e and time_slot = '14:00') = 2);
  perform pg_temp.c('16 R1.1 {G} a las 14:00 con Ana (existe {G, G2})', 'slot_taken', pg_temp.r(e, array[sg], v_dia, '14:00', l1, ana, '5537000018'));

  -- 17) el profesional en todas las sucursales
  perform pg_temp.c('17a S a las 18:00 con Ana en la sucursal 1', 'ok', pg_temp.r(e, array[ss], v_dia, '18:00', l1, ana, '5537000019'));
  perform pg_temp.c('17b R1.5 A a las 18:00 con Ana en la sucursal 2', 'slot_taken', pg_temp.r(e, array[sa], v_dia, '18:00', l2, ana, '5537000020'));
  -- 17c) la misma clase grupal a la misma hora, pero en otra sucursal: Ana no puede estar en las dos
  perform pg_temp.c('17c R1.5 G2 a las 10:00 con Ana en la sucursal 1', 'ok', pg_temp.r(e, array[sg2], v_dia, '10:00', l1, ana, '5537000025'));
  perform pg_temp.c('17c R1.5 G2 a las 10:00 con Ana en la sucursal 2 (misma clase, otra sucursal)', 'slot_taken', pg_temp.r(e, array[sg2], v_dia, '10:00', l2, ana, '5537000026'));
  perform pg_temp.c('17c R1.3 G2 a las 10:00 con Ana en la sucursal 1 otra vez (2 de 4)', 'ok', pg_temp.r(e, array[sg2], v_dia, '10:00', l1, ana, '5537000027'));

  -- 18) clase fija cancelada con una cita que sigue apartada
  perform pg_temp.c('18a cita en la clase fija F a las 19:00', 'ok', pg_temp.r(e, array[sf], v_dia, '19:00', l1, null, '5537000021'));
  insert into public.class_cancellations (business_id, class_time_id, class_date) values (e, ct_f, v_dia);
  perform pg_temp.c('18b R1.8 A a las 19:00 con Ana (la clase se canceló, pero su cita sigue)', 'slot_taken', pg_temp.r(e, array[sa], v_dia, '19:00', l1, ana, '5537000022'));

  -- 19) a 21): reagendar
  perform pg_temp.c('19 R1.2 reagendar desde el panel la B de las 12:30 a las 12:00', 'slot_taken',
    format('select public.reschedule_booking_core(%L, %L, %L::date, %L, null, %L)', e, b_1230, v_dia, '12:00', 'por la prueba'));
  perform pg_temp.v('19 … la cita sigue a las 12:30', exists (select 1 from public.bookings where id = b_1230 and time_slot = '12:30'));
  perform pg_temp.c('20 R1.2 reagendar desde Mis reservas la B de las 11:00 a las 11:30', 'slot_taken',
    format('select public.reschedule_my_booking(%L, %L, %L, %L::date, %L, true)', e, b_1100, '5537000006', v_dia, '11:30'));
  perform pg_temp.v('20 … la cita sigue a las 11:00', exists (select 1 from public.bookings where id = b_1100 and time_slot = '11:00'));
  perform pg_temp.c('21 R1.2 reagendar la B de las 12:30 a las 12:45 (se cruza con su horario viejo)', 'ok',
    format('select public.reschedule_booking_core(%L, %L, %L::date, %L, null, %L)', e, b_1230, v_dia, '12:45', 'por la prueba'));
  perform pg_temp.v('21 … quedó a las 12:45 con Ana',
    exists (select 1 from public.bookings where business_id = e and customer_phone = '5537000005' and time_slot = '12:45' and professional_id = ana));
  -- Reagendar deja app.skip_notify en '0': se vuelve a apagar para lo que sigue (R3.3)
  perform set_config('app.skip_notify', '1', true);

  -- 22) negocio sin profesionales
  perform pg_temp.c('22a R1.6 sin equipo: A a las 12:00', 'ok', pg_temp.r(sinpro, array[na], v_dia, '12:00', null, null, '5537000023'));
  perform pg_temp.c('22b R1.6 sin equipo: B a las 12:00', 'ok', pg_temp.r(sinpro, array[nb], v_dia, '12:00', null, null, '5537000024'));

  -- 23) seguridad: permisos, security definer y search_path
  perform pg_temp.v('23 R3.1, R3.2 create_booking sin permiso para anon ni authenticated',
    not has_function_privilege('anon', 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)', 'execute'));
  perform pg_temp.v('23 R3.2 create_booking sigue con security definer y search_path=public',
    (select p.prosecdef and p.proconfig = array['search_path=public']
     from pg_proc p where p.oid = 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)'::regprocedure));

  -- 24) ningún aviso en la fila de envío
  perform pg_temp.v('24 R3.3 ningún aviso encolado', (select count(*) from net.http_request_queue where id > v_q) = 0,
    (select count(*)::text from net.http_request_queue where id > v_q));

  -- ===================================================================================
  -- Error a propósito: revierte todo lo de arriba y muestra el resultado
  select count(*), count(*) filter (where fallo = ''), coalesce(string_agg(nombre || ': ' || fallo, ' | ' order by n) filter (where fallo <> ''), 'ninguno')
  into v_total, v_bien, v_fallos
  from pg_temp.res;
  raise exception 'RESULTADO: % casos bien de %. Fallos: %', v_bien, v_total, v_fallos;
end
$prueba$;
