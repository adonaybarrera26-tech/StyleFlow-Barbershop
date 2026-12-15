-- Comprobación de las reglas de horas en la base. Spec: .kiro/specs/21-medias-horas/ (R2.2, R3.2, R3.3, R3.4)
--
-- Se corre en Supabase (editor de SQL) después de aplicar el bloque "21-medias-horas" de schema.sql.
-- No deja nada guardado: todo va dentro de un bloque que al final lanza un error a propósito, y ese error
-- revierte todos los cambios. El resultado viene en el mensaje de ese error:
--   "RESULTADO: N casos bien. Fallos: ninguno"
-- Usa solo negocios demo: demo-pole (tiene sucursales) y demo-barberia (tiene equipo).
-- Cada caso va en su propio sub-bloque que atrapa solo check_violation (23514): otro tipo de error
-- no cuenta como "rechazado" y detiene la prueba.

do $$
declare
  v_pole uuid := (select id from public.businesses where slug = 'demo-pole');
  v_barberia uuid := (select id from public.businesses where slug = 'demo-barberia');
  v_loc uuid;
  v_pro uuid;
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

  -- R3.2: horas inválidas en settings
  begin update public.settings set work_start = '24:00' where business_id = v_pole;
    v_fallos := v_fallos || ' | settings 24:00 aceptada'; exception when check_violation then v_bien := v_bien + 1; end;
  begin update public.settings set work_start = '25:00' where business_id = v_pole;
    v_fallos := v_fallos || ' | settings 25:00 aceptada'; exception when check_violation then v_bien := v_bien + 1; end;
  begin update public.settings set work_start = '7:3' where business_id = v_pole;
    v_fallos := v_fallos || ' | settings 7:3 aceptada'; exception when check_violation then v_bien := v_bien + 1; end;
  begin update public.settings set break_start = '', break_end = '' where business_id = v_pole;
    v_fallos := v_fallos || ' | settings descanso vacío aceptado'; exception when check_violation then v_bien := v_bien + 1; end;

  -- R3.3: orden y descanso en settings
  begin update public.settings set work_start = '20:00', work_end = '09:00' where business_id = v_pole;
    v_fallos := v_fallos || ' | settings cierre antes de apertura aceptado'; exception when check_violation then v_bien := v_bien + 1; end;
  begin update public.settings set work_start = '09:00', work_end = '09:00' where business_id = v_pole;
    v_fallos := v_fallos || ' | settings cierre igual a apertura aceptado'; exception when check_violation then v_bien := v_bien + 1; end;
  begin update public.settings set break_start = '14:00', break_end = null where business_id = v_pole;
    v_fallos := v_fallos || ' | settings descanso a medias aceptado'; exception when check_violation then v_bien := v_bien + 1; end;
  begin update public.settings set break_start = '15:00', break_end = '14:00' where business_id = v_pole;
    v_fallos := v_fallos || ' | settings descanso al revés aceptado'; exception when check_violation then v_bien := v_bien + 1; end;

  -- R3.4: intervalo fuera de 5 a 240
  begin update public.settings set slot_interval = 1 where business_id = v_pole;
    v_fallos := v_fallos || ' | settings intervalo 1 aceptado'; exception when check_violation then v_bien := v_bien + 1; end;
  begin update public.locations set slot_interval = 241 where id = v_loc;
    v_fallos := v_fallos || ' | sucursal intervalo 241 aceptado'; exception when check_violation then v_bien := v_bien + 1; end;

  -- R3.2 y R3.3 en sucursales
  begin update public.locations set work_start = '25:00', work_end = '26:00' where id = v_loc;
    v_fallos := v_fallos || ' | sucursal 25:00 aceptada'; exception when check_violation then v_bien := v_bien + 1; end;
  begin update public.locations set work_start = '07:30', work_end = null where id = v_loc;
    v_fallos := v_fallos || ' | sucursal horario a medias aceptado'; exception when check_violation then v_bien := v_bien + 1; end;
  begin update public.locations set work_start = '21:00', work_end = '19:30' where id = v_loc;
    v_fallos := v_fallos || ' | sucursal cierre antes de apertura aceptado'; exception when check_violation then v_bien := v_bien + 1; end;
  begin update public.locations set work_start = null, work_end = null, break_start = '14:00', break_end = '15:00' where id = v_loc;
    v_fallos := v_fallos || ' | sucursal descanso sin horario aceptado'; exception when check_violation then v_bien := v_bien + 1; end;

  -- R3.2 y R3.3 en el equipo
  begin update public.professionals set work_start = '07:30', work_end = '' where id = v_pro;
    v_fallos := v_fallos || ' | maestro salida vacía aceptada'; exception when check_violation then v_bien := v_bien + 1; end;
  begin update public.professionals set work_start = '19:30', work_end = '25:00' where id = v_pro;
    v_fallos := v_fallos || ' | maestro 25:00 aceptada'; exception when check_violation then v_bien := v_bien + 1; end;
  begin update public.professionals set work_start = '19:30', work_end = '21:00', break_start = '20:00', break_end = null where id = v_pro;
    v_fallos := v_fallos || ' | maestro descanso a medias aceptado'; exception when check_violation then v_bien := v_bien + 1; end;

  -- Lo válido a la media hora sí se guarda (si falla, el error no es check_violation esperado: se anota)
  begin update public.settings set work_start = '07:30', work_end = '21:00', break_start = null, break_end = null where business_id = v_pole;
    v_bien := v_bien + 1; exception when check_violation then v_fallos := v_fallos || ' | settings 07:30 rechazada'; end;
  begin update public.locations set work_start = '07:30', work_end = '20:30', break_start = '13:30', break_end = '14:30' where id = v_loc;
    v_bien := v_bien + 1; exception when check_violation then v_fallos := v_fallos || ' | sucursal 07:30 rechazada'; end;
  begin update public.professionals set work_start = '19:30', work_end = '21:00', break_start = null, break_end = null where id = v_pro;
    v_bien := v_bien + 1; exception when check_violation then v_fallos := v_fallos || ' | maestro 19:30 rechazada'; end;
  begin update public.professionals set work_start = null, work_end = null, break_start = null, break_end = null where id = v_pro;
    v_bien := v_bien + 1; exception when check_violation then v_fallos := v_fallos || ' | maestro sin horario propio rechazado'; end;

  -- R2.2: el aviso de Telegram escribe los minutos
  if public.format_slot_es('2026-12-21', '19:30') = 'Lunes 21 de diciembre, 7:30 p.m.' then
    v_bien := v_bien + 1;
  else
    v_fallos := v_fallos || ' | format_slot_es: ' || public.format_slot_es('2026-12-21', '19:30');
  end if;

  -- Error a propósito: revierte todo lo de arriba y muestra el resultado
  raise exception 'RESULTADO: % casos bien. Fallos: %', v_bien, coalesce(nullif(v_fallos, ''), 'ninguno');
end $$;
