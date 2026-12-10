-- =====================================================================
-- ESTUDIO DE TATUAJES DE EJEMPLO: con agenda (demo-tattoo) y en plan Básica (demo-tattoo-basica)
-- =====================================================================
-- Pegar completo en Supabase > SQL Editor y ejecutar (se puede repetir las veces que quieras:
-- deja cada demo como nuevo). Antes, cambia el correo de la línea "v_admin" por el tuyo:
-- con ese correo entras al panel de cada demo.
--
--   app.tudominio.com/demo-tattoo           (look "tinta": negro cálido, hueso y rojo)
--   app.tudominio.com/demo-tattoo-basica    (lo mismo, sin agenda)
--
-- Plan con agenda: tres tatuadores con foto y agenda propia (cada quien con su horario y sus días
-- de descanso), siete servicios, dos promociones y deslinde para aceptar al reservar.
-- Los datos son inventados (teléfono de prueba, dirección de ejemplo). El logo y las fotos de los
-- tatuadores son ilustraciones (public/demos/tinta-viva.svg y tatuador-*.svg); el estudio real
-- sube las suyas desde su panel.
--
-- Requiere haber ejecutado antes supabase/schema.sql (la versión con profesionales, deslinde, plan
-- y el look "tinta"). No hace falta ejecutar demos.sql ni demos-basica.sql.

do $$
declare
  v_admin text := 'tu-correo@ejemplo.com';   -- <-- CAMBIA ESTO
  v_id uuid;
  v_basica uuid;
