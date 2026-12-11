-- =====================================================================
-- DEMOS DEL PLAN BÁSICA: los mismos 5 negocios de ejemplo, pero sin agenda
-- =====================================================================
-- Pegar completo en Supabase > SQL Editor y ejecutar (se puede repetir las veces que quieras:
-- deja cada demo como nuevo). Antes, cambia el correo de la línea "v_admin" por el tuyo:
-- con ese correo entras al panel de cada demo.
--
--   app.tudominio.com/demo-barberia-basica
--   app.tudominio.com/demo-spa-basica
--   app.tudominio.com/demo-dentista-basica
--   app.tudominio.com/demo-nutriologo-basica
--   app.tudominio.com/demo-pole-basica
--
-- Plan Básica: tus datos de contacto (WhatsApp, llamada, redes y mapa), tus servicios con precios y promos,
-- tu logo y tus colores, y tu link con código QR. Sin agenda: los clientes escriben por WhatsApp.
--
-- Requiere haber ejecutado antes supabase/schema.sql (con la columna "plan") y supabase/demos.sql:
-- cada demo Básica copia los datos (logo, servicios, promociones, redes, horario) de su demo con agenda.
-- Los datos son inventados (teléfono de prueba, direcciones de ejemplo).

do $$
declare
  v_admin text := 'tu-correo@ejemplo.com';   -- <-- CAMBIA ESTO
  v_id uuid;
  v_src uuid;
  d record;
begin
  for d in
    select * from (values
      ('demo-barberia', 'demo-barberia-basica',  'Corte fresco, flow real. Conoce nuestros servicios y escríbenos por WhatsApp.'),
      ('demo-spa',      'demo-spa-basica',       'Masajes, faciales y rituales para desconectarte. Conoce nuestros servicios y escríbenos.'),
      ('demo-dentista', 'demo-dentista-basica',  'Cuidamos tu sonrisa con atención amable. Conoce nuestros servicios y escríbenos por WhatsApp.'),
      ('demo-nutriologo','demo-nutriologo-basica','Come rico y sin culpa, con un plan hecho para ti. Conoce nuestros servicios y escríbenos.'),
      ('demo-pole',     'demo-pole-basica',      'Pole dance y fitness para descubrir tu fuerza. Conoce nuestras clases y escríbenos por WhatsApp.')
    ) as t(src_slug, new_slug, tagline)
  loop
    select id into v_src from public.businesses where slug = d.src_slug;
    if v_src is null then
      raise exception 'Falta el demo %: ejecuta primero supabase/demos.sql', d.src_slug;
    end if;

    select id into v_id from public.businesses where slug = d.new_slug;
    if v_id is null then
      v_id := public.create_business(d.new_slug, 'demo', 'otro', '5666554057', v_admin, '');
    end if;

    -- Datos de la portada, copiados del demo con agenda
    update public.businesses b set
      name = s.name, category = s.category, plan = 'basica', tagline = d.tagline,
      whatsapp_number = s.whatsapp_number, display_phone = s.display_phone,
      address = s.address, maps_url = s.maps_url,
      instagram_url = s.instagram_url, facebook_url = s.facebook_url, tiktok_url = s.tiktok_url,
      perks = s.perks, promotions = s.promotions,
      theme = s.theme, brand_color = s.brand_color, logo_url = s.logo_url, active = true
    from public.businesses s
    where b.id = v_id and s.id = v_src;

    -- Horario de atención (el de la sucursal principal si el demo tiene varias)
    update public.settings t set
      work_start = s.work_start, work_end = s.work_end, break_start = s.break_start, break_end = s.break_end,
      off_days = s.off_days, slot_interval = s.slot_interval
    from public.settings s
    where t.business_id = v_id and s.business_id = v_src;

    -- Servicios con sus precios
    delete from public.services where business_id = v_id;
    insert into public.services (business_id, title, price, duration_minutes, description, sort_order)
    select v_id, title, price, duration_minutes, description, sort_order
    from public.services where business_id = v_src
    order by sort_order;

    insert into public.admins (business_id, email)
    select v_id, lower(trim(v_admin))
    where not exists (select 1 from public.admins where business_id = v_id and email = lower(trim(v_admin)));
  end loop;

  -- Aura Pole Studio tiene dos sucursales en el demo con agenda; en la Básica es un solo lugar (la primera dirección)
  update public.businesses set address = (
    select address from public.locations l
    where l.business_id = (select id from public.businesses where slug = 'demo-pole') and l.active
    order by l.sort_order limit 1
  )
  where slug = 'demo-pole-basica';
end;
$$;

-- Reseñas en Google (dic 2026): las demos no tienen Perfil de Negocio de Google, así que su enlace de reseñas
-- abre una página de ejemplo que explica lo que vería el cliente de un negocio real (public/demos/resena-de-ejemplo.html).
update public.settings set google_review_url = 'https://app.balamlogic.com/demos/resena-de-ejemplo.html'
where business_id in (select id from public.businesses where slug like 'demo-%');
