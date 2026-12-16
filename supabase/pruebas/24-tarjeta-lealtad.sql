-- Comprobación de la tarjeta de lealtad en la base. Spec: .kiro/specs/24-tarjeta-lealtad/
--
-- Se corre en Supabase (editor de SQL o conector) después de aplicar los bloques "22-clases-fijas" y
-- "24-tarjeta-lealtad" de schema.sql. No deja nada guardado: todo va dentro de un bloque que al final lanza un error
-- a propósito, y ese error revierte todos los cambios (también cualquier aviso de Telegram en la fila de envío).
-- El resultado viene en el mensaje de ese error:
--   "RESULTADO: N casos bien de N. Fallos: ninguno"
-- No toca negocios de clientes ni los demo que ya existen: crea sus propios negocios de prueba (demo-prueba-24-*),
-- con su equipo, servicios, accesos y citas de prueba, y todo se revierte al final. Antes de insertar citas apaga
-- los avisos de Telegram de la transacción (app.skip_notify), como supabase/demo-mcp-citas.sql.
--
-- Cada caso dice lo que se espera: 'ok', el código del error (por ejemplo 'not_enough_stamps'), 'rls' (lo rechaza
-- un permiso o una política: 42501), un sqlstate de 5 caracteres (23514 es un check), 'filas:N' (la consulta
-- regresa N) o, con val(), el texto exacto que regresa. Las sesiones se simulan con request.jwt.claims y
-- "set local role authenticated" (o anon). Las fechas salen de hoy en Ciudad de México.
--
-- R5.5 (dos canjes a la vez) se prueba en secuencia: el bloque corre en una sola conexión, así que los dos canjes van
-- uno tras otro y solo prueban que el servidor cuenta él mismo. El candado se revisa leyendo el código
-- (tests/lealtad-base.test.ts).

do $prueba$
declare
  v_hoy date := (now() at time zone 'America/Mexico_City')::date;
  v_dow integer := extract(dow from (now() at time zone 'America/Mexico_City')::date)::integer;
  v_d date := (now() at time zone 'America/Mexico_City')::date - 10;
  -- negocios de prueba
  e uuid; e2 uuid; sinfila uuid; basica uuid; toque uuid;
  -- equipo, servicios, sucursales y clase fija
  pa uuid; pole uuid; aereo uuid; yoga uuid; l1 uuid; l2 uuid; ct uuid; cc uuid;
  b1 uuid; b2 uuid; r_hoy uuid; r_ayer uuid; v_id uuid;
  v_n bigint; v_k bigint; v_t text; v_i integer;
  -- correos de prueba
  m_dueno constant text := 'dueno@prueba24.test';
  m_ger constant text := 'gerencia@prueba24.test';
  m_recep constant text := 'recepcion@prueba24.test';
  m_ana constant text := 'ana@prueba24.test';
  m_otro constant text := 'otro@prueba24.test';
  m_bas constant text := 'basica@prueba24.test';
  m_dueno2 constant text := 'dueno2@prueba24.test';
  m_nadie constant text := 'nadie@prueba24.test';
  v_total integer;
  v_bien integer;
  v_fallos text;
