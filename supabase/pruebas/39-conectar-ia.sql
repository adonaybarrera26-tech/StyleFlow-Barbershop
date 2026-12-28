-- Comprobación de la puerta que rechaza los pases de IA. Spec: .kiro/specs/39-conectar-ia/
--
-- Se corre en Supabase (editor de SQL o conector) después de aplicar el bloque "39-conectar-ia, puerta" de schema.sql.
-- No lee ni cambia datos de ningún negocio. Todo va en un bloque que al final lanza un error a propósito; el resultado
-- viene en el mensaje de ese error:
--   "RESULTADO: N casos bien de N. Fallos: ninguno"
do $prueba$
declare
  v_caso record;
  v_estado text;
  v_n integer := 0;
  v_bien integer := 0;
  v_fallos text := '';
begin
  for v_caso in
    select * from (values
      ('R1.1 pase de IA de una dueña',       'authenticated', '{"role":"authenticated","email":"a@ejemplo.mx","client_id":"9a8b7c6d-5e4f-3a2b-1c0d-9e8f7a6b5c4d"}', 'PT403'),
      ('R1.1 pase de IA con client_id vacío', 'authenticated', '{"role":"authenticated","client_id":""}', 'PT403'),
      ('R1.1 pase de IA con rol anon',        'anon',          '{"role":"anon","client_id":"x"}', 'PT403'),
      ('R1.2 sesión normal del panel',        'authenticated', '{"role":"authenticated","email":"a@ejemplo.mx"}', 'ok'),
      ('R1.2 client_id nulo',                 'authenticated', '{"role":"authenticated","client_id":null}', 'ok'),
      ('R1.2 client_id solo en user_metadata', 'authenticated', '{"role":"authenticated","user_metadata":{"client_id":"x"}}', 'ok'),
      ('R1.2 visitante con llave pública',    'anon',          '{"role":"anon"}', 'ok'),
      ('R1.2 sin datos de sesión',            'anon',          '', 'ok'),
      ('R1.2 llave de servicio',              'service_role',  '{"role":"service_role"}', 'ok')
    ) t(nombre, rol, claims, esperado)
  loop
    v_n := v_n + 1;
    begin
      perform set_config('request.jwt.claims', v_caso.claims, true);
      execute format('set local role %I', v_caso.rol);
      perform public.bloquear_pases_de_ia();
      v_estado := 'ok';
    exception when others then
      v_estado := sqlstate;
    end;
    reset role;
    if v_estado = v_caso.esperado then
      v_bien := v_bien + 1;
    else
      v_fallos := v_fallos || format(' [%s: esperaba %s, dio %s]', v_caso.nombre, v_caso.esperado, v_estado);
    end if;
  end loop;

  -- La puerta está encendida: el ajuste está en el rol con el que entra la API
  v_n := v_n + 1;
  -- para todas las bases, y esta base no tiene otro valor propio (que ganaría sobre el general)
  if (
    select count(*) filter (where s.setdatabase = 0 and c = 'pgrst.db_pre_request=public.bloquear_pases_de_ia') = 1
       and count(*) filter (where s.setdatabase <> 0) = 0
    from pg_db_role_setting s join pg_roles r on r.oid = s.setrole cross join unnest(s.setconfig) c
    where r.rolname = 'authenticator' and c like 'pgrst.db_pre_request=%'
      and s.setdatabase in (0, (select oid from pg_database where datname = current_database()))
  ) then
    v_bien := v_bien + 1;
  else
    v_fallos := v_fallos || ' [R1.1 la puerta no está encendida]';
  end if;

  raise exception 'RESULTADO: % casos bien de %. Fallos: %', v_bien, v_n, coalesce(nullif(v_fallos, ''), 'ninguno');
end;
$prueba$;
