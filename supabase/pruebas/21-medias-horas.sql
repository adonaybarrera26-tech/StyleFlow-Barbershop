-- Comprobación de las reglas de horas en la base. Spec: .kiro/specs/21-medias-horas/ (R2.2, R3.2, R3.3, R3.4)
--
-- Se corre en Supabase (editor de SQL) después de aplicar el bloque "21-medias-horas" de schema.sql.
-- No deja nada guardado: todo va dentro de un bloque que al final lanza un error a propósito, y ese error
-- revierte todos los cambios. El resultado viene en el mensaje de ese error:
--   "RESULTADO: N casos bien de N. Fallos: ninguno"
-- Usa solo negocios demo: demo-pole (tiene sucursales) y demo-barberia (tiene equipo).
--
-- Cada caso dice qué regla lo debe rechazar ('ok' = se debe aceptar). Cada uno corre en su propio sub-bloque
-- que atrapa solo check_violation (23514) y compara el nombre de la regla que lo rechazó: si lo rechaza otra
-- regla, cuenta como fallo. Por eso los casos de formato cumplen el orden y los de orden cumplen el formato.

do $$
declare
  v_pole uuid := (select id from public.businesses where slug = 'demo-pole');
  v_barberia uuid := (select id from public.businesses where slug = 'demo-barberia');
  v_loc uuid;
  v_pro uuid;
  v_casos text[];
  v_caso text[];
  v_regla text;
  v_bien int := 0;
  v_fallos text := '';
