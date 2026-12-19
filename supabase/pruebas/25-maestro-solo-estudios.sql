-- Comprobación de que el nivel Maestro solo se da en negocios de clases. Spec: .kiro/specs/25-maestro-solo-estudios/
--
-- Se corre en Supabase (editor de SQL o conector) después de aplicar la función add_business_admin de la sección 18 de
-- schema.sql. No deja nada guardado: todo va dentro de un bloque que al final lanza un error a propósito, y ese error
-- revierte todos los cambios. El resultado viene en el mensaje de ese error:
--   "RESULTADO: N casos bien de N. Fallos: ninguno"
-- No toca negocios de clientes ni los demo que ya existen: crea sus propios negocios de prueba (demo-prueba-25-*),
-- con sus accesos y fichas, y todo se revierte al final.
--
-- Cada caso dice lo que se espera: 'ok', el mensaje del error ('invalid_role', 'forbidden'…), 'rls' (lo rechaza un
-- permiso: 42501) o 'filas:N' (la consulta regresa N). Las sesiones se simulan con request.jwt.claims y
-- "set local role authenticated" (o anon), como supabase/pruebas/28-clases-servicios-talleres.sql.

do $prueba$
declare
  -- negocios de prueba: estudio Completa, estudio Básica, barbería, otro estudio y uno que cambia de giro
  e uuid; eb uuid; b uuid; otro uuid; cambia uuid;
  -- fichas de Equipo
  f uuid; f_libre uuid; f_ajena uuid;
  -- correos de prueba
  m_dueno constant text := 'dueno@prueba25.test';
  m_geren constant text := 'gerencia@prueba25.test';
  m_recep constant text := 'recepcion@prueba25.test';
  m_maestro constant text := 'maestro@prueba25.test';
  m_otro constant text := 'otro@prueba25.test';
  quien text; nivel text; neg uuid; caso text;
  n_admins bigint; n_fichas bigint;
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

  -- alta(): el pedido que hace invite-admin. Con p_ficha elige una que ya existe; sin ella, crea una con p_nombre
  execute $f$
    create function pg_temp.alta(p_neg uuid, p_email text, p_nivel text, p_nombre text default null, p_titulo text default null, p_ficha uuid default null) returns text
    language sql as $c$
      select format('select public.add_business_admin(%L, %L, %L, %L, %L, %L)', p_neg, p_email, p_nivel, p_nombre, p_titulo, p_ficha)
    $c$
  $f$;

  -- ===================================================================================
  -- R4.2: la función conserva sus permisos, leídos del catálogo
  perform pg_temp.v('R4.2 add_business_admin la ejecuta quien tiene sesión',
    has_function_privilege('authenticated', 'public.add_business_admin(uuid, text, text, text, text, uuid)', 'execute'));
  perform pg_temp.v('R4.2 anon no la ejecuta',
    not has_function_privilege('anon', 'public.add_business_admin(uuid, text, text, text, text, uuid)', 'execute'));
  perform pg_temp.v('R4.2 es security definer y con search_path fijo',
    (select p.prosecdef and p.proconfig = array['search_path=public'] from pg_proc p
     where p.oid = 'public.add_business_admin(uuid, text, text, text, text, uuid)'::regprocedure));
  perform pg_temp.v('R4.2 solo hay una add_business_admin',
    (select count(*) = 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'add_business_admin'));
  perform pg_temp.v('R4.2 authenticated no escribe directo en admins',
    not has_table_privilege('authenticated', 'public.admins', 'INSERT') and not has_table_privilege('authenticated', 'public.admins', 'UPDATE'));

  -- ===================================================================================
  -- Negocios, accesos y fichas de prueba
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-25-estudio', 'Prueba 25 estudio', 'estudio', 'completa') returning id into e;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-25-basica', 'Prueba 25 básica', 'estudio', 'basica') returning id into eb;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-25-barberia', 'Prueba 25 barbería', 'barberia', 'completa') returning id into b;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-25-otro', 'Prueba 25 otro', 'estudio', 'completa') returning id into otro;
  insert into public.businesses (slug, name, category, plan) values ('demo-prueba-25-cambia', 'Prueba 25 cambia', 'estudio', 'completa') returning id into cambia;

  foreach neg in array array[e, eb, b, cambia] loop
    insert into public.admins (business_id, email, role) values (neg, m_dueno, 'owner'), (neg, m_geren, 'manager'), (neg, m_recep, 'reception');
  end loop;
  insert into public.admins (business_id, email, role) values (otro, m_otro, 'owner');
  insert into public.professionals (business_id, name) values (otro, 'Ficha ajena') returning id into f_ajena;

  -- Un Maestro en el estudio y otro en la barbería (puesto a mano, como si fuera de antes), para probar R4.1
  foreach neg in array array[e, b] loop
    insert into public.professionals (business_id, name) values (neg, 'Ficha del maestro') returning id into f;
    insert into public.admins (business_id, email, role, professional_id) values (neg, m_maestro, 'teacher', f);
  end loop;

  -- ===================================================================================
  -- R1.1 y R1.2: en la barbería nadie da el nivel Maestro, y no queda nada a medias
  select count(*) into n_admins from public.admins where business_id = b;
  select count(*) into n_fichas from public.professionals where business_id = b;
  foreach quien in array array[m_dueno, m_geren, m_recep] loop
    perform pg_temp.c('R1.1 barbería: ' || quien || ' da Maestro con ficha nueva', 'invalid_role',
      pg_temp.alta(b, 'nuevo-' || quien, 'teacher', 'Nuevo'), quien);
    insert into public.professionals (business_id, name) values (b, 'Barbero libre') returning id into f;
    n_fichas := n_fichas + 1;
    perform pg_temp.c('R1.1 barbería: ' || quien || ' da Maestro con una ficha que ya existe', 'invalid_role',
      pg_temp.alta(b, 'ligado-' || quien, 'teacher', null, null, f), quien);
  end loop;
  perform pg_temp.v('R1.2 barbería: no se creó ningún acceso', (select count(*) = n_admins from public.admins where business_id = b));
  perform pg_temp.v('R1.2 barbería: no se creó ninguna ficha', (select count(*) = n_fichas from public.professionals where business_id = b));

  -- R1.3: los demás niveles, como siempre
  foreach nivel in array array['owner', 'manager', 'reception'] loop
    perform pg_temp.c('R1.3 barbería: Dueño da ' || nivel, 'ok', pg_temp.alta(b, 'd-' || nivel || '@prueba25.test', nivel), m_dueno);
    perform pg_temp.c('R1.3 barbería: Gerencia da ' || nivel, case when nivel = 'reception' then 'ok' else 'forbidden' end,
      pg_temp.alta(b, 'g-' || nivel || '@prueba25.test', nivel), m_geren);
    perform pg_temp.c('R1.3 barbería: Recepción da ' || nivel, 'forbidden', pg_temp.alta(b, 'r-' || nivel || '@prueba25.test', nivel), m_recep);
  end loop;

  -- ===================================================================================
  -- R2.1: en los estudios, Completa y Básica, los tres niveles dan Maestro
  foreach neg in array array[e, eb] loop
    caso := case when neg = e then 'estudio Completa: ' else 'estudio Básica: ' end;
    foreach quien in array array[m_dueno, m_geren, m_recep] loop
      perform pg_temp.c('R2.1 ' || caso || quien || ' da Maestro con ficha nueva', 'ok',
        pg_temp.alta(neg, 'nuevo-' || quien, 'teacher', 'Nuevo de ' || quien, 'Pole'), quien);
      perform pg_temp.v('R2.1 ' || caso || quien || ' … quedó ligado a su ficha nueva',
        exists (select 1 from public.admins a join public.professionals p on p.id = a.professional_id
                where a.business_id = neg and a.email = 'nuevo-' || quien and a.role = 'teacher' and p.name = 'Nuevo de ' || quien and p.business_id = neg));
      insert into public.professionals (business_id, name) values (neg, 'Ya estaba') returning id into f;
      perform pg_temp.c('R2.1 ' || caso || quien || ' da Maestro con una ficha que ya existe', 'ok',
        pg_temp.alta(neg, 'ligado-' || quien, 'teacher', null, null, f), quien);
      perform pg_temp.v('R2.1 ' || caso || quien || ' … quedó ligado a esa ficha',
        exists (select 1 from public.admins where business_id = neg and email = 'ligado-' || quien and professional_id = f));
    end loop;
  end loop;

  -- ===================================================================================
  -- R2.2: en el estudio, los mismos errores que hoy
  insert into public.professionals (business_id, name) values (e, 'Libre') returning id into f_libre;
  select professional_id into f from public.admins where business_id = e and email = m_maestro;
  perform pg_temp.c('R2.2 correo mal escrito', 'invalid_email', pg_temp.alta(e, 'sin-arroba', 'teacher', 'X'), m_dueno);
  perform pg_temp.c('R2.2 correo repetido', 'already_admin', pg_temp.alta(e, m_maestro, 'teacher', 'X'), m_dueno);
  perform pg_temp.c('R2.2 nombre vacío', 'invalid_name', pg_temp.alta(e, 'x1@prueba25.test', 'teacher', '  '), m_dueno);
  perform pg_temp.c('R2.2 nombre de 81 letras', 'invalid_name', pg_temp.alta(e, 'x2@prueba25.test', 'teacher', repeat('a', 81)), m_dueno);
  perform pg_temp.c('R2.2 disciplina de 61 letras', 'invalid_title', pg_temp.alta(e, 'x3@prueba25.test', 'teacher', 'X', repeat('a', 61)), m_dueno);
  perform pg_temp.c('R2.2 ficha que ya tiene maestro', 'professional_taken', pg_temp.alta(e, 'x4@prueba25.test', 'teacher', null, null, f), m_dueno);
  perform pg_temp.c('R2.2 ficha de otro negocio', 'invalid_professional', pg_temp.alta(e, 'x5@prueba25.test', 'teacher', null, null, f_ajena), m_dueno);
  perform pg_temp.c('R2.2 nivel inventado', 'invalid_role', pg_temp.alta(e, 'x6@prueba25.test', 'jefe'), m_dueno);
  insert into public.admins (business_id, email, role)
    select e, 'lleno' || g || '@prueba25.test', 'reception'
    from generate_series(1, 30 - (select count(*)::int from public.admins where business_id = e)) g;
  perform pg_temp.c('R2.2 máximo de 30 accesos', 'limit_reached', pg_temp.alta(e, 'x7@prueba25.test', 'teacher', null, null, f_libre), m_dueno);

  -- ===================================================================================
  -- R3.1: un estudio con Maestros cambia de giro; Dueño y Gerencia los ven y los quitan
  perform pg_temp.c('R3.1 antes de cambiar de giro se da Maestro (1)', 'ok', pg_temp.alta(cambia, 'viejo1@prueba25.test', 'teacher', 'Viejo 1'), m_dueno);
  perform pg_temp.c('R3.1 antes de cambiar de giro se da Maestro (2)', 'ok', pg_temp.alta(cambia, 'viejo2@prueba25.test', 'teacher', 'Viejo 2'), m_dueno);
  update public.businesses set category = 'barberia' where id = cambia;
  perform pg_temp.c('R1.1 un negocio que dejó de ser estudio ya no da Maestro', 'invalid_role', pg_temp.alta(cambia, 'tarde@prueba25.test', 'teacher', 'Tarde'), m_dueno);
  foreach quien in array array[m_dueno, m_geren] loop
    perform pg_temp.c('R3.1 ' || quien || ' ve a los dos Maestros', 'filas:2',
      format('select count(*) from jsonb_array_elements(public.list_business_admins(%L)) x where x ->> %L = %L and x ->> %L like %L', cambia, 'role', 'teacher', 'email', 'viejo%'), quien);
  end loop;
  perform pg_temp.c('R3.1 Dueño quita a un Maestro', 'ok', format('select public.remove_business_admin(%L, %L, true)', cambia, 'viejo1@prueba25.test'), m_dueno);
  perform pg_temp.c('R3.1 Gerencia quita al otro', 'ok', format('select public.remove_business_admin(%L, %L, false)', cambia, 'viejo2@prueba25.test'), m_geren);
  perform pg_temp.v('R3.1 … ya no queda ninguno de los dos',
    not exists (select 1 from public.admins where business_id = cambia and email in ('viejo1@prueba25.test', 'viejo2@prueba25.test')));

  -- ===================================================================================
  -- R4.1: sin permiso no se agrega a nadie, sin importar el giro
  foreach neg in array array[eb, b] loop
    caso := case when neg = eb then 'estudio: ' else 'barbería: ' end;
    foreach nivel in array array['teacher', 'reception'] loop
      perform pg_temp.c('R4.1 ' || caso || 'sin sesión pide ' || nivel, 'rls', pg_temp.alta(neg, 'y1@prueba25.test', nivel, 'X'), 'anon');
      perform pg_temp.c('R4.1 ' || caso || 'el Dueño de otro negocio pide ' || nivel, 'forbidden', pg_temp.alta(neg, 'y2@prueba25.test', nivel, 'X'), m_otro);
    end loop;
  end loop;
  foreach neg in array array[e, b] loop
    caso := case when neg = e then 'estudio: ' else 'barbería: ' end;
    foreach nivel in array array['teacher', 'reception'] loop
      perform pg_temp.c('R4.1 ' || caso || 'un Maestro pide ' || nivel, 'forbidden', pg_temp.alta(neg, 'y3@prueba25.test', nivel, 'X'), m_maestro);
    end loop;
  end loop;

  -- ===================================================================================
  -- Error a propósito: revierte todo lo de arriba y muestra el resultado
  select count(*), count(*) filter (where fallo = ''), coalesce(string_agg(nombre || ': ' || fallo, ' | ' order by n) filter (where fallo <> ''), 'ninguno')
  into v_total, v_bien, v_fallos
  from pg_temp.res;
  raise exception 'RESULTADO: % casos bien de %. Fallos: %', v_bien, v_total, v_fallos;
end
$prueba$;
