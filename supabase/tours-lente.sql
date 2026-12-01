-- =====================================================================
-- MÉXICO A TRAVÉS DE UNA LENTE: recorridos nocturnos por la Ciudad de México (giro "tours")
-- =====================================================================
-- Pegar completo en Supabase > SQL Editor y ejecutar (se puede repetir: deja los tours, puntos de
-- encuentro y salidas como en este archivo; NO borra reservas reales).
--
--   app.balamlogic.com/mexico-a-traves-de-una-lente
--
-- Look "lente" (ciudad de noche y fotografía), botón ES / EN, seis recorridos con precio de adulto
-- y de niño, puntos de encuentro y salidas de diciembre de 2026.
--
-- Requiere haber ejecutado antes supabase/schema.sql (la versión con la sección 12, "Tours").
--
-- POR CONFIRMAR CON EL CLIENTE (están como ejemplo):
--   * Precio de todos los tours: solo "Noche de Leyendas y Fantasmas" tiene precio publicado ($200 adulto,
--     $150 niño de 7 a 15 años); los demás usan el mismo.
--   * Puntos de encuentro: solo el de "Noche de Leyendas y Fantasmas" (Casa de los Azulejos) está publicado.
--   * Las fechas, horas y cupos de diciembre son de ejemplo. Él las cambia en su panel, pestaña "Salidas".
--   * Los lugares que se visitan solo están capturados en "Noche de Leyendas y Fantasmas".

do $$
declare
  v_admin text := 'demo@balamlogic.com';   -- <-- correo con el que se entra al panel (luego, el del cliente)
  v_id uuid;
  v_azulejos uuid;
  v_tlatelolco uuid;
  v_coyoacan uuid;
  v_frufru uuid;
  v_santo_domingo uuid;
  v_catedral uuid;
  v_fantasmas uuid;
  v_centro uuid;
  v_tlate uuid;
  v_inquisicion uuid;
  v_teatro uuid;
  v_coyo uuid;