begin
  -- ---------------------------------------------------------------- Tinta Viva Tattoo (con agenda)
  select id into v_id from public.businesses where slug = 'demo-tattoo';
  if v_id is null then
    v_id := public.create_business('demo-tattoo', 'Tinta Viva Tattoo', 'tatuajes', '5666554057', v_admin, 'Calle Ejemplo 27, Naucalpan, Estado de México');
  end if;

  update public.businesses set
    name = 'Tinta Viva Tattoo',
    category = 'tatuajes',
    plan = 'completa',
    tagline = 'Tatuajes con diseño a tu medida, flash y sesiones largas. Reserva tu hora y cuéntanos tu idea.',
    instagram_url = 'https://www.instagram.com/',
    facebook_url = 'https://www.facebook.com/',
    tiktok_url = 'https://www.tiktok.com/',
    perks = array['Material nuevo y desechable', 'Diseño a tu medida', 'Cuidados posteriores incluidos'],
    promotions = '[{"id":"viernes-de-flash","title":"Viernes de flash","description":"Diseños listos del catálogo, para tatuarte el mismo día","days":"Solo los viernes","normalPrice":700,"promoPrice":550},{"id":"dos-flash","title":"Dos flash para ir en pareja o con amigas","description":"Cada quien elige su diseño del catálogo; se tatúan el mismo día","days":"De martes a jueves","normalPrice":1400,"promoPrice":1100}]'::jsonb,
    theme = '', brand_color = '', logo_url = 'demos/tinta-viva.svg', active = true
  where id = v_id;

  -- Abierto de martes a sábado, de 12:00 a 20:00. Un solo tatuador por cliente (cupo 1) y deslinde activo.
  -- El texto del deslinde es un ejemplo: cada estudio debe revisar el suyo (idealmente con un abogado).
  update public.settings set
    work_start = '12:00', work_end = '20:00', break_start = null, break_end = null,
    off_days = '{0,1}', slot_interval = 60,
    capacity = 1, waiver_enabled = true,
    waiver_text = 'Declaro que soy mayor de 18 años y que me hago este tatuaje por decisión propia. ' ||
      'Avisé a mi tatuador si tengo alguna condición de salud, alergia o si tomo anticoagulantes, y no vengo bajo los efectos del alcohol ni de drogas. ' ||
      'Entiendo que un tatuaje es permanente, que el resultado depende también de mi piel y de seguir los cuidados que me indiquen, y que puede necesitar un retoque. ' ||
      'Acepto que se use material nuevo y desechable. ' ||
      'Libero al estudio y a su personal de responsabilidad por complicaciones que resulten de no seguir los cuidados o de no haber avisado sobre mi estado de salud.'
  where business_id = v_id;

  delete from public.services where business_id = v_id;
  insert into public.services (business_id, title, price, duration_minutes, description, sort_order)
  select v_id, e.x ->> 't', (e.x ->> 'p')::integer, (e.x ->> 'd')::integer, e.x ->> 'x', e.n::integer
  from jsonb_array_elements('[
    {"t":"Asesoría de diseño","p":150,"d":30,"x":"Platicamos tu idea, el tamaño y el lugar; se abona a tu tatuaje"},
    {"t":"Flash del día","p":700,"d":60,"x":"Diseño listo del catálogo, para tatuarte el mismo día"},
    {"t":"Tatuaje pequeño","p":1200,"d":90,"x":"Hasta 8 cm: letras, símbolos o fine line"},
    {"t":"Tatuaje mediano","p":2400,"d":150,"x":"Hasta 15 cm, con diseño a tu medida"},
    {"t":"Sesión larga","p":3600,"d":240,"x":"Mangas, espalda o piezas grandes, cuatro horas"},
    {"t":"Retoque","p":500,"d":45,"x":"Reforzamos línea o color de un tatuaje ya sanado"},
    {"t":"Piercing","p":450,"d":30,"x":"Con joya de acero quirúrgico incluida"}
  ]'::jsonb) with ordinality as e(x, n);

  -- Tres tatuadores, cada uno con su agenda
  insert into public.professionals (business_id, name, sort_order)
  select v_id, t.n, t.o
  from (values ('Rafa Salas', 1), ('Ximena Ortega', 2), ('Beto Arce', 3)) as t(n, o)
  where not exists (select 1 from public.professionals p where p.business_id = v_id and p.name = t.n);

  -- Rafa: el horario del estudio, de martes a sábado
  update public.professionals set
    title = 'Realismo y negro y gris', photo_url = 'demos/tatuador-rafa.svg', location_id = null,
    work_start = null, work_end = null, break_start = null, break_end = null, off_days = null,
    sort_order = 1, active = true
  where business_id = v_id and name = 'Rafa Salas';

  -- Ximena: de miércoles a sábado, de 13:00 a 20:00
  update public.professionals set
    title = 'Fine line y botánico', photo_url = 'demos/tatuador-xime.svg', location_id = null,
    work_start = '13:00', work_end = '20:00', break_start = null, break_end = null, off_days = '{0,1,2}',
    sort_order = 2, active = true
  where business_id = v_id and name = 'Ximena Ortega';

  -- Beto: de martes a viernes, de 12:00 a 19:00
  update public.professionals set
    title = 'Tradicional americano y color', photo_url = 'demos/tatuador-beto.svg', location_id = null,
    work_start = '12:00', work_end = '19:00', break_start = null, break_end = null, off_days = '{0,1,6}',
    sort_order = 3, active = true
  where business_id = v_id and name = 'Beto Arce';

  insert into public.admins (business_id, email)
  select v_id, lower(trim(v_admin))
  where not exists (select 1 from public.admins where business_id = v_id and email = lower(trim(v_admin)));

  -- ---------------------------------------------------------------- Tinta Viva Tattoo (plan Básica)
  select id into v_basica from public.businesses where slug = 'demo-tattoo-basica';
  if v_basica is null then
    v_basica := public.create_business('demo-tattoo-basica', 'demo', 'otro', '5666554057', v_admin, '');
  end if;

  -- Datos de la portada, copiados del demo con agenda
  update public.businesses b set
    name = s.name, category = s.category, plan = 'basica',
    tagline = 'Tatuajes con diseño a tu medida. Conoce nuestros servicios y escríbenos por WhatsApp.',
    whatsapp_number = s.whatsapp_number, display_phone = s.display_phone,
    address = s.address, maps_url = s.maps_url,
    instagram_url = s.instagram_url, facebook_url = s.facebook_url, tiktok_url = s.tiktok_url,
    perks = s.perks, promotions = s.promotions,
    theme = s.theme, brand_color = s.brand_color, logo_url = s.logo_url, active = true
  from public.businesses s
  where b.id = v_basica and s.id = v_id;

  update public.settings t set
    work_start = s.work_start, work_end = s.work_end, break_start = s.break_start, break_end = s.break_end,
    off_days = s.off_days, slot_interval = s.slot_interval
  from public.settings s
  where t.business_id = v_basica and s.business_id = v_id;

  delete from public.services where business_id = v_basica;
  insert into public.services (business_id, title, price, duration_minutes, description, sort_order)
  select v_basica, title, price, duration_minutes, description, sort_order
  from public.services where business_id = v_id
  order by sort_order;

  insert into public.admins (business_id, email)
  select v_basica, lower(trim(v_admin))
  where not exists (select 1 from public.admins where business_id = v_basica and email = lower(trim(v_admin)));
end;
$$;

-- Reseñas en Google (dic 2026): las demos no tienen Perfil de Negocio de Google, así que su enlace de reseñas
-- abre una página de ejemplo que explica lo que vería el cliente de un negocio real (public/demos/resena-de-ejemplo.html).
update public.settings set google_review_url = 'https://app.balamlogic.com/demos/resena-de-ejemplo.html'
where business_id in (select id from public.businesses where slug like 'demo-%');