begin
  if v_pole is null or v_barberia is null then
    raise exception 'Faltan los negocios demo-pole o demo-barberia';
  end if;
  v_loc := (select id from public.locations where business_id = v_pole order by sort_order limit 1);
  v_pro := (select id from public.professionals where business_id = v_barberia order by sort_order limit 1);
  if v_loc is null or v_pro is null then
    raise exception 'Faltan la sucursal de demo-pole o el profesional de demo-barberia';
  end if;

  -- [regla esperada, nombre del caso, cambio]
  v_casos := array[
    -- R3.2 settings: formato (el orden sí se cumple)
    ['settings_times_format', 'settings cierre 24:00', format('update public.settings set work_start = %L, work_end = %L, break_start = null, break_end = null where business_id = %L', '09:00', '24:00', v_pole)],
    ['settings_times_format', 'settings cierre 25:00', format('update public.settings set work_start = %L, work_end = %L, break_start = null, break_end = null where business_id = %L', '09:00', '25:00', v_pole)],
    ['settings_times_format', 'settings cierre 9:3', format('update public.settings set work_start = %L, work_end = %L, break_start = null, break_end = null where business_id = %L', '09:00', '9:3', v_pole)],
    ['settings_times_format', 'settings descanso desde texto vacío', format('update public.settings set work_start = %L, work_end = %L, break_start = %L, break_end = %L where business_id = %L', '09:00', '20:00', '', '15:00', v_pole)],
    ['settings_times_format', 'settings descanso hasta 25:00', format('update public.settings set work_start = %L, work_end = %L, break_start = %L, break_end = %L where business_id = %L', '09:00', '20:00', '14:00', '25:00', v_pole)],
    -- R3.3 settings: orden (el formato sí se cumple)
    ['settings_times_order', 'settings cierre antes de apertura', format('update public.settings set work_start = %L, work_end = %L, break_start = null, break_end = null where business_id = %L', '20:00', '09:00', v_pole)],
    ['settings_times_order', 'settings cierre igual a apertura', format('update public.settings set work_start = %L, work_end = %L, break_start = null, break_end = null where business_id = %L', '09:00', '09:00', v_pole)],
    ['settings_times_order', 'settings descanso a medias', format('update public.settings set work_start = %L, work_end = %L, break_start = %L, break_end = null where business_id = %L', '09:00', '20:00', '14:00', v_pole)],
    ['settings_times_order', 'settings descanso al revés', format('update public.settings set work_start = %L, work_end = %L, break_start = %L, break_end = %L where business_id = %L', '09:00', '20:00', '15:00', '14:00', v_pole)],
    -- R3.4 intervalo
    ['settings_slot_interval_check', 'settings intervalo 1', format('update public.settings set slot_interval = 1 where business_id = %L', v_pole)],
    ['locations_slot_interval_check', 'sucursal intervalo 241', format('update public.locations set slot_interval = 241 where id = %L', v_loc)],
    -- R3.2 sucursales: formato (pasan la regla vieja [0-2]..., cumplen el orden)
    ['locations_times_format', 'sucursal cierre 25:00', format('update public.locations set work_start = %L, work_end = %L, break_start = null, break_end = null where id = %L', '09:00', '25:00', v_loc)],
    ['locations_times_format', 'sucursal descanso hasta 24:00', format('update public.locations set work_start = %L, work_end = %L, break_start = %L, break_end = %L where id = %L', '09:00', '20:00', '13:00', '24:00', v_loc)],
    -- R3.3 sucursales: orden
    ['locations_times_order', 'sucursal horario a medias', format('update public.locations set work_start = %L, work_end = null, break_start = null, break_end = null where id = %L', '07:30', v_loc)],
    ['locations_times_order', 'sucursal cierre antes de apertura', format('update public.locations set work_start = %L, work_end = %L, break_start = null, break_end = null where id = %L', '21:00', '19:30', v_loc)],
    ['locations_times_order', 'sucursal descanso sin horario', format('update public.locations set work_start = null, work_end = null, break_start = %L, break_end = %L where id = %L', '14:00', '15:00', v_loc)],
    ['locations_times_order', 'sucursal descanso a medias', format('update public.locations set work_start = %L, work_end = %L, break_start = %L, break_end = null where id = %L', '09:00', '20:00', '14:00', v_loc)],
    ['locations_times_order', 'sucursal descanso al revés', format('update public.locations set work_start = %L, work_end = %L, break_start = %L, break_end = %L where id = %L', '09:00', '20:00', '15:00', '14:00', v_loc)],
    -- R3.2 equipo: formato (pasan la regla vieja [0-2]..., cumplen el orden)
    ['professionals_times_format', 'maestro salida 25:00', format('update public.professionals set work_start = %L, work_end = %L, break_start = null, break_end = null where id = %L', '19:30', '25:00', v_pro)],
    -- (el texto vacío aquí ya lo rechazaba la regla vieja professionals_break_start_check, así que se prueba 24:00)
    ['professionals_times_format', 'maestro descanso hasta 24:00', format('update public.professionals set work_start = %L, work_end = %L, break_start = %L, break_end = %L where id = %L', '09:00', '20:00', '13:00', '24:00', v_pro)],
    -- R3.3 equipo: orden
    ['professionals_times_order', 'maestro horario a medias', format('update public.professionals set work_start = %L, work_end = null, break_start = null, break_end = null where id = %L', '07:30', v_pro)],
    ['professionals_times_order', 'maestro salida antes de entrada', format('update public.professionals set work_start = %L, work_end = %L, break_start = null, break_end = null where id = %L', '21:00', '19:30', v_pro)],
    ['professionals_times_order', 'maestro descanso sin horario', format('update public.professionals set work_start = null, work_end = null, break_start = %L, break_end = %L where id = %L', '14:00', '15:00', v_pro)],
    ['professionals_times_order', 'maestro descanso a medias', format('update public.professionals set work_start = %L, work_end = %L, break_start = %L, break_end = null where id = %L', '19:30', '21:00', '20:00', v_pro)],
    ['professionals_times_order', 'maestro descanso al revés', format('update public.professionals set work_start = %L, work_end = %L, break_start = %L, break_end = %L where id = %L', '09:00', '20:00', '15:00', '14:00', v_pro)],
    -- Lo válido a la media hora sí se guarda
    ['ok', 'settings 7:30 a 9:00 p.m.', format('update public.settings set work_start = %L, work_end = %L, break_start = null, break_end = null where business_id = %L', '07:30', '21:00', v_pole)],
    ['ok', 'sucursal 7:30 con descanso 1:30 a 2:30', format('update public.locations set work_start = %L, work_end = %L, break_start = %L, break_end = %L where id = %L', '07:30', '20:30', '13:30', '14:30', v_loc)],
    ['ok', 'maestro 7:30 a 9:00 p.m.', format('update public.professionals set work_start = %L, work_end = %L, break_start = null, break_end = null where id = %L', '19:30', '21:00', v_pro)],
    ['ok', 'maestro sin horario propio', format('update public.professionals set work_start = null, work_end = null, break_start = null, break_end = null where id = %L', v_pro)]
  ];

  foreach v_caso slice 1 in array v_casos loop
    begin
      execute v_caso[3];
      if v_caso[1] = 'ok' then
        v_bien := v_bien + 1;
      else
        v_fallos := v_fallos || ' | ' || v_caso[2] || ': se aceptó';
      end if;
    exception when check_violation then
      get stacked diagnostics v_regla = constraint_name;
      if v_regla = v_caso[1] then
        v_bien := v_bien + 1;
      else
        v_fallos := v_fallos || ' | ' || v_caso[2] || ': lo rechazó ' || coalesce(v_regla, '?') || ' (se esperaba ' || v_caso[1] || ')';
      end if;
    end;
  end loop;

  -- R2.2: el aviso de Telegram escribe los minutos
  if public.format_slot_es('2026-12-21', '19:30') = 'Lunes 21 de diciembre, 7:30 p.m.' then
    v_bien := v_bien + 1;
  else
    v_fallos := v_fallos || ' | format_slot_es: ' || public.format_slot_es('2026-12-21', '19:30');
  end if;

  -- Error a propósito: revierte todo lo de arriba y muestra el resultado
  raise exception 'RESULTADO: % casos bien de %. Fallos: %', v_bien, array_length(v_casos, 1) + 1,
    coalesce(nullif(v_fallos, ''), 'ninguno');
end $$;
