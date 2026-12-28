-- Respaldo de create_booking antes del bloque 37-una-persona-a-la-vez, leído con pg_get_functiondef en la base
-- el 27 dic 2026, antes de aplicar la migración una_persona_a_la_vez_37.
-- md5 de la definición: create_booking 5c641e1765151a071b26c394596d9a2d
-- Para volver atrás: correr este archivo completo. Regresa create_booking a su texto de antes (create or replace,
-- sin drop: los permisos, security definer y search_path se quedan igual). Spec: .kiro/specs/37-una-persona-a-la-vez/

CREATE OR REPLACE FUNCTION public.create_booking(p_business uuid, p_name text, p_phone text, p_service_ids uuid[], p_date date, p_time_slot text, p_location uuid DEFAULT NULL::uuid, p_waiver boolean DEFAULT false, p_professional uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid;
  v_digits text;
  v_start integer;
  v_end integer;
  v_price integer;
  v_duration integer;
  v_services jsonb;
  v_found integer;
  v_with_cap integer;
  v_requested integer;
  v_set public.settings%rowtype;
  v_loc public.locations%rowtype;
  v_location uuid;
  v_nloc integer;
  v_pro public.professionals%rowtype;
  v_npro integer;
  v_work_start text;
  v_work_end text;
  v_break_start text;
  v_break_end text;
  v_off integer[];
  v_capacity integer;
  v_active integer;
  v_svc record;
  -- 22: clase con horario fijo
  v_clase_fija boolean := false;
  v_ct public.class_times%rowtype;
  v_ct_service uuid;
  v_ct_ok boolean;
  v_ct_location uuid;
  v_ct_capacity integer;
  v_ct_taken integer;
begin
  if not exists (select 1 from public.businesses where id = p_business and active) then
    raise exception 'business_not_found';
  end if;

  if cardinality(coalesce(p_service_ids, '{}'::uuid[])) > 20 then
    raise exception 'invalid_services';
  end if;

  -- Freno anti-abuso: maximo 40 citas nuevas por negocio cada 10 minutos
  if (select count(*) from public.bookings b0 where b0.business_id = p_business and b0.created_at > now() - interval '10 minutes') >= 40 then
    raise exception 'rate_limited';
  end if;

  -- Datos básicos
  if p_name is null or length(trim(p_name)) = 0 or length(p_name) > 120 then
    raise exception 'invalid_name';
  end if;

  v_digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(v_digits) < 10 or length(v_digits) > 15 then
    raise exception 'invalid_phone';
  end if;

  if p_time_slot is null or p_time_slot !~ '^[0-2][0-9]:[0-5][0-9]$' then
    raise exception 'invalid_time';
  end if;

  if p_date is null or p_date < (now() at time zone 'America/Mexico_City')::date then
    raise exception 'past_date';
  end if;

  select * into v_set from public.settings where business_id = p_business;

  -- Deslinde: si el negocio lo pide, el cliente tiene que haberlo aceptado
  if coalesce(v_set.waiver_enabled, false) and not coalesce(p_waiver, false) then
    raise exception 'waiver_required';
  end if;

  -- Sucursal: con varias sucursales hay que elegir una; con una sola se usa esa; sin sucursales, el negocio es un solo lugar
  select count(*) into v_nloc from public.locations where business_id = p_business and active;

  if p_location is not null then
    select * into v_loc from public.locations where id = p_location and business_id = p_business and active;
    if not found then
      raise exception 'invalid_location';
    end if;
    v_location := v_loc.id;
  elsif v_nloc = 1 then
    select * into v_loc from public.locations where business_id = p_business and active;
    v_location := v_loc.id;
  elsif v_nloc > 1 then
    raise exception 'location_required';
  end if;

  -- 22: clase con horario fijo. Si el servicio elegido tiene clases fijas, solo se aparta a sus horas y con su maestro.
  -- Va antes de las revisiones de profesional, porque la página manda p_professional vacío en clases fijas.
  if exists (
    select 1 from public.class_times ct0
    where ct0.business_id = p_business and ct0.service_id = any(p_service_ids)
  ) then
    -- Una clase con horario fijo se aparta sola, sin otros servicios
    if (select count(distinct x) from unnest(p_service_ids) as x) <> 1 then
      raise exception 'class_alone';
    end if;
    v_ct_service := p_service_ids[1];

    -- Primer paso: bloquear la fila de la clase fija (un cambio de maestro o una cancelación al mismo tiempo espera, o esta cita espera)
    select ct.* into v_ct
    from public.class_times ct
    where ct.business_id = p_business
      and ct.service_id = v_ct_service
      and ct.weekday = extract(dow from p_date)::integer
      and ct.time_slot = p_time_slot
    for share;
    if not found then
      raise exception 'not_a_class_time';
    end if;

    -- Segundo paso, en otra consulta (ve lo que se guardó mientras esperaba): lugares, sucursal efectiva, fecha cancelada y maestro activo
    select l.ok, l.location_id, s.capacity into v_ct_ok, v_ct_location, v_ct_capacity
    from public.services s
    cross join lateral public.class_location(p_business, s.location_id) l
    where s.id = v_ct.service_id and s.business_id = p_business;
    if not coalesce(v_ct_ok, false)
       or v_ct_capacity is null
       or v_location is distinct from v_ct_location
       or exists (
         select 1 from public.class_cancellations x
         where x.class_time_id = v_ct.id and x.class_date = p_date
       )
       or not exists (
         select 1 from public.professionals t
         where t.id = v_ct.professional_id and t.business_id = p_business and t.active
           and (t.location_id is null or t.location_id is not distinct from v_ct_location)
       ) then
      raise exception 'not_a_class_time';
    end if;

    -- Una clase fija de hoy cuya hora ya llegó no se aparta (R5.12)
    if not public.class_is_upcoming(p_date, p_time_slot) then
      raise exception 'past_time';
    end if;

    -- La cita es con el maestro de la clase fija, sin importar el que traiga el pedido (R6.3)
    p_professional := v_ct.professional_id;
    v_clase_fija := true;
  end if;

  -- Profesional: si el negocio tiene profesionales en esta sucursal hay que elegir uno (de esa sucursal o de todas)
  select count(*) into v_npro
  from public.professionals p
  where p.business_id = p_business and p.active
    and (p.location_id is null or p.location_id is not distinct from v_location);

  if p_professional is not null then
    select * into v_pro
    from public.professionals p
    where p.id = p_professional and p.business_id = p_business and p.active
      and (p.location_id is null or p.location_id is not distinct from v_location);
    if not found then
      raise exception 'invalid_professional';
    end if;
  elsif v_npro > 0 then
    raise exception 'professional_required';
  end if;

  -- Servicios: deben ser de ESTE negocio (y de todas las sucursales o de la elegida).
  -- El precio y la duración se calculan aquí, no los manda el cliente
  select
    count(*),
    count(*) filter (where s.capacity is not null),
    coalesce(sum(s.price), 0),
    coalesce(sum(s.duration_minutes), 0),
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'title', s.title,
          'price', s.price,
          'durationMinutes', s.duration_minutes,
          'description', s.description,
          'professionalId', s.professional_id,
          'whatsapp', s.whatsapp
        ) order by s.sort_order, s.created_at
      ),
      '[]'::jsonb
    )
  into v_found, v_with_cap, v_price, v_duration, v_services
  from public.services s
  where s.business_id = p_business
    and s.id = any(p_service_ids)
    and (s.location_id is null or s.location_id = v_location);

  select count(distinct x) into v_requested from unnest(coalesce(p_service_ids, '{}'::uuid[])) as x;

  if v_duration <= 0 or v_found <> v_requested then
    raise exception 'invalid_services';
  end if;

  if not v_clase_fija then -- 22: salto
  -- La clase tiene un maestro fijo: la cita tiene que ser con él
  if v_pro.id is not null and exists (
    select 1
    from public.services s
    join public.professionals t on t.id = s.professional_id
    where s.business_id = p_business
      and s.id = any(p_service_ids)
      and s.professional_id <> v_pro.id
      and t.active
      and (t.location_id is null or t.location_id is not distinct from v_location)
  ) then
    raise exception 'invalid_professional';
  end if;

  -- Horario, días de descanso y cupo: lo del profesional si lo tiene; si no, lo de la sucursal; si no, lo del negocio
  v_work_start := coalesce(v_pro.work_start, v_loc.work_start, v_set.work_start);
  v_work_end := coalesce(v_pro.work_end, v_loc.work_end, v_set.work_end);
  if v_pro.work_start is not null then
    -- si el profesional define su horario, también define su descanso (puede ser "sin descanso")
    v_break_start := v_pro.break_start;
    v_break_end := v_pro.break_end;
  elsif v_loc.work_start is not null then
    v_break_start := v_loc.break_start;
    v_break_end := v_loc.break_end;
  else
    v_break_start := v_set.break_start;
    v_break_end := v_set.break_end;
  end if;
  v_off := coalesce(v_pro.off_days, v_loc.off_days, v_set.off_days);
  -- un profesional atiende a una persona a la vez
  v_capacity := case when v_pro.id is not null then 1 else coalesce(v_loc.capacity, v_set.capacity, 1) end;

  if v_off is not null and extract(dow from p_date)::integer = any(v_off) then
    raise exception 'day_off';
  end if;

  end if; -- 22: fin del salto

  v_start := split_part(p_time_slot, ':', 1)::integer * 60 + split_part(p_time_slot, ':', 2)::integer;
  v_end := v_start + v_duration;

  if not v_clase_fija then -- 22: salto
  if v_work_start is not null and v_work_end is not null then
    if v_start < (split_part(v_work_start, ':', 1)::integer * 60 + split_part(v_work_start, ':', 2)::integer)
       or v_start >= (split_part(v_work_end, ':', 1)::integer * 60 + split_part(v_work_end, ':', 2)::integer) then
      raise exception 'invalid_time';
    end if;
  end if;

  if v_break_start is not null and v_break_end is not null then
    if v_start >= (split_part(v_break_start, ':', 1)::integer * 60 + split_part(v_break_start, ':', 2)::integer)
       and v_start < (split_part(v_break_end, ':', 1)::integer * 60 + split_part(v_break_end, ':', 2)::integer) then
      raise exception 'invalid_time';
    end if;
  end if;


  -- 22: una cita libre con maestro no se cruza con una clase fija de ese maestro esa fecha, salvo que esté cancelada (R5.7)
  if v_pro.id is not null and exists (
    select 1
    from public.class_times ct
    join public.services cs on cs.id = ct.service_id
    where ct.business_id = p_business
      and ct.professional_id = v_pro.id
      and ct.weekday = extract(dow from p_date)::integer
      and public.class_slot_minutes(ct.time_slot) < v_end
      and public.class_slot_minutes(ct.time_slot) + cs.duration_minutes > v_start
      and not exists (
        select 1 from public.class_cancellations x
        where x.class_time_id = ct.id and x.class_date = p_date
      )
  ) then
    raise exception 'slot_taken';
  end if;
  end if; -- 22: fin del salto

  -- Límite de citas próximas por celular en este negocio (un candado por celular para que dos reservas a la vez no lo rebasen)
  perform pg_advisory_xact_lock(hashtext('phone:' || p_business::text || ':' || right(v_digits, 10)));

  select count(*) into v_active
  from public.bookings b
  where b.business_id = p_business
    and right(regexp_replace(b.customer_phone, '\D', '', 'g'), 10) = right(v_digits, 10)
    and b.booking_date >= (now() at time zone 'America/Mexico_City')::date;

  if v_active >= coalesce(v_set.max_bookings_per_phone, 3) then
    raise exception 'too_many_bookings';
  end if;

  -- Una cita a la vez por día y sucursal, para que dos personas no se queden con el último lugar
  perform pg_advisory_xact_lock(hashtext('bookings:' || p_business::text || ':' || p_date::text || ':' || coalesce(v_location::text, '')));
  -- y una a la vez por día y profesional (puede trabajar en varias sucursales)
  if v_pro.id is not null then
    perform pg_advisory_xact_lock(hashtext('pro:' || v_pro.id::text || ':' || p_date::text));
  end if;

  -- Cupo general: se revisa el momento de inicio y el inicio de cada cita que empieza durante esta;
  -- si en alguno ya están todos los lugares ocupados, el horario no está disponible.
  -- No aplica cuando todos los servicios de la cita son clases con sus propios lugares.
  if v_with_cap < v_found and exists (
    select 1
    from (
      select v_start as t
      union
      select (split_part(b.time_slot, ':', 1)::integer * 60 + split_part(b.time_slot, ':', 2)::integer)
      from public.bookings b
      where b.business_id = p_business
        and b.booking_date = p_date
        and (case when v_pro.id is not null then b.professional_id = v_pro.id else b.location_id is not distinct from v_location end)
        and (split_part(b.time_slot, ':', 1)::integer * 60 + split_part(b.time_slot, ':', 2)::integer) > v_start
        and (split_part(b.time_slot, ':', 1)::integer * 60 + split_part(b.time_slot, ':', 2)::integer) < v_end
    ) pts
    where (
      select count(*)
      from public.bookings b2
      where b2.business_id = p_business
        and b2.booking_date = p_date
        and (case when v_pro.id is not null then b2.professional_id = v_pro.id else b2.location_id is not distinct from v_location end)
        and (split_part(b2.time_slot, ':', 1)::integer * 60 + split_part(b2.time_slot, ':', 2)::integer) <= pts.t
        and (split_part(b2.time_slot, ':', 1)::integer * 60 + split_part(b2.time_slot, ':', 2)::integer + b2.total_duration) > pts.t
    ) >= v_capacity
  ) then
    raise exception 'slot_taken';
  end if;

  if not v_clase_fija then -- 22: salto
  -- Cupo por clase: cada servicio con "lugares" cuenta solo las citas de ese mismo servicio
  for v_svc in
    select s.id, s.capacity
    from public.services s
    where s.business_id = p_business
      and s.id = any(p_service_ids)
      and s.capacity is not null
  loop
    if exists (
      select 1
      from (
        select v_start as t
        union
        select (split_part(b.time_slot, ':', 1)::integer * 60 + split_part(b.time_slot, ':', 2)::integer)
        from public.bookings b
        where b.business_id = p_business
          and b.booking_date = p_date
          and (case when v_pro.id is not null then b.professional_id = v_pro.id else b.location_id is not distinct from v_location end)
          and b.services @> jsonb_build_array(jsonb_build_object('id', v_svc.id))
          and (split_part(b.time_slot, ':', 1)::integer * 60 + split_part(b.time_slot, ':', 2)::integer) > v_start
          and (split_part(b.time_slot, ':', 1)::integer * 60 + split_part(b.time_slot, ':', 2)::integer) < v_end
      ) pts
      where (
        select count(*)
        from public.bookings b2
        where b2.business_id = p_business
          and b2.booking_date = p_date
          and (case when v_pro.id is not null then b2.professional_id = v_pro.id else b2.location_id is not distinct from v_location end)
          and b2.services @> jsonb_build_array(jsonb_build_object('id', v_svc.id))
          and (split_part(b2.time_slot, ':', 1)::integer * 60 + split_part(b2.time_slot, ':', 2)::integer) <= pts.t
          and (split_part(b2.time_slot, ':', 1)::integer * 60 + split_part(b2.time_slot, ':', 2)::integer + b2.total_duration) > pts.t
      ) >= v_svc.capacity
    ) then
      raise exception 'slot_taken';
    end if;
  end loop;
  end if; -- 22: fin del salto

  -- 22: cupo de la clase fija (R5.2): todas las citas del negocio con esa clase, esa fecha y esa hora, sin importar el maestro
  -- ni la sucursal. Un candado por clase, fecha y hora, siempre después de "bookings:" y "pro:".
  if v_clase_fija then
    perform pg_advisory_xact_lock(hashtext('class:' || v_ct_service::text || ':' || p_date::text || ':' || p_time_slot));
    select count(*) into v_ct_taken
    from public.bookings b
    where b.business_id = p_business
      and b.booking_date = p_date
      and b.time_slot = p_time_slot
      and b.services @> jsonb_build_array(jsonb_build_object('id', v_ct_service));
    if v_ct_taken >= v_ct_capacity then
      raise exception 'slot_taken';
    end if;
  end if;

  insert into public.bookings (
    business_id, customer_name, customer_phone, services, total_price, total_duration, booking_date, time_slot,
    location_id, waiver_accepted_at, professional_id
  ) values (
    p_business, trim(p_name), trim(p_phone), v_services, v_price, v_duration, p_date, p_time_slot,
    v_location,
    case when coalesce(v_set.waiver_enabled, false) then now() else null end,
    v_pro.id
  )
  returning id into v_id;

  return v_id;
end;
$function$
;