begin
  perform set_config('app.skip_notify', '1', true);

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
  -- val(): el texto que regresa una consulta en una sesión ('null' si regresa null, 'error: …' si falla)
  execute $f$
    create function pg_temp.val(p_sql text, p_email text default null) returns text
    language plpgsql as $c$
    declare
      v text;
      v_msg text;
    begin
      begin
        perform pg_temp.sesion(p_email);
        execute p_sql into v;
        perform pg_temp.sin_sesion();
        return coalesce(v, 'null');
      exception when others then
        get stacked diagnostics v_msg = message_text;
        perform pg_temp.sin_sesion();
        return 'error: ' || v_msg;
      end;
    end
    $c$
  $f$;
  -- iv(): anota que val() dio el texto esperado
  execute $f$
    create function pg_temp.iv(p_nombre text, p_esperado text, p_sql text, p_email text default null) returns void
    language plpgsql as $c$
    declare
      v text := pg_temp.val(p_sql, p_email);
    begin
      insert into pg_temp.res (nombre, fallo) values (p_nombre, case when v = p_esperado then '' else 'dio ' || v end);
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
  -- cita(): una cita pasada guardada directo (create_booking no acepta fechas pasadas)
  execute $f$
    create function pg_temp.cita(p_biz uuid, p_svcs uuid[], p_fecha date, p_hora text, p_tel text, p_loc uuid default null) returns uuid
    language sql as $c$
      insert into public.bookings (business_id, customer_name, customer_phone, services, total_price, total_duration,
                                   booking_date, time_slot, location_id)
      select p_biz, 'Prueba 24', p_tel,
             coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title)) from public.services s where s.id = any(p_svcs)), '[]'::jsonb),
             0, coalesce((select sum(s.duration_minutes) from public.services s where s.id = any(p_svcs)), 60),
             p_fecha, p_hora, p_loc
      returning id
    $c$
  $f$;
  -- citas(): N citas pasadas de un celular, una por día, desde hoy − p_desde hacia atrás, a las 10:00
  execute $f$
    create function pg_temp.citas(p_biz uuid, p_svc uuid, p_n integer, p_tel text, p_desde integer default 1) returns void
    language sql as $c$
      select pg_temp.cita(p_biz, array[p_svc], (now() at time zone 'America/Mexico_City')::date - (p_desde + g - 1), '10:00', p_tel)
      from generate_series(1, p_n) g
    $c$
  $f$;
  -- saldo(): los sellos de un celular en get_loyalty_balances, leídos con una sesión ('sin fila' si no sale)
  execute $f$
    create function pg_temp.saldo(p_biz uuid, p_key text, p_email text) returns text
    language sql as $c$
      select pg_temp.val(format(
        'select coalesce((select x ->> %L from jsonb_array_elements(public.get_loyalty_balances(%L)) x where x ->> %L = %L), %L)',
        'stamps', p_biz, 'phoneKey', p_key, 'sin fila'), p_email)
    $c$
  $f$;
  -- mis(): los sellos que ve la alumna en "Mis reservas"
  execute $f$
    create function pg_temp.mis(p_biz uuid, p_tel text) returns text
    language sql as $c$
      select pg_temp.val(format('select public.get_my_loyalty(%L, %L) ->> %L', p_biz, p_tel, 'stamps'), 'anon')
    $c$
  $f$;

  -- ===================================================================================
  -- Negocios, equipo, servicios, accesos y tarjetas de prueba
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-24', 'Prueba 24', 'estudio', 'completa') returning id into e;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-24-reactivar', 'Prueba 24 reactivar', 'estudio', 'completa') returning id into e2;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-24-sinfila', 'Prueba 24 sin tarjeta', 'estudio', 'completa') returning id into sinfila;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-24-basica', 'Prueba 24 básica', 'estudio', 'basica') returning id into basica;

  insert into public.locations (business_id, name) values (e, 'Centro') returning id into l1;
  insert into public.locations (business_id, name) values (e, 'Norte') returning id into l2;
  insert into public.professionals (business_id, name) values (e, 'Ana') returning id into pa;
  insert into public.services (business_id, title, price, duration_minutes, capacity) values (e, 'Pole nivel 1', 100, 60, 5) returning id into pole;
  insert into public.services (business_id, title, price, duration_minutes, capacity) values (e, 'Aéreo', 100, 60, 5) returning id into aereo;
  insert into public.services (business_id, title, price, duration_minutes, capacity, location_id) values (e, 'Yoga', 100, 60, 5, l1) returning id into yoga;

  insert into public.admins (business_id, email, role) values (e, m_dueno, 'owner');
  insert into public.admins (business_id, email, role) values (e, m_ger, 'manager');
  insert into public.admins (business_id, email, role) values (e, m_recep, 'reception');
  insert into public.admins (business_id, email, role, professional_id) values (e, m_ana, 'teacher', pa);
  insert into public.admins (business_id, email, role) values (sinfila, m_otro, 'owner');
  insert into public.admins (business_id, email, role) values (basica, m_bas, 'owner');
  insert into public.admins (business_id, email, role) values (e2, m_dueno2, 'owner');

  -- La tarjeta del negocio de prueba cuenta desde hace 30 días; la de la básica se activa a propósito (R1.6)
  insert into public.loyalty_programs (business_id, enabled, goal, reward, starts_at) values (e, true, 10, '1 clase gratis', now() - interval '30 days');
  insert into public.loyalty_programs (business_id, enabled, goal, reward, starts_at) values (e2, true, 10, '1 clase gratis', now() - interval '30 days');
  insert into public.loyalty_programs (business_id, enabled, goal, reward, starts_at) values (basica, true, 3, '1 clase gratis', now() - interval '30 days');

  -- ===================================================================================
  -- R3.1: con la tarjeta activa y sin ninguna visita, las listas son [] y no null
  perform pg_temp.iv('R3.1 sin visitas, get_loyalty_balances da []', '[]', format('select public.get_loyalty_balances(%L)::text', e2), m_dueno2);
  perform pg_temp.iv('R3.1 sin visitas, get_loyalty_dates de un celular válido da []', '[]', format('select public.get_loyalty_dates(%L, %L)::text', e2, '5500002499'), m_dueno2);

  -- ===================================================================================
  -- R5.4: check de meta y premio, y de la llave del canje
  perform pg_temp.c('R5.4 meta 2', '23514', format('update public.loyalty_programs set goal = 2 where business_id = %L', e));
  perform pg_temp.c('R5.4 meta 51', '23514', format('update public.loyalty_programs set goal = 51 where business_id = %L', e));
  perform pg_temp.c('R5.4 premio de 2 caracteres', '23514', format('update public.loyalty_programs set reward = %L where business_id = %L', 'ab', e));
  perform pg_temp.c('R5.4 premio de 81 caracteres', '23514', format('update public.loyalty_programs set reward = %L where business_id = %L', repeat('a', 81), e));
  perform pg_temp.c('R5.4 premio con salto de línea \n', '23514', format('update public.loyalty_programs set reward = %L where business_id = %L', E'1 clase\ngratis', e));
  perform pg_temp.c('R5.4 premio con \r', '23514', format('update public.loyalty_programs set reward = %L where business_id = %L', E'1 clase\rgratis', e));
  perform pg_temp.c('R5.4 premio con tabulador', '23514', format('update public.loyalty_programs set reward = %L where business_id = %L', E'1 clase\tgratis', e));
  perform pg_temp.c('R5.4 premio con U+2028', '23514', format('update public.loyalty_programs set reward = %L where business_id = %L', '1 clase' || chr(8232) || 'gratis', e));
  perform pg_temp.c('R5.4 premio con U+0085 (salto de línea de control)', '23514', format('update public.loyalty_programs set reward = %L where business_id = %L', '1 clase' || chr(133) || 'gratis', e));
  perform pg_temp.c('R5.4 premio con U+009F', '23514', format('update public.loyalty_programs set reward = %L where business_id = %L', '1 clase' || chr(159) || 'gratis', e));
  perform pg_temp.v('R5.4 la regla de U+0080 a U+009F atrapa U+0085 y U+009F con collate C, sin depender del idioma de la base', ('1 clase' || chr(133) || 'gratis') collate "C" ~ '[\u0080-\u009f]' and ('1 clase' || chr(159)) collate "C" ~ '[\u0080-\u009f]' and not ('1 clase gratis' collate "C" ~ '[\u0080-\u009f]'));
  perform pg_temp.c('R5.4 premio con U+2029', '23514', format('update public.loyalty_programs set reward = %L where business_id = %L', '1 clase' || chr(8233) || 'gratis', e));
  perform pg_temp.c('R5.4 premio con espacios de más', '23514', format('update public.loyalty_programs set reward = %L where business_id = %L', ' 1 clase gratis', e));
  perform pg_temp.c('R5.4 premio "1 clase gratis"', 'ok', format('update public.loyalty_programs set reward = %L where business_id = %L', '1 clase gratis', e));
  perform pg_temp.c('R5.4 canje con llave de 9 dígitos', '23514',
    format('insert into public.loyalty_redemptions (business_id, phone_key, stamps_used) values (%L, %L, 10)', e, '550000242'));

  -- ===================================================================================
  -- R1.2 y R4.1: el panel solo cambia meta y premio, y solo Dueño y Gerencia
  perform pg_temp.c('R1.2 Dueño intenta apagar la tarjeta', 'rls', format('update public.loyalty_programs set enabled = false where business_id = %L', e), m_dueno);
  perform pg_temp.c('R1.2 Dueño intenta mover desde qué día cuenta', 'rls', format('update public.loyalty_programs set starts_at = now() - interval %L where business_id = %L', '300 days', e), m_dueno);
  perform pg_temp.c('R1.2 Dueño intenta crear una tarjeta', 'rls', format('insert into public.loyalty_programs (business_id, enabled) values (%L, true)', sinfila), m_otro);
  perform pg_temp.c('R1.2 Dueño intenta borrar la tarjeta', 'rls', format('delete from public.loyalty_programs where business_id = %L', e), m_dueno);
  perform pg_temp.c('R4.1 Dueño cambia la meta a 12', 'filas:1', format('with x as (update public.loyalty_programs set goal = 12 where business_id = %L returning 1) select count(*) from x', e), m_dueno);
  perform pg_temp.c('R4.1 Gerencia cambia el premio', 'filas:1', format('with x as (update public.loyalty_programs set goal = 10, reward = %L where business_id = %L returning 1) select count(*) from x', '1 clase gratis', e), m_ger);
  perform pg_temp.v('R4.1 … meta 10 y premio',
    (select goal = 10 and reward = '1 clase gratis' from public.loyalty_programs where business_id = e));
  -- updated_at: una tarjeta propia que nace con updated_at de ayer; solo le llega el cambio de su Dueño
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-24-toque', 'Prueba 24 toque', 'estudio', 'completa') returning id into toque;
  insert into public.admins (business_id, email, role) values (toque, m_dueno2, 'owner');
  insert into public.loyalty_programs (business_id, enabled, updated_at) values (toque, true, now() - interval '1 day');
  perform pg_temp.v('R4.1 … la tarjeta propia nace con updated_at de ayer', (select updated_at < now() from public.loyalty_programs where business_id = toque));
  perform pg_temp.c('R4.1 su Dueño cambia el premio', 'filas:1', format('with x as (update public.loyalty_programs set reward = %L where business_id = %L returning 1) select count(*) from x', '1 clase libre', toque), m_dueno2);
  perform pg_temp.v('R4.1 … y el disparador pone updated_at en ahora', (select updated_at = now() from public.loyalty_programs where business_id = toque));
  perform pg_temp.c('R4.1 Recepción no cambia la meta', 'filas:0', format('with x as (update public.loyalty_programs set goal = 5 where business_id = %L returning 1) select count(*) from x', e), m_recep);
  perform pg_temp.c('R4.1 Maestro no cambia la meta', 'filas:0', format('with x as (update public.loyalty_programs set goal = 5 where business_id = %L returning 1) select count(*) from x', e), m_ana);
  perform pg_temp.c('R5.1 admin de otro negocio no cambia la meta', 'filas:0', format('with x as (update public.loyalty_programs set goal = 5 where business_id = %L returning 1) select count(*) from x', e), m_otro);
  perform pg_temp.c('R5.1 Dueño lee su tarjeta', 'filas:1', format('select count(*) from public.loyalty_programs where business_id = %L', e), m_dueno);
  perform pg_temp.c('R5.1 Maestro lee su tarjeta (es admin del negocio)', 'filas:1', format('select count(*) from public.loyalty_programs where business_id = %L', e), m_ana);
  perform pg_temp.c('R5.1 admin de otro negocio no lee la tarjeta', 'filas:0', format('select count(*) from public.loyalty_programs where business_id = %L', e), m_otro);
  perform pg_temp.c('R5.1 anon no lee la tabla de tarjetas', 'rls', format('select count(*) from public.loyalty_programs where business_id = %L', e), 'anon');

  -- ===================================================================================
  -- R1.4: cuenta desde el día de activación (hace 30 días)
  perform pg_temp.cita(e, array[pole], v_hoy - 31, '10:00', '5500002401');
  perform pg_temp.cita(e, array[pole], v_hoy - 30, '10:00', '5500002401');
  perform pg_temp.cita(e, array[pole], v_hoy, '08:00', '5500002401');
  perform pg_temp.cita(e, array[pole], v_hoy + 1, '10:00', '5500002401');
  perform pg_temp.iv('R1.4 la cita del día anterior no cuenta, la del día de activación sí, hoy y mañana todavía no', '1', format('select public.loyalty_stamps(%L, %L)', e, '5500002401'));

  -- R1.8 y R3.3: tres citas a la misma fecha y hora (mismo servicio, otro servicio y otra sucursal) son 1 sello
  perform pg_temp.cita(e, array[pole], v_hoy - 5, '18:00', '5500002402', l1);
  perform pg_temp.cita(e, array[aereo], v_hoy - 5, '18:00', '5500002402', l1);
  perform pg_temp.cita(e, array[pole], v_hoy - 5, '18:00', '5500002402', l2);
  perform pg_temp.v('R1.8 tres citas a la misma fecha y hora dan 1 sello', pg_temp.saldo(e, '5500002402', m_recep) = '1', pg_temp.saldo(e, '5500002402', m_recep));
  perform pg_temp.iv('R1.8 … y una sola fecha, con los dos nombres separados por coma (R3.3)',
    jsonb_build_array(jsonb_build_object('date', v_hoy - 5, 'time', '18:00', 'services', 'Aéreo, Pole nivel 1'))::text,
    format('select public.get_loyalty_dates(%L, %L)::text', e, '5500002402'), m_recep);
  perform pg_temp.cita(e, array[pole], v_hoy - 5, '19:00', '5500002402', l1);
  perform pg_temp.v('R1.8 a otra hora, 2 sellos', pg_temp.saldo(e, '5500002402', m_recep) = '2', pg_temp.saldo(e, '5500002402', m_recep));

  -- R3.3: una cita sin servicios guardados cuenta y sale sin nombre; las fechas no traen nombres ni celulares
  perform pg_temp.cita(e, array[]::uuid[], v_hoy - 3, '09:00', '5500002403');
  perform pg_temp.iv('R3.3 cita con services vacío: cuenta y sale con services null',
    jsonb_build_array(jsonb_build_object('date', v_hoy - 3, 'time', '09:00', 'services', null))::text,
    format('select public.get_loyalty_dates(%L, %L)::text', e, '5500002403'), m_recep);
  perform pg_temp.iv('R3.3 y R5.3 las fechas solo traen date, time y services', 'date,services,time',
    format('select string_agg(distinct k, %L order by k) from jsonb_array_elements(public.get_loyalty_dates(%L, %L)) x, jsonb_object_keys(x) k', ',', e, '5500002402'), m_recep);

  -- R1.7: una cita de una fecha cancelada de una clase fija no es sello ni sale en las fechas
  perform pg_temp.c('R1.7 clase fija de Yoga a las 07:00 el día de la semana de hoy', 'ok',
    format('insert into public.class_times (business_id, service_id, professional_id, weekday, time_slot) values (%L, %L, %L, %s, %L)', e, yoga, pa, v_dow, '07:00'));
  select id into ct from public.class_times where service_id = yoga;
  -- Se cancela la siguiente fecha (pasa por el disparador de #22) y luego, como postgres, se mueve a hace 7 días
  insert into public.class_cancellations (business_id, class_time_id, class_date) values (e, ct, v_hoy + 7) returning id into cc;
  update public.class_cancellations set class_date = v_hoy - 7 where id = cc;
  perform pg_temp.cita(e, array[yoga], v_hoy - 7, '07:00', '5500002404');
  perform pg_temp.iv('R1.7 la cita de la fecha cancelada no da sello', '0', format('select public.loyalty_stamps(%L, %L)', e, '5500002404'));
  perform pg_temp.iv('R1.7 … ni sale en las fechas', '[]', format('select public.get_loyalty_dates(%L, %L)::text', e, '5500002404'), m_recep);
  perform pg_temp.cita(e, array[yoga], v_hoy - 14, '07:00', '5500002404');
  perform pg_temp.cita(e, array[pole], v_hoy - 7, '08:00', '5500002404');
  perform pg_temp.cita(e, array[yoga], v_hoy - 7, '09:00', '5500002404');
  perform pg_temp.cita(e, array[pole], v_hoy - 7, '07:00', '5500002404');
  perform pg_temp.iv('R1.7 la misma clase en otra fecha, la misma clase esa fecha a otra hora, y otra clase esa fecha a la misma hora sí cuentan', '4', format('select public.loyalty_stamps(%L, %L)', e, '5500002404'));
  perform pg_temp.c('R1.7 se cambia el día de la clase fija', 'ok', format('update public.class_times set weekday = %s where id = %L', (v_dow + 1) % 7, ct));
  perform pg_temp.iv('R1.7 … y la cita de la fecha cancelada sigue sin contar', '4', format('select public.loyalty_stamps(%L, %L)', e, '5500002404'));

  -- ===================================================================================
  -- R1.9: celulares sin citas, con citas y sin canjes, y con canje y sin citas
  v_n := (select count(*) from public.loyalty_redemptions);
  perform pg_temp.iv('R1.9 celular sin citas: get_my_loyalty da 0', '0', format('select public.get_my_loyalty(%L, %L) ->> %L', e, '5500002405', 'stamps'), 'anon');
  perform pg_temp.c('R1.9 … y el canje da not_enough_stamps', 'not_enough_stamps', format('select public.redeem_loyalty(%L, %L)', e, '5500002405'), m_recep);
  perform pg_temp.v('R1.9 … sin guardar nada', (select count(*) from public.loyalty_redemptions) = v_n);
  perform pg_temp.citas(e, pole, 4, '5500002406');
  perform pg_temp.v('R1.9 4 citas y sin canjes: 4 en el panel', pg_temp.saldo(e, '5500002406', m_recep) = '4', pg_temp.saldo(e, '5500002406', m_recep));
  perform pg_temp.v('R1.9 … y 4 en Mis reservas', pg_temp.mis(e, '5500002406') = '4', pg_temp.mis(e, '5500002406'));
  insert into public.loyalty_redemptions (business_id, phone_key, stamps_used) values (e, '5500002407', 10);
  perform pg_temp.v('R1.9 canje y ninguna cita: sale en el panel con 0', pg_temp.saldo(e, '5500002407', m_recep) = '0', pg_temp.saldo(e, '5500002407', m_recep));
  perform pg_temp.v('R1.9 … 0 en Mis reservas', pg_temp.mis(e, '5500002407') = '0', pg_temp.mis(e, '5500002407'));
  perform pg_temp.c('R1.9 … y el canje da not_enough_stamps', 'not_enough_stamps', format('select public.redeem_loyalty(%L, %L)', e, '5500002407'), m_recep);

  -- ===================================================================================
  -- R3.4, R3.13, R4.2 y R5.5: el servidor cuenta, gasta la meta del día y no canjea dos veces
  perform pg_temp.citas(e, pole, 9, '5500002408');
  v_n := (select count(*) from public.loyalty_redemptions);
  perform pg_temp.c('R3.4 con 9 de 10 se rechaza', 'not_enough_stamps', format('select public.redeem_loyalty(%L, %L)', e, '5500002408'), m_recep);
  perform pg_temp.v('R3.4 … sin guardar nada', (select count(*) from public.loyalty_redemptions) = v_n);
  perform pg_temp.cita(e, array[pole], v_hoy - 20, '10:00', '5500002408');
  perform pg_temp.c('R3.13 con 10 de 10, Recepción entrega el premio', 'ok', format('select public.redeem_loyalty(%L, %L)', e, '5500002408'), m_recep);
  select id into r_hoy from public.loyalty_redemptions where business_id = e and phone_key = '5500002408';
  perform pg_temp.v('R3.13 … el canje gasta 10, sin nombres, con la llave de 10 dígitos',
    (select stamps_used = 10 and phone_key = '5500002408' from public.loyalty_redemptions where id = r_hoy));
  perform pg_temp.v('R3.13 … y los sellos bajan a 0', pg_temp.saldo(e, '5500002408', m_recep) = '0', pg_temp.saldo(e, '5500002408', m_recep));
  perform pg_temp.c('R5.5 un segundo canje seguido se rechaza', 'not_enough_stamps', format('select public.redeem_loyalty(%L, %L)', e, '5500002408'), m_dueno);
  update public.loyalty_programs set goal = 8 where business_id = e;
  perform pg_temp.v('R4.2 al cambiar la meta a 8, el canje de antes sigue en 10', (select stamps_used from public.loyalty_redemptions where id = r_hoy) = 10);
  update public.loyalty_programs set goal = 10 where business_id = e;

  -- R3.5 y R5.6: deshacer solo el canje de hoy, solo Dueño y Gerencia
  perform pg_temp.c('R5.1 Recepción lee los canjes', 'filas:1', format('select count(*) from public.loyalty_redemptions where id = %L', r_hoy), m_recep);
  perform pg_temp.c('R5.1 Maestro no lee los canjes', 'filas:0', format('select count(*) from public.loyalty_redemptions where id = %L', r_hoy), m_ana);
  perform pg_temp.c('R5.1 admin de otro negocio no lee los canjes', 'filas:0', format('select count(*) from public.loyalty_redemptions where id = %L', r_hoy), m_otro);
  perform pg_temp.c('R5.1 nadie crea un canje directo', 'rls',
    format('insert into public.loyalty_redemptions (business_id, phone_key, stamps_used) values (%L, %L, 10)', e, '5500002408'), m_dueno);
  perform pg_temp.c('R3.5 Recepción no deshace', 'filas:0', format('with x as (delete from public.loyalty_redemptions where id = %L returning 1) select count(*) from x', r_hoy), m_recep);
  perform pg_temp.c('R3.5 Gerencia deshace el canje de hoy', 'filas:1', format('with x as (delete from public.loyalty_redemptions where id = %L returning 1) select count(*) from x', r_hoy), m_ger);
  perform pg_temp.v('R3.5 … y los sellos vuelven a 10', pg_temp.saldo(e, '5500002408', m_recep) = '10', pg_temp.saldo(e, '5500002408', m_recep));
  insert into public.loyalty_redemptions (business_id, phone_key, stamps_used, created_at) values (e, '5500002408', 10, now() - interval '1 day') returning id into r_ayer;
  perform pg_temp.c('R5.6 deshacer un canje de ayer borra 0 filas', 'filas:0', format('with x as (delete from public.loyalty_redemptions where id = %L returning 1) select count(*) from x', r_ayer), m_dueno);
  perform pg_temp.v('R5.6 … y el canje sigue', exists (select 1 from public.loyalty_redemptions where id = r_ayer));

  -- R3.10: con 10 de 10, se borra una cita a la que no llegó y el canje se rechaza
  perform pg_temp.citas(e, pole, 10, '5500002409');
  delete from public.bookings where id = (select id from public.bookings where business_id = e and customer_phone = '5500002409' limit 1);
  perform pg_temp.c('R3.10 se borró 1 cita: el canje da not_enough_stamps', 'not_enough_stamps', format('select public.redeem_loyalty(%L, %L)', e, '5500002409'), m_recep);
  -- R3.10: dos citas del mismo celular a la misma fecha y hora son 1 sello; hay que borrar las dos
  b1 := pg_temp.cita(e, array[pole], v_hoy - 2, '12:00', '5500002410');
  b2 := pg_temp.cita(e, array[aereo], v_hoy - 2, '12:00', '5500002410');
  delete from public.bookings where id = b1;
  perform pg_temp.iv('R3.10 borrar una de dos citas a la misma hora deja el sello', '1', format('select public.loyalty_stamps(%L, %L)', e, '5500002410'));
  delete from public.bookings where id = b2;
  perform pg_temp.iv('R3.10 borrar las dos lo quita', '0', format('select public.loyalty_stamps(%L, %L)', e, '5500002410'));

  -- R3.11 y R5.3: 13 sellos en el panel, 10 en Mis reservas, y quedan 3 después de entregar
  perform pg_temp.citas(e, pole, 13, '5500002411');
  perform pg_temp.v('R3.11 con 13 sellos, el panel recibe 13', pg_temp.saldo(e, '5500002411', m_recep) = '13', pg_temp.saldo(e, '5500002411', m_recep));
  perform pg_temp.v('R5.3 … Mis reservas da como máximo la meta (10)', pg_temp.mis(e, '5500002411') = '10', pg_temp.mis(e, '5500002411'));
  perform pg_temp.iv('R3.3 las fechas son tantas como la meta, las más recientes', '10|' || (v_hoy - 1)::text,
    format('select jsonb_array_length(d) || %L || (d -> 0 ->> %L) from public.get_loyalty_dates(%L, %L) d', '|', 'date', e, '5500002411'), m_recep);
  perform pg_temp.c('R3.11 se entrega el premio', 'ok', format('select public.redeem_loyalty(%L, %L)', e, '5500002411'), m_dueno);
  perform pg_temp.v('R3.11 … quedan 3', pg_temp.saldo(e, '5500002411', m_recep) = '3', pg_temp.saldo(e, '5500002411', m_recep));

  -- R3.8: canje de 10 y se borran 2 citas → 0; 2 nuevas → 0; 1 más → 1
  perform pg_temp.citas(e, pole, 10, '5500002412', 5);
  perform pg_temp.c('R3.8 se entrega el premio', 'ok', format('select public.redeem_loyalty(%L, %L)', e, '5500002412'), m_recep);
  delete from public.bookings where id in (select id from public.bookings where business_id = e and customer_phone = '5500002412' order by booking_date limit 2);
  perform pg_temp.v('R3.8 se borraron 2 citas que contaron: 0 en el panel', pg_temp.saldo(e, '5500002412', m_recep) = '0', pg_temp.saldo(e, '5500002412', m_recep));
  perform pg_temp.v('R3.8 … y 0 en Mis reservas', pg_temp.mis(e, '5500002412') = '0', pg_temp.mis(e, '5500002412'));
  perform pg_temp.citas(e, pole, 2, '5500002412', 1);
  perform pg_temp.v('R3.8 2 clases nuevas cubren lo que falta: 0', pg_temp.saldo(e, '5500002412', m_recep) = '0', pg_temp.saldo(e, '5500002412', m_recep));
  perform pg_temp.cita(e, array[pole], v_hoy - 3, '11:00', '5500002412');
  perform pg_temp.v('R3.8 … una más: 1', pg_temp.saldo(e, '5500002412', m_recep) = '1', pg_temp.saldo(e, '5500002412', m_recep));

  -- R5.4: una sola regla del celular
  perform pg_temp.citas(e, pole, 9, '+52 1 55 0000 2424');
  perform pg_temp.cita(e, array[pole], v_hoy - 25, '10:00', '5500002424');
  perform pg_temp.iv('R5.4 "+52 1 55 0000 2424" y "5500002424" son una sola fila', '1',
    format('select count(*) from jsonb_array_elements(public.get_loyalty_balances(%L)) x where x ->> %L = %L', e, 'phoneKey', '5500002424'), m_recep);
  perform pg_temp.v('R5.4 … con 10 sellos', pg_temp.saldo(e, '5500002424', m_recep) = '10', pg_temp.saldo(e, '5500002424', m_recep));
  perform pg_temp.c('R5.4 canjear con "525500002424" (12 dígitos) funciona', 'ok', format('select public.redeem_loyalty(%L, %L)', e, '525500002424'), m_recep);
  perform pg_temp.v('R5.4 … y guarda la llave 5500002424', exists (select 1 from public.loyalty_redemptions where business_id = e and phone_key = '5500002424'));
  delete from public.loyalty_redemptions where business_id = e and phone_key = '5500002424';

  -- ===================================================================================
  -- R5.9: celulares que no cumplen la regla
  v_n := (select count(*) from public.loyalty_redemptions);
  foreach v_t in array array['550000242', '5500002424123456', 'hola', ''] loop
    perform pg_temp.c(format('R5.9 Mis reservas con %L', v_t), 'invalid_phone', format('select public.get_my_loyalty(%L, %L)', e, v_t), 'anon');
    perform pg_temp.c(format('R5.9 fechas con %L', v_t), 'invalid_phone', format('select public.get_loyalty_dates(%L, %L)', e, v_t), m_recep);
    perform pg_temp.c(format('R5.9 canje con %L', v_t), 'invalid_phone', format('select public.redeem_loyalty(%L, %L)', e, v_t), m_recep);
  end loop;
  perform pg_temp.c('R5.9 Mis reservas con null', 'invalid_phone', format('select public.get_my_loyalty(%L, null)', e), 'anon');
  perform pg_temp.c('R5.9 fechas con null', 'invalid_phone', format('select public.get_loyalty_dates(%L, null)', e), m_recep);
  perform pg_temp.c('R5.9 canje con null', 'invalid_phone', format('select public.redeem_loyalty(%L, null)', e), m_recep);
  perform pg_temp.v('R5.9 … no se guardó ningún canje', (select count(*) from public.loyalty_redemptions) = v_n);
  perform pg_temp.c('R5.9 loyalty_stamps con llave null', 'invalid_phone', format('select public.loyalty_stamps(%L, null)', e));
  perform pg_temp.c('R5.9 loyalty_counts de un celular null no da filas', 'filas:0', format('select count(*) from public.loyalty_counts(%L, null, false)', e));
  perform pg_temp.c('R5.9 loyalty_visits de un celular null no da filas', 'filas:0', format('select count(*) from public.loyalty_visits(%L, null, false)', e));

  -- ===================================================================================
  -- R3.6: el Maestro no ve los sellos ni entrega premios
  perform pg_temp.c('R3.6 Maestro no ve los sellos', 'not_allowed', format('select public.get_loyalty_balances(%L)', e), m_ana);
  perform pg_temp.c('R3.6 Maestro no entrega premios', 'not_allowed', format('select public.redeem_loyalty(%L, %L)', e, '5500002408'), m_ana);

  -- ===================================================================================
  -- R5.8: quien no es Dueño, Gerencia ni Recepción de ese negocio
  v_n := (select count(*) from public.loyalty_redemptions);
  foreach v_t in array array[m_otro, m_nadie, m_ana] loop
    perform pg_temp.c(format('R5.8 %s: saldos', v_t), 'not_allowed', format('select public.get_loyalty_balances(%L)', e), v_t);
    perform pg_temp.c(format('R5.8 %s: fechas', v_t), 'not_allowed', format('select public.get_loyalty_dates(%L, %L)', e, '5500002408'), v_t);
    perform pg_temp.c(format('R5.8 %s: canje', v_t), 'not_allowed', format('select public.redeem_loyalty(%L, %L)', e, '5500002408'), v_t);
  end loop;
  perform pg_temp.c('R5.8 anon no puede llamar a los saldos', 'rls', format('select public.get_loyalty_balances(%L)', e), 'anon');
  perform pg_temp.c('R5.8 anon no puede canjear', 'rls', format('select public.redeem_loyalty(%L, %L)', e, '5500002408'), 'anon');
  perform pg_temp.v('R5.8 … no se guardó ningún canje', (select count(*) from public.loyalty_redemptions) = v_n);
  perform pg_temp.c('R5.1 anon no llama a las funciones internas', 'rls', format('select public.loyalty_stamps(%L, %L)', e, '5500002408'), 'anon');
  perform pg_temp.c('R5.1 nadie con sesión llama a las funciones internas', 'rls', format('select count(*) from public.loyalty_counts(%L, null, true)', e), m_dueno);

  -- R5.3: lo que regresan las funciones públicas
  perform pg_temp.iv('R5.3 get_loyalty_program da solo meta y premio', '{"goal": 10, "reward": "1 clase gratis"}', format('select public.get_loyalty_program(%L)::text', e), 'anon');
  perform pg_temp.iv('R5.3 get_my_loyalty da solo meta, premio y sellos', 'goal,reward,stamps',
    format('select string_agg(k, %L order by k) from jsonb_object_keys(public.get_my_loyalty(%L, %L)) k', ',', e, '5500002406'), 'anon');

  -- ===================================================================================
  -- R1.6 y R1.1: plan Básica con la tarjeta activada
  perform pg_temp.cita(basica, array[]::uuid[], v_hoy - 2, '10:00', '5500002413');
  perform pg_temp.iv('R1.1 Básica: get_loyalty_program da null', 'null', format('select public.get_loyalty_program(%L)::text', basica), 'anon');
  perform pg_temp.iv('R1.1 Básica: get_my_loyalty da null', 'null', format('select public.get_my_loyalty(%L, %L)::text', basica, '5500002413'), 'anon');
  v_n := (select count(*) from public.loyalty_redemptions);
  perform pg_temp.c('R1.6 Básica: el canje da loyalty_off', 'loyalty_off', format('select public.redeem_loyalty(%L, %L)', basica, '5500002413'), m_bas);
  perform pg_temp.c('R1.6 Básica: las fechas dan loyalty_off', 'loyalty_off', format('select public.get_loyalty_dates(%L, %L)', basica, '5500002413'), m_bas);
  perform pg_temp.iv('R1.6 Básica: los saldos dan [] sin error', '[]', format('select public.get_loyalty_balances(%L)::text', basica), m_bas);
  perform pg_temp.c('R1.6 Básica: el cambio de meta cambia 0 filas', 'filas:0', format('with x as (update public.loyalty_programs set goal = 5 where business_id = %L returning 1) select count(*) from x', basica), m_bas);
  perform pg_temp.v('R1.6 Básica: no se guardó ningún canje', (select count(*) from public.loyalty_redemptions) = v_n);

  -- R1.6 sin fila: negocio Completa sin tarjeta
  perform pg_temp.iv('R1.6 sin fila: get_loyalty_program da null', 'null', format('select public.get_loyalty_program(%L)::text', sinfila), 'anon');
  perform pg_temp.iv('R1.6 sin fila: get_my_loyalty da null', 'null', format('select public.get_my_loyalty(%L, %L)::text', sinfila, '5500002413'), 'anon');
  perform pg_temp.iv('R1.6 sin fila: los saldos dan []', '[]', format('select public.get_loyalty_balances(%L)::text', sinfila), m_otro);
  perform pg_temp.c('R1.6 sin fila: las fechas dan loyalty_off', 'loyalty_off', format('select public.get_loyalty_dates(%L, %L)', sinfila, '5500002413'), m_otro);
  perform pg_temp.c('R1.6 sin fila: el canje da loyalty_off', 'loyalty_off', format('select public.redeem_loyalty(%L, %L)', sinfila, '5500002413'), m_otro);
  perform pg_temp.v('R1.6 sin fila: no se guardó ningún canje', (select count(*) from public.loyalty_redemptions) = v_n);

  -- R1.6 tarjeta apagada en el negocio de prueba
  update public.loyalty_programs set enabled = false where business_id = e;
  perform pg_temp.c('R1.6 apagada: el canje da loyalty_off', 'loyalty_off', format('select public.redeem_loyalty(%L, %L)', e, '5500002408'), m_dueno);
  perform pg_temp.c('R1.6 apagada: las fechas dan loyalty_off', 'loyalty_off', format('select public.get_loyalty_dates(%L, %L)', e, '5500002408'), m_dueno);
  perform pg_temp.iv('R1.6 apagada: los saldos dan []', '[]', format('select public.get_loyalty_balances(%L)::text', e), m_dueno);
  perform pg_temp.c('R1.6 apagada: el cambio de meta cambia 0 filas', 'filas:0', format('with x as (update public.loyalty_programs set goal = 5 where business_id = %L returning 1) select count(*) from x', e), m_dueno);
  perform pg_temp.iv('R1.6 apagada: get_loyalty_program da null', 'null', format('select public.get_loyalty_program(%L)::text', e), 'anon');
  perform pg_temp.iv('R1.6 apagada: get_my_loyalty da null', 'null', format('select public.get_my_loyalty(%L, %L)::text', e, '5500002408'), 'anon');
  perform pg_temp.v('R1.6 apagada: no se guardó ningún canje', (select count(*) from public.loyalty_redemptions) = v_n);
  update public.loyalty_programs set enabled = true where business_id = e;

  -- ===================================================================================
  -- R1.5: al volver a activar empieza de cero (en el segundo negocio, con horas fijas en el pasado)
  for v_i in 1..10 loop
    perform pg_temp.cita(e2, array[]::uuid[], v_d - v_i, '10:00', '5500002414');
  end loop;
  perform pg_temp.iv('R1.5 10 citas antes de D: 10 sellos', '10', format('select public.loyalty_stamps(%L, %L)', e2, '5500002414'));
  insert into public.loyalty_redemptions (business_id, phone_key, stamps_used, created_at)
  values (e2, '5500002414', 10, (v_d + time '10:00') at time zone 'America/Mexico_City');
  perform pg_temp.iv('R1.5 canje a las 10:00 de D: 0 sellos', '0', format('select public.loyalty_stamps(%L, %L)', e2, '5500002414'));
  update public.loyalty_programs set enabled = false where business_id = e2;
  update public.loyalty_programs set enabled = true, starts_at = (v_d + time '11:00') at time zone 'America/Mexico_City' where business_id = e2;
  perform pg_temp.iv('R1.5 reactivada a las 11:00 de D: 0 sellos (ni las citas ni el canje de antes)', '0', format('select public.loyalty_stamps(%L, %L)', e2, '5500002414'));
  perform pg_temp.cita(e2, array[]::uuid[], v_d, '09:00', '5500002414');
  perform pg_temp.iv('R1.5 una cita en D a las 09:00 cuenta (corte por día)', '1', format('select public.loyalty_stamps(%L, %L)', e2, '5500002414'));
  perform pg_temp.cita(e2, array[]::uuid[], v_d + 1, '10:00', '5500002414');
  perform pg_temp.cita(e2, array[]::uuid[], v_d + 2, '10:00', '5500002414');
  perform pg_temp.iv('R1.5 dos citas más: 3, sin hueco', '3', format('select public.loyalty_stamps(%L, %L)', e2, '5500002414'));

  -- R5.6: borrar un negocio completo con canjes viejos funciona (en cascada)
  perform pg_temp.c('R5.6 borrar un negocio de prueba con canjes viejos', 'ok', format('delete from public.businesses where id = %L', e2));
  perform pg_temp.v('R5.6 … sus canjes y su tarjeta se borraron',
    not exists (select 1 from public.loyalty_redemptions where business_id = e2) and not exists (select 1 from public.loyalty_programs where business_id = e2));

  -- ===================================================================================
  -- Error a propósito: revierte todo lo de arriba y muestra el resultado
  select count(*), count(*) filter (where fallo = ''), coalesce(string_agg(nombre || ': ' || fallo, ' | ' order by n) filter (where fallo <> ''), 'ninguno')
  into v_total, v_bien, v_fallos
  from pg_temp.res;
  raise exception 'RESULTADO: % casos bien de %. Fallos: %', v_bien, v_total, v_fallos;
end
$prueba$;
