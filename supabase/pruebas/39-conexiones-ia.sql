-- Comprobación de las conexiones de IA: quién puede consultar, límite, registro y permisos. Spec: .kiro/specs/39-conectar-ia/
-- Se corre en Supabase después de aplicar el bloque "39-conectar-ia, conexiones" de schema.sql. No deja nada guardado: crea
-- sus propios negocios (demo-prueba-39-*) dentro de un bloque que al final lanza un error a propósito y lo revierte todo.
-- Resultado esperado en ese error: "RESULTADO: N casos bien de N. Fallos: ninguno"
do $prueba$
declare
  v_a uuid; v_b uuid; v_tour uuid; v_user uuid := gen_random_uuid(); v_otra uuid := gen_random_uuid(); v_cliente uuid := gen_random_uuid(); v_si boolean;
  v_n integer := 0; v_bien integer := 0; v_fallos text := '';
  v_r jsonb; v_id bigint; v_t text; i integer;
begin
  create function pg_temp.anota(p_nombre text, p_ok boolean) returns void language plpgsql as $f$
  begin
    insert into pg_temp.casos values (p_nombre, coalesce(p_ok, false));
  end $f$;
  create temp table casos (nombre text, ok boolean);

  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-39-a', 'A', 'estudio', 'completa') returning id into v_a;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-39-b', 'B', 'spa', 'completa') returning id into v_b;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-39-t', 'T', 'tours', 'completa') returning id into v_tour;
  insert into public.admins (email, business_id, role) values
    ('duena39@prueba.test', v_a, 'owner'), ('gerente39@prueba.test', v_a, 'manager'), ('recepcion39@prueba.test', v_a, 'reception'),
    ('otra39@prueba.test', v_b, 'owner'), ('tour39@prueba.test', v_tour, 'owner');

  -- R3.2: quién entra
  perform pg_temp.anota('R3.2 dueña', public.ai_check_access('demo-prueba-39-a', 'Duena39@Prueba.test') ->> 'businessId' = v_a::text);
  perform pg_temp.anota('R3.2 gerencia', public.ai_check_access('demo-prueba-39-a', 'gerente39@prueba.test') is not null);
  perform pg_temp.anota('R3.2 recepción no', public.ai_check_access('demo-prueba-39-a', 'recepcion39@prueba.test') is null);
  perform pg_temp.anota('R3.2 de otro negocio no', public.ai_check_access('demo-prueba-39-a', 'otra39@prueba.test') is null);
  perform pg_temp.anota('R3.2 el _ no es comodín', public.ai_check_access('demo-prueba-39-a', 'duena3_@prueba.test') is null);
  perform pg_temp.anota('R3.2 correo vacío o nulo no', public.ai_check_access('demo-prueba-39-a', '') is null and public.ai_check_access('demo-prueba-39-a', null) is null);
  perform pg_temp.anota('R3.2 negocio que no existe', public.ai_check_access('demo-prueba-39-zz', 'duena39@prueba.test') is null);

  -- R3.5, R6.1, R6.2: conexión
  perform pg_temp.anota('R3.5 sin conexión', public.ai_check_access('demo-prueba-39-a', 'duena39@prueba.test') -> 'connected' = 'false');
  insert into public.ai_connections values (v_a, true, now(), now() + interval '1 year'), (v_tour, true, now(), now() + interval '1 year');
  perform pg_temp.anota('R6.1 encendida', public.ai_check_access('demo-prueba-39-a', 'duena39@prueba.test') -> 'connected' = 'true');
  perform pg_temp.anota('R3.5 tours no', public.ai_check_access('demo-prueba-39-t', 'tour39@prueba.test') -> 'connected' = 'false');
  update public.ai_connections set starts_at = now() - interval '2 years', expires_at = now() where business_id = v_a;
  perform pg_temp.anota('R6.2 vencida', public.ai_check_access('demo-prueba-39-a', 'duena39@prueba.test') -> 'connected' = 'false');
  update public.ai_connections set expires_at = now() + interval '1 day', enabled = false where business_id = v_a;
  perform pg_temp.anota('R6.2 apagada', public.ai_check_access('demo-prueba-39-a', 'duena39@prueba.test') -> 'connected' = 'false');
  update public.ai_connections set enabled = true where business_id = v_a;
  update public.businesses set plan = 'basica' where id = v_a;
  perform pg_temp.anota('R3.5 plan Básica', public.ai_check_access('demo-prueba-39-a', 'duena39@prueba.test') -> 'connected' = 'false');
  update public.businesses set plan = 'completa', active = false where id = v_a;
  perform pg_temp.anota('R3.2 negocio inactivo', public.ai_check_access('demo-prueba-39-a', 'duena39@prueba.test') is null);
  update public.businesses set active = true where id = v_a;
  begin
    insert into public.ai_connections values (v_b, true, null, null);
    perform pg_temp.anota('R6.1 encendida sin fechas', false);
  exception when check_violation then
    perform pg_temp.anota('R6.1 encendida sin fechas', true);
  end;

  -- R3.3: al quitar el acceso
  delete from public.admins where business_id = v_a and email = 'gerente39@prueba.test';
  perform pg_temp.anota('R3.3 sin acceso', public.ai_check_access('demo-prueba-39-a', 'gerente39@prueba.test') is null);

  -- R5.3, R5.4: registro y límite
  v_r := public.ai_begin_call(v_a, v_user, 'ver_agenda');
  v_id := (v_r ->> 'id')::bigint;
  perform pg_temp.anota('R5.4 primera permitida', v_r -> 'allowed' = 'true');
  perform public.ai_end_call(v_id, 'ok');
  perform pg_temp.anota('R5.3 anotada', (select result = 'ok' and user_id = v_user and tool = 'ver_agenda' from public.ai_access_log where id = v_id));
  for i in 1..59 loop v_r := public.ai_begin_call(v_a, v_user, 'ver_agenda'); end loop;
  perform pg_temp.anota('R5.4 la 60 pasa', v_r -> 'allowed' = 'true');
  v_r := public.ai_begin_call(v_a, v_user, 'ver_agenda');
  perform pg_temp.anota('R5.4 la 61 no', v_r -> 'allowed' = 'false');
  perform public.ai_end_call((v_r ->> 'id')::bigint, 'ok');
  perform pg_temp.anota('R5.4 una rechazada no se vuelve buena', (select result from public.ai_access_log where id = (v_r ->> 'id')::bigint) = 'limit');
  perform pg_temp.anota('R5.4 otro negocio sigue', public.ai_begin_call(v_b, v_user, 'ver_agenda') -> 'allowed' = 'true');
  update public.ai_access_log set created_at = now() - interval '11 minutes' where business_id = v_a and result <> 'limit';
  perform pg_temp.anota('R5.4 las rechazadas no alargan la espera', public.ai_begin_call(v_a, v_user, 'ver_agenda') -> 'allowed' = 'true');

  -- R5.5: nadie más que el conector
  foreach v_t in array array['anon', 'authenticated'] loop
    perform pg_temp.anota('R5.5 tablas ' || v_t,
      not has_table_privilege(v_t, 'public.ai_connections', 'select, insert, update, delete')
      and not has_table_privilege(v_t, 'public.ai_access_log', 'select, insert, update, delete'));
    perform pg_temp.anota('R5.5 funciones ' || v_t,
      not has_function_privilege(v_t, 'public.ai_check_access(text, text)', 'execute')
      and not has_function_privilege(v_t, 'public.ai_begin_call(uuid, uuid, text)', 'execute')
      and not has_function_privilege(v_t, 'public.ai_end_call(bigint, text)', 'execute'));
  end loop;
  perform pg_temp.anota('R5.5 RLS', (select bool_and(relrowsecurity) from pg_class where oid in ('public.ai_connections'::regclass, 'public.ai_access_log'::regclass)));

  -- R6.1: encender con la función de verdad
  delete from public.ai_connections where business_id = v_a;
  perform pg_temp.anota('R6.1 vence en un año', public.ai_enable('demo-prueba-39-a') = now() + interval '1 year');
  perform pg_temp.anota('R6.1 queda activa', public.ai_check_access('demo-prueba-39-a', 'duena39@prueba.test') -> 'connected' = 'true');
  foreach v_t in array array['demo-prueba-39-t', 'demo-prueba-39-b', 'demo-prueba-39-zz'] loop
    update public.businesses set plan = 'basica' where id = v_b;
    begin
      perform public.ai_enable(v_t);
      perform pg_temp.anota('R6.1 no enciende ' || v_t, false);
    exception when others then
      perform pg_temp.anota('R6.1 no enciende ' || v_t, sqlerrm like 'No se encendió%');
    end;
  end loop;

  -- R6.4: apagar cierra solo las sesiones de IA de su gente
  insert into auth.users (id, email) values (v_user, 'duena39@prueba.test'), (v_otra, 'otra39@prueba.test');
  insert into auth.oauth_clients (id, client_name, registration_type, redirect_uris, grant_types, client_type, token_endpoint_auth_method)
    values (v_cliente, 'prueba39', 'manual', 'https://prueba.test/x', 'authorization_code', 'public', 'none');
  insert into auth.sessions (id, user_id, oauth_client_id) values
    (gen_random_uuid(), v_user, v_cliente), (gen_random_uuid(), v_user, null), (gen_random_uuid(), v_otra, v_cliente);
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values (gen_random_uuid(), v_user, v_cliente, 'email'), (gen_random_uuid(), v_otra, v_cliente, 'email');
  insert into auth.oauth_authorizations (id, authorization_id, client_id, user_id, redirect_uri, scope, expires_at, created_at)
    values (gen_random_uuid(), 'prueba39', v_cliente, v_user, 'https://prueba.test/x', 'email', now() + interval '10 minutes', now());
  perform pg_temp.anota('R6.4 dice que terminó', public.ai_disable('demo-prueba-39-a') = 'Conexión apagada y sesiones de IA cerradas.');
  perform pg_temp.anota('R6.4 apagada', public.ai_check_access('demo-prueba-39-a', 'duena39@prueba.test') -> 'connected' = 'false');
  perform pg_temp.anota('R6.4 cierra la de IA y deja la del panel',
    (select count(*) = 1 and bool_and(oauth_client_id is null) from auth.sessions where user_id = v_user));
  perform pg_temp.anota('R6.4 sin autorizaciones a medias', not exists (select 1 from auth.oauth_authorizations where user_id = v_user));
  perform pg_temp.anota('R6.4 hay que autorizar otra vez', (select bool_and(revoked_at is not null) from auth.oauth_consents where user_id = v_user));
  perform pg_temp.anota('R6.4 no toca a otras personas',
    (select count(*) = 1 from auth.sessions where user_id = v_otra) and (select bool_and(revoked_at is null) from auth.oauth_consents where user_id = v_otra));
  -- Aunque las tablas internas de Supabase cambien, la conexión queda apagada y lo dice
  perform public.ai_enable('demo-prueba-39-a');
  begin
    set local role ia_prueba_39;
    v_t := public.ai_disable('demo-prueba-39-a');
    reset role;
  exception when undefined_object or insufficient_privilege or invalid_parameter_value then
    reset role; v_t := null; -- sin ese rol (en Supabase) este caso se omite; se corre en un Postgres local
  end;
  if v_t is not null then
    perform pg_temp.anota('R6.4 apaga aunque falle lo demás',
      v_t like 'Conexión apagada. FALTÓ%' and public.ai_check_access('demo-prueba-39-a', 'duena39@prueba.test') -> 'connected' = 'false');
  end if;
  foreach v_t in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.anota('R6.4 solo a mano ' || v_t,
      not has_function_privilege(v_t, 'public.ai_enable(text)', 'execute') and not has_function_privilege(v_t, 'public.ai_disable(text)', 'execute'));
  end loop;

  -- R5.3: el borrado diario quedó programado (solo donde existe pg_cron)
  if to_regclass('cron.job') is not null then
    execute $c$select exists (select 1 from cron.job where jobname = 'ai-access-log-90-dias' and active)$c$ into v_si;
    perform pg_temp.anota('R5.3 borrado diario', v_si);
  end if;

  -- Slug reservado
  begin
    insert into public.businesses (slug, name) values ('conectar-ia', 'X');
    perform pg_temp.anota('slug reservado', false);
  exception when check_violation then
    perform pg_temp.anota('slug reservado', true);
  end;

  select count(*), count(*) filter (where ok), string_agg(nombre, '; ') filter (where not ok) into v_n, v_bien, v_fallos from casos;
  raise exception 'RESULTADO: % casos bien de %. Fallos: %', v_bien, v_n, coalesce(v_fallos, 'ninguno');
end;
$prueba$;
