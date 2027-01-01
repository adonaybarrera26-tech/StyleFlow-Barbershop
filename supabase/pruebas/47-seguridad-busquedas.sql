-- Comprobación de los límites de búsqueda. Spec: .kiro/specs/47-seguridad-busquedas/
-- Se corre en Supabase después del bloque "47-seguridad-busquedas" de schema.sql. No deja nada guardado: termina con un
-- error a propósito que revierte todo y trae el resultado: "RESULTADO: N casos bien de N. Fallos: ninguno".
-- Usa un negocio de prueba propio; no toca clientes ni demos.
do $prueba$
declare
  v_biz uuid; v_hoy date := (now() at time zone 'America/Mexico_City')::date; v_svc jsonb; v_n integer := 0; v_bien integer := 0; v_fallos text := '';
  v_c bigint; v_antes bigint; v_msg text; v_ok boolean; i integer; v_pro uuid;
begin
  perform set_config('app.skip_notify', '1', true);
  insert into public.businesses (slug, name, category, whatsapp_number, plan) values ('demo-prueba-47', 'Prueba', 'barberia', '', 'completa') returning id into v_biz;
  v_svc := '[{"id":"00000000-0000-4000-8000-000000000001","title":"Corte","price":1}]';
  insert into public.bookings (business_id, customer_name, customer_phone, services, total_price, total_duration, booking_date, time_slot)
  values (v_biz, 'Ana', '5547000001', v_svc, 1, 30, v_hoy + 1, '10:00'), (v_biz, 'Ana', '5547000001', v_svc, 1, 30, v_hoy - 5, '10:00');
  insert into public.professionals (business_id, name) values (v_biz, 'P') returning id into v_pro;
  delete from public.phone_lookup_misses where true;
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7"}', true);

  -- R1.2: encontrar citas no cuenta
  for i in 1..60 loop select count(*) into v_c from public.get_my_tickets(v_biz, '5547000001'); end loop;
  v_n := v_n + 1; if v_c = 1 and (select count(*) from public.phone_lookup_misses) = 0 then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R1.2'; end if;
  -- R1.1: 40 fallos pasan y el 41 no; tampoco una búsqueda con citas
  for i in 1..40 loop perform public.get_my_tickets(v_biz, (5547100000 + i)::text); end loop;
  v_ok := false; begin perform public.get_my_tickets(v_biz, '5547999999'); exception when others then v_ok := sqlerrm = 'rate_limited'; end;
  v_n := v_n + 1; if v_ok then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R1.1a'; end if;
  v_ok := false; begin perform public.get_my_tickets(v_biz, '5547000001'); exception when others then v_ok := sqlerrm = 'rate_limited'; end;
  v_n := v_n + 1; if v_ok then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R1.1b'; end if;
  -- otra conexión sigue libre; x-forwarded-for inventado no ayuda
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7","x-forwarded-for":"8.8.8.8"}', true);
  v_ok := false; begin perform public.get_my_tickets(v_biz, '5547000001'); exception when others then v_ok := sqlerrm = 'rate_limited'; end;
  v_n := v_n + 1; if v_ok then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R1.1c'; end if;
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.8"}', true);
  select count(*) into v_c from public.get_my_tickets(v_biz, '5547000001');
  v_n := v_n + 1; if v_c = 1 then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R1.1d'; end if;
  -- misma red IPv6 /64 cuenta junta
  delete from public.phone_lookup_misses where true;
  for i in 1..40 loop
    perform set_config('request.headers', json_build_object('cf-connecting-ip', '2001:db8:1:2::' || to_hex(i))::text, true);
    perform public.get_my_tickets(v_biz, '5547999999');
  end loop;
  v_ok := false; begin perform public.get_my_tickets(v_biz, '5547999999'); exception when others then v_ok := sqlerrm = 'rate_limited'; end;
  v_n := v_n + 1; if v_ok then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R1.1e'; end if;
  -- pasados 10 minutos vuelve a dejar
  update public.phone_lookup_misses set created_at = now() - interval '11 minutes' where true;
  v_ok := true; begin perform public.get_my_tickets(v_biz, '5547000001'); exception when others then v_ok := false; end;
  v_n := v_n + 1; if v_ok then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R1.1f'; end if;
  -- sin encabezados o con basura no se rompe ni se limita
  foreach v_msg in array array['', '{}', '{"cf-connecting-ip":"basura"}'] loop
    perform set_config('request.headers', v_msg, true);
    v_ok := true; begin perform public.get_my_tickets(v_biz, '5547999999'); exception when others then v_ok := false; end;
    v_n := v_n + 1; if v_ok then v_bien := v_bien + 1; else v_fallos := v_fallos || ' encabezado ' || v_msg; end if;
  end loop;
  -- R1.3: no guarda la IP ni el celular, y hay una tarea que borra
  delete from public.phone_lookup_misses where true;
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.9"}', true);
  perform public.get_my_tickets(v_biz, '5547999999');
  v_n := v_n + 1; if (select count(*) = 1 and bool_and(conexion ~ '^[0-9a-f]{64}$') from public.phone_lookup_misses)
    and exists (select 1 from cron.job where jobname = 'phone-lookup-misses-1-hora') then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R1.3'; end if;
  -- R1.2: cliente con cita y sin sellos no cuenta; la tarjeta lleva su propia cuenta
  insert into public.loyalty_programs (business_id, enabled, goal, reward) values (v_biz, true, 5, 'Un corte');
  delete from public.phone_lookup_misses where true;
  perform public.get_my_loyalty(v_biz, '5547000001');
  v_n := v_n + 1; if (select count(*) from public.phone_lookup_misses) = 0 then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R1.2b'; end if;
  for i in 1..40 loop perform public.get_my_loyalty(v_biz, (5547200000 + i)::text); end loop;
  v_ok := false; begin perform public.get_my_loyalty(v_biz, '5547999999'); exception when others then v_ok := sqlerrm = 'rate_limited'; end;
  v_n := v_n + 1; if v_ok and (select count(*) from public.get_my_tickets(v_biz, '5547000001')) = 1 then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R1.1 sellos'; end if;
  delete from public.phone_lookup_misses where true;
  -- R1.6: en solo lectura (GET) se rechaza igual a quien tiene cita y a quien no
  foreach v_msg in array array['5547000001', '5547999999'] loop
    v_ok := false;
    begin
      set local transaction_read_only = on;
      perform public.get_my_tickets(v_biz, v_msg);
    exception when others then v_ok := sqlerrm = 'method_not_allowed'; end;
    v_n := v_n + 1; if v_ok then v_bien := v_bien + 1; else v_fallos := v_fallos || ' GET ' || v_msg; end if;
  end loop;
  -- R2.1
  v_n := v_n + 1; if (select count(*) from public.get_booked_slots(v_biz, v_hoy - 60)) = 1 then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R2.1'; end if;
  -- R3.1
  v_ok := false; begin update public.professionals set photo_url = 'data:image/jpeg;base64,PHNjcmlwdD4=' where id = v_pro; exception when check_violation then v_ok := true; end;
  v_n := v_n + 1; if v_ok then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R3.1a'; end if;
  v_ok := true; begin update public.professionals set photo_url = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' where id = v_pro; exception when others then v_ok := false; end;
  v_n := v_n + 1; if v_ok then v_bien := v_bien + 1; else v_fallos := v_fallos || ' R3.1b'; end if;
  -- R1.5, R5.1, R5.2: permisos
  v_ok := has_function_privilege('anon', 'public.get_my_tickets(uuid,text)', 'execute') and has_function_privilege('anon', 'public.get_my_loyalty(uuid,text)', 'execute')
    and has_function_privilege('anon', 'public.get_booked_slots(uuid,date)', 'execute')
    and not has_function_privilege('anon', 'public.phone_lookup_guard(text,boolean)', 'execute') and not has_function_privilege('authenticated', 'public.phone_lookup_guard(text,boolean)', 'execute')
    and not has_function_privilege('anon', 'public.get_my_bookings(uuid,text)', 'execute') and not has_function_privilege('anon', 'public.get_taken_slots(uuid,date)', 'execute')
    and not has_table_privilege('anon', 'public.phone_lookup_misses', 'select,insert,update,delete') and not has_table_privilege('authenticated', 'public.phone_lookup_misses', 'select,insert,update,delete')
    and (select relrowsecurity from pg_class where oid = 'public.phone_lookup_misses'::regclass);
  v_n := v_n + 1; if v_ok then v_bien := v_bien + 1; else v_fallos := v_fallos || ' permisos'; end if;
  -- Como visitante de verdad (rol anon)
  execute 'set local role anon';
  v_ok := true; begin perform public.get_my_tickets(v_biz, '5547000001'); perform public.get_my_loyalty(v_biz, '5547000001'); perform public.get_booked_slots(v_biz, v_hoy); exception when others then v_ok := false; v_msg := sqlerrm; end;
  execute 'reset role';
  v_n := v_n + 1; if v_ok then v_bien := v_bien + 1; else v_fallos := v_fallos || ' anon ' || v_msg; end if;

  raise exception 'RESULTADO: % casos bien de %. Fallos: %', v_bien, v_n, coalesce(nullif(v_fallos, ''), 'ninguno');
end
$prueba$;
