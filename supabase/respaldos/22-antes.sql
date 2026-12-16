-- Respaldo de las cuatro funciones que parcha la sección 22 (clases fijas), leídas con pg_get_functiondef
-- en la base el 15 dic 2026, antes de aplicar la migración clases_fijas_22. md5 de cada definición:
--   create_booking 0ecb6bcf65e1323905be123211cfdb6a · reschedule_booking_core cbbeab449be76f0d64c6176ea8a7ddd8
--   reschedule_my_booking 07b78273f9494d282bb884ed7021c3ef · remove_business_admin baecbb82a98596c336747af9da036ec5
-- Para volver atrás: correr este archivo completo. Regresa las cuatro funciones a su texto de antes (create or replace,
-- sin drop: los permisos se quedan igual). Las tablas de clases fijas pueden quedarse vacías sin afectar a nadie.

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

  v_start := split_part(p_time_slot, ':', 1)::integer * 60 + split_part(p_time_slot, ':', 2)::integer;
  v_end := v_start + v_duration;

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

CREATE OR REPLACE FUNCTION public.reschedule_booking_core(p_business uuid, p_booking_id uuid, p_date date, p_time_slot text, p_professional uuid DEFAULT NULL::uuid, p_by text DEFAULT 'por el negocio'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_old public.bookings%rowtype;
  v_new uuid;
  v_pro uuid;
  v_name text;
  v_old_pro text;
  v_new_pro text;
  v_now timestamp := now() at time zone 'America/Mexico_City';
begin
  select * into v_old
  from public.bookings b
  where b.id = p_booking_id
    and b.business_id = p_business
    and b.booking_date >= v_now::date
  for update;

  if not found then
    raise exception 'booking_not_found';
  end if;

  if v_old.departure_id is not null then
    raise exception 'tour_reschedule';
  end if;

  if p_date is null or p_time_slot is null or p_time_slot !~ '^[0-2][0-9]:[0-5][0-9]$' then
    raise exception 'invalid_time';
  end if;

  if p_date = v_now::date
     and split_part(p_time_slot, ':', 1)::integer * 60 + split_part(p_time_slot, ':', 2)::integer
         <= extract(hour from v_now)::integer * 60 + extract(minute from v_now)::integer then
    raise exception 'past_time';
  end if;

  v_pro := coalesce(p_professional, v_old.professional_id);

  if v_old.booking_date = p_date and v_old.time_slot = p_time_slot
     and v_pro is not distinct from v_old.professional_id then
    raise exception 'same_slot';
  end if;

  perform set_config('app.skip_notify', '1', true);

  delete from public.bookings where id = v_old.id;

  v_new := public.create_booking(
    p_business,
    v_old.customer_name,
    v_old.customer_phone,
    coalesce(array(select (e ->> 'id')::uuid from jsonb_array_elements(v_old.services) e), '{}'::uuid[]),
    p_date,
    p_time_slot,
    v_old.location_id,
    true,
    v_pro
  );

  update public.bookings
  set folio = coalesce(v_old.folio, folio),
      waiver_accepted_at = v_old.waiver_accepted_at
  where id = v_new;

  perform set_config('app.skip_notify', '0', true);

  select name into v_name from public.businesses where id = p_business;
  select name into v_old_pro from public.professionals where id = v_old.professional_id;
  select name into v_new_pro from public.professionals where id = v_pro;

  perform public.send_telegram(
    p_business,
    E'🔁 Cita reagendada ' || coalesce(p_by, '') || E' · ' || coalesce(v_name, '') || E'\n' ||
    E'👤 ' || v_old.customer_name || E'\n' ||
    E'Antes: ' || public.format_slot_es(v_old.booking_date, v_old.time_slot) ||
      case when v_old_pro is not null and v_pro is distinct from v_old.professional_id then ' con ' || v_old_pro else '' end || E'\n' ||
    E'Ahora: ' || public.format_slot_es(p_date, p_time_slot) || E'\n' ||
    E'✂️ ' || coalesce((select string_agg(e ->> 'title', ', ') from jsonb_array_elements(v_old.services) e), '') || E'\n' ||
    coalesce(E'📍 ' || (select l.name from public.locations l where l.id = v_old.location_id) || E'\n', '') ||
    coalesce(E'🧑 Con ' || v_new_pro || E'\n', '') ||
    coalesce(E'🎟 Folio ' || v_old.folio || E'\n', '') ||
    E'📱 ' || v_old.customer_phone,
    array[v_old.professional_id, v_pro]
  );

  return v_new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.reschedule_my_booking(p_business uuid, p_booking_id uuid, p_phone text, p_date date, p_time_slot text, p_waiver boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_digits text;
  v_old public.bookings%rowtype;
  v_new uuid;
  v_name text;
begin
  v_digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(v_digits) < 10 or length(v_digits) > 15 then
    raise exception 'invalid_phone';
  end if;

  -- Hay negocios que no dejan reagendar al cliente (solo ellos mueven la cita desde su panel)
  if not coalesce((select b.allow_reschedule from public.businesses b where b.id = p_business), true) then
    raise exception 'reschedule_disabled';
  end if;

  select * into v_old
  from public.bookings b
  where b.id = p_booking_id
    and b.business_id = p_business
    and right(regexp_replace(b.customer_phone, '\D', '', 'g'), 10) = right(v_digits, 10)
    and b.booking_date >= (now() at time zone 'America/Mexico_City')::date
  for update;

  if not found then
    raise exception 'booking_not_found';
  end if;

  if v_old.booking_date = p_date and v_old.time_slot = p_time_slot then
    raise exception 'same_slot';
  end if;

  perform set_config('app.skip_notify', '1', true);

  delete from public.bookings where id = v_old.id;

  v_new := public.create_booking(
    p_business,
    v_old.customer_name,
    v_old.customer_phone,
    coalesce(array(select (e ->> 'id')::uuid from jsonb_array_elements(v_old.services) e), '{}'::uuid[]),
    p_date,
    p_time_slot,
    v_old.location_id,
    coalesce(p_waiver, false) or v_old.waiver_accepted_at is not null,
    v_old.professional_id
  );

  if v_old.folio is not null then
    update public.bookings set folio = v_old.folio where id = v_new;
  end if;

  perform set_config('app.skip_notify', '0', true);

  select name into v_name from public.businesses where id = p_business;

  perform public.send_telegram(
    p_business,
    E'🔁 Cita reagendada · ' || coalesce(v_name, '') || E'\n' ||
    E'👤 ' || v_old.customer_name || E'\n' ||
    E'Antes: ' || public.format_slot_es(v_old.booking_date, v_old.time_slot) || E'\n' ||
    E'Ahora: ' || public.format_slot_es(p_date, p_time_slot) || E'\n' ||
    E'✂️ ' || coalesce((select string_agg(e ->> 'title', ', ') from jsonb_array_elements(v_old.services) e), '') || E'\n' ||
    coalesce(E'📍 ' || (select l.name from public.locations l where l.id = v_old.location_id) || E'\n', '') ||
    coalesce(E'🧑 Con ' || (select pr.name from public.professionals pr where pr.id = v_old.professional_id) || E'\n', '') ||
    coalesce(E'🎟 Folio ' || v_old.folio || E'\n', '') ||
    E'📱 ' || v_old.customer_phone,
    array[v_old.professional_id]
  );

  return v_new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.remove_business_admin(p_business uuid, p_email text, p_delete_card boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_role text;
  v_old text;
  v_card uuid;
begin
  perform 1 from public.admins where business_id = p_business order by email for update;

  v_role := public.my_admin_role(p_business);
  if v_role is null or v_role = 'teacher' then
    raise exception 'forbidden';
  end if;
  if v_email = v_me then
    raise exception 'cannot_change_self';
  end if;

  select a.role, a.professional_id into v_old, v_card
  from public.admins a where a.business_id = p_business and lower(a.email) = v_email;
  if v_old is null then
    raise exception 'not_found';
  end if;
  if not public.can_grant_role(v_role, v_old) then
    raise exception 'forbidden';
  end if;

  delete from public.admins where business_id = p_business and lower(email) = v_email;
  if not exists (select 1 from public.admins where business_id = p_business and role = 'owner') then
    raise exception 'last_owner';
  end if;

  if p_delete_card and v_card is not null
     and not exists (select 1 from public.bookings b where b.professional_id = v_card) then
    delete from public.professionals where id = v_card and business_id = p_business;
  end if;
end;
$function$
;