begin
  select id into v_id from public.businesses where slug = 'mexico-a-traves-de-una-lente';
  if v_id is null then
    v_id := public.create_business('mexico-a-traves-de-una-lente', 'México a través de una lente', 'tours', '5516900586', v_admin, 'Centro Histórico, Ciudad de México');
  end if;

  update public.businesses set
    name = 'México a través de una lente',
    category = 'tours',
    plan = 'completa',
    tagline = 'México no solo se visita: se descubre, se vive y se recuerda. Recorridos nocturnos llenos de leyendas, historia y secretos de la ciudad.',
    tagline_en = 'Mexico isn''t just visited: it''s discovered, lived and remembered. Night walking tours full of legends, history and the city''s secrets.',
    english = true,
    whatsapp_number = '525516900586',
    display_phone = '55 1690 0586',
    address = 'Centro Histórico, Ciudad de México',
    instagram_url = 'https://www.instagram.com/mexicoatravesdeunalente/',
    facebook_url = 'https://www.facebook.com/share/1CBiEaCioe/',
    tiktok_url = '',
    perks = array['Cronista caracterizado', 'Galería fotográfica del recorrido', 'Recorridos de 2 horas', 'Cupo limitado'],
    promotions = '[]'::jsonb,
    theme = '', brand_color = '', logo_url = 'demos/lente-angel.webp', active = true
  where id = v_id;

  -- Condiciones que el cliente acepta al reservar (ejemplo: él las ajusta en Configuración)
  update public.settings set
    max_bookings_per_phone = 3,
    waiver_enabled = true,
    waiver_text = 'Llego al punto de encuentro 10 minutos antes de la hora de salida; el recorrido no espera a quien llegue tarde. ' ||
      'El recorrido es a pie, de unas 2 horas, y los lugares se visitan por fuera. ' ||
      'Los menores de edad van acompañados por un adulto responsable. ' ||
      'El pago se acuerda por WhatsApp con el organizador; si no puedo asistir, cancelo mi reserva para liberar los lugares. ' ||
      'Acepto que el organizador tome fotos del grupo durante el recorrido para su galería y sus redes.'
  where business_id = v_id;

  -- ------------------------------------------------------------ Puntos de encuentro
  -- Se buscan por nombre para no duplicarlos al repetir el archivo
  select id into v_azulejos from public.locations where business_id = v_id and name = 'Casa de los Azulejos';
  if v_azulejos is null then
    insert into public.locations (business_id, name, address, sort_order) values
      (v_id, 'Casa de los Azulejos', 'Av. Francisco I. Madero 4, Centro Histórico, CDMX', 1) returning id into v_azulejos;
  end if;
  select id into v_catedral from public.locations where business_id = v_id and name = 'Catedral Metropolitana';
  if v_catedral is null then
    insert into public.locations (business_id, name, address, sort_order) values
      (v_id, 'Catedral Metropolitana', 'Plaza de la Constitución s/n (Zócalo), Centro Histórico, CDMX', 2) returning id into v_catedral;
  end if;
  select id into v_tlatelolco from public.locations where business_id = v_id and name = 'Plaza de las Tres Culturas';
  if v_tlatelolco is null then
    insert into public.locations (business_id, name, address, sort_order) values
      (v_id, 'Plaza de las Tres Culturas', 'Eje Central Lázaro Cárdenas s/n, Tlatelolco, CDMX', 3) returning id into v_tlatelolco;
  end if;
  select id into v_santo_domingo from public.locations where business_id = v_id and name = 'Plaza de Santo Domingo';
  if v_santo_domingo is null then
    insert into public.locations (business_id, name, address, sort_order) values
      (v_id, 'Plaza de Santo Domingo', 'República de Brasil s/n, Centro Histórico, CDMX', 4) returning id into v_santo_domingo;
  end if;
  select id into v_frufru from public.locations where business_id = v_id and name = 'Teatro Fru Fru';
  if v_frufru is null then
    insert into public.locations (business_id, name, address, sort_order) values
      (v_id, 'Teatro Fru Fru', 'Donceles 24, Centro Histórico, CDMX', 5) returning id into v_frufru;
  end if;
  select id into v_coyoacan from public.locations where business_id = v_id and name = 'Jardín Centenario, Coyoacán';
  if v_coyoacan is null then
    insert into public.locations (business_id, name, address, sort_order) values
      (v_id, 'Jardín Centenario, Coyoacán', 'Jardín Centenario, Coyoacán Centro, CDMX', 6) returning id into v_coyoacan;
  end if;

  -- ------------------------------------------------------------ Recorridos
  -- Los servicios de ejemplo que crea create_business (y los tours sin reservas) se reemplazan;
  -- los tours que ya tienen reservas se actualizan por nombre y se conservan.
  delete from public.services s
  where s.business_id = v_id
    and not exists (select 1 from public.bookings b where b.business_id = v_id and b.services @> jsonb_build_array(jsonb_build_object('id', s.id)));

  insert into public.services (business_id, title, title_en, price, child_price, child_label, duration_minutes, description, description_en, stops, location_id, sort_order)
  select v_id, x.title, x.title_en, 200, 150, '7 a 15 años', 120, x.descr, x.descr_en, x.stops, x.loc, x.n
  from (values
    ('Noche de Leyendas y Fantasmas', 'Night of Legends and Ghosts',
     'El recorrido número uno del Centro Histórico: de la Casa de los Azulejos al Templo Mayor, de noche, entre leyendas, lugares embrujados, datos históricos y los secretos que guardan sus calles. Los lugares se visitan por fuera.',
     'Our most popular tour: from the House of Tiles to the Templo Mayor, at night, through legends, haunted places, history and the secrets hidden in the streets of the Historic Center. Sites are seen from the outside.',
     array['Casa de los Azulejos', 'Callejón de la Condesa', 'Palacio Postal', 'Teatro Fru Fru', 'Antiguo hospital del Divino Salvador', 'Palacio de los Condes de Heras y Soto', 'Templo Mayor'],
     v_azulejos, 1),
    ('Noche de Leyendas en el Centro Histórico', 'Night of Legends in the Historic Center',
     'Plazas, templos y calles del corazón de la ciudad, contados de noche con los relatos que la capital ha guardado por siglos.',
     'Squares, churches and streets in the heart of the city, told at night through the stories the capital has kept for centuries.',
     '{}'::text[], v_catedral, 2),
    ('Noche de Leyendas en Tlatelolco', 'Night of Legends in Tlatelolco',
     'Un recorrido nocturno por las raíces prehispánicas de Tlatelolco y los misterios que siguen vivos en la Plaza de las Tres Culturas.',
     'A night walk through the pre-Hispanic roots of Tlatelolco and the mysteries still alive in the Square of the Three Cultures.',
     '{}'::text[], v_tlatelolco, 3),
    ('Leyendas de la Santa Inquisición', 'Legends of the Holy Inquisition',
     'Relatos y secretos del antiguo Tribunal del Santo Oficio en el Centro Histórico: juicios, castigos y las historias que dejaron.',
     'Stories and secrets of the old Holy Office tribunal in the Historic Center: trials, punishments and the tales they left behind.',
     '{}'::text[], v_santo_domingo, 4),
    ('Secretos y Leyendas del Teatro Fru Fru', 'Secrets and Legends of the Fru Fru Theater',
     'Una visita al Teatro Fru Fru y a las historias que guardan sus muros, en pleno Centro Histórico.',
     'A visit to the Fru Fru Theater and the stories kept within its walls, right in the Historic Center.',
     '{}'::text[], v_frufru, 5),
    ('Noche de Leyendas en Coyoacán', 'Night of Legends in Coyoacán',
     'Callejones, plazas y leyendas del antiguo pueblo de Coyoacán, recorridos de noche.',
     'Alleys, squares and legends of the old town of Coyoacán, explored at night.',
     '{}'::text[], v_coyoacan, 6)
  ) as x(title, title_en, descr, descr_en, stops, loc, n)
  where not exists (select 1 from public.services s where s.business_id = v_id and s.title = x.title);

  select id into v_fantasmas from public.services where business_id = v_id and title = 'Noche de Leyendas y Fantasmas';
  select id into v_centro from public.services where business_id = v_id and title = 'Noche de Leyendas en el Centro Histórico';
  select id into v_tlate from public.services where business_id = v_id and title = 'Noche de Leyendas en Tlatelolco';
  select id into v_inquisicion from public.services where business_id = v_id and title = 'Leyendas de la Santa Inquisición';
  select id into v_teatro from public.services where business_id = v_id and title = 'Secretos y Leyendas del Teatro Fru Fru';
  select id into v_coyo from public.services where business_id = v_id and title = 'Noche de Leyendas en Coyoacán';

  -- ------------------------------------------------------------ Salidas de ejemplo (diciembre 2026)
  -- Las que ya existen (mismo tour, día y hora) se dejan como están
  insert into public.departures (business_id, service_id, departure_date, time_slot, capacity, note)
  select v_id, x.svc, x.d::date, x.t, x.cap, x.note
  from (values
    (v_fantasmas, '2026-12-04', '20:00', 50, ''),
    (v_fantasmas, '2026-12-11', '20:00', 50, ''),
    (v_fantasmas, '2026-12-18', '20:00', 50, 'Edición navideña'),
    (v_centro, '2026-12-05', '20:00', 40, ''),
    (v_centro, '2026-12-12', '20:00', 40, ''),
    (v_tlate, '2026-12-06', '19:00', 40, ''),
    (v_inquisicion, '2026-12-13', '20:00', 40, ''),
    (v_teatro, '2026-12-10', '20:00', 30, ''),
    (v_coyo, '2026-12-19', '19:00', 40, '')
  ) as x(svc, d, t, cap, note)
  where x.svc is not null
  on conflict (service_id, departure_date, time_slot) do nothing;
end;
$$;
