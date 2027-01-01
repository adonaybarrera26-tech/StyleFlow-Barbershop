-- =====================================================================
-- Web app de citas — base de datos en Supabase (PostgreSQL)
--
-- Una sola base de datos sirve para VARIOS negocios (barberías, spas,
-- dentistas, nutriólogos...). Cada servicio, horario, cita, administrador y
-- aviso pertenece a un negocio (columna business_id).
--
-- Se puede ejecutar completo más de una vez sin problema. Si la base ya tenía
-- los datos de UNA sola barbería (versión anterior), los conserva y los pasa
-- al negocio "demo-barberia".
--
-- Cómo funciona la seguridad:
--   * Los clientes (sin cuenta) solo pueden ver los datos públicos de cada
--     negocio (nombre, servicios, horario) y QUÉ HORARIOS están ocupados.
--     Nunca ven nombres ni celulares de otros clientes.
--   * Las citas solo se crean con la función create_booking(), que valida todo
--     en el servidor y evita citas dobles.
--   * Cada administrador (un correo en la tabla "admins") solo puede ver y
--     cambiar los datos de SU negocio.
--
-- Para dar de alta un negocio nuevo (desde el editor SQL de Supabase):
--   select public.create_business('sonrisa-dental', 'Sonrisa Dental', 'dentista',
--                                 '5512345678', 'dueno@correo.com', 'Calle 1, Col. Centro');
--   (antes, crea el usuario del dueño en Authentication → Users con ese mismo correo)
-- =====================================================================

-- 1) NEGOCIOS ----------------------------------------------------------

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  -- Va en la dirección: app.tudominio.com/<slug>. Solo minúsculas, números y guiones.
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
           and char_length(slug) between 2 and 40
           and slug not in ('admin', 'api', 'app', 'assets')),
  name text not null check (char_length(name) between 1 and 80),
  -- Giro: barberia, spa, dentista, nutriologo, medico, estetica, salon, otro...
  category text not null default 'otro' check (category ~ '^[a-z0-9_-]{2,30}$'),
  tagline text not null default '',
  whatsapp_number text not null default '' check (whatsapp_number ~ '^[0-9]*$'),
  display_phone text not null default '',
  address text not null default '',
  maps_url text not null default '' check (maps_url = '' or maps_url ~* '^https?://'),
  instagram_url text not null default '' check (instagram_url = '' or instagram_url ~* '^https?://'),
  facebook_url text not null default '' check (facebook_url = '' or facebook_url ~* '^https?://'),
  tiktok_url text not null default '' check (tiktok_url = '' or tiktok_url ~* '^https?://'),
  -- Etiquetas de la portada: {"Estacionamiento","Pago con tarjeta"}
  perks text[] not null default '{}',
  -- Promociones de la portada: [{"id","title","description","days","normalPrice","promoPrice"}]
  promotions jsonb not null default '[]'::jsonb check (jsonb_typeof(promotions) = 'array'),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Look del negocio (ver services/themes.ts). Los tres son opcionales:
--   theme: barberia, spa, clinica, natural, esencia, tinta, lente, oro u ambar. En blanco usa el de su giro (category).
--   brand_color: color principal de su marca, como #1A8F6B. En blanco usa el del tema.
--   logo_url: link completo (https://...) o archivo de la app (demos/logo.svg).
alter table public.businesses add column if not exists theme text not null default '';
alter table public.businesses drop constraint if exists businesses_theme_check;
alter table public.businesses add constraint businesses_theme_check
  check (theme in ('', 'barberia', 'spa', 'clinica', 'natural', 'esencia', 'tinta', 'lente', 'oro', 'ambar'));
alter table public.businesses add column if not exists brand_color text not null default ''
  check (brand_color = '' or brand_color ~ '^#[0-9A-Fa-f]{6}$');
alter table public.businesses add column if not exists logo_url text not null default ''
  check (logo_url = '' or logo_url ~* '^https://[^ ]+$' or logo_url ~ '^demos/[a-z0-9._-]+$');

-- Galería de trabajos de la portada (hasta 12 fotos): cada una es un link completo (https://...) o un archivo
-- de la app (demos/foto.webp). Se llena desde el SQL Editor: update public.businesses set gallery = array['demos/a.webp'] where slug = '...';
alter table public.businesses add column if not exists gallery text[] not null default '{}';
alter table public.businesses drop constraint if exists businesses_gallery_check;
alter table public.businesses add constraint businesses_gallery_check check (cardinality(gallery) <= 12);

-- Plan del negocio:
--   completa (por defecto): web app con agenda; los clientes reservan solos.
--   basica: página con datos de contacto, servicios con precios, promociones y QR. Sin agenda ni reservas.
-- Solo se cambia desde este editor SQL (los dueños no pueden modificarlo desde la app).
alter table public.businesses add column if not exists plan text not null default 'completa';
alter table public.businesses drop constraint if exists businesses_plan_check;
alter table public.businesses add constraint businesses_plan_check check (plan in ('basica', 'completa'));

-- Negocio de ejemplo (también es donde caen los datos de la versión anterior)
insert into public.businesses (
  slug, name, category, tagline, whatsapp_number, display_phone, address,
  instagram_url, facebook_url, tiktok_url, perks, promotions
)
select
  'demo-barberia', 'StyleFlow Barbería', 'barberia',
  'Corte fresco, flow real. Reserva tu cita en menos de un minuto.',
  '525666554057', '56 6655 4057',
  'Calle Ejemplo 123, Col. Centro, Ciudad de México',
  'https://www.instagram.com/', 'https://www.facebook.com/', 'https://www.tiktok.com/',
  array['Cafecito de cortesía', 'Música a tu gusto', 'Toalla caliente en la barba'],
  '[{"id":"lunes-corte","title":"Lunes de corte","description":"Corte de cabello con máquina y tijera","days":"Solo los lunes","normalPrice":150,"promoPrice":120},{"id":"martes-barba","title":"Martes de barbones","description":"Corte de cabello y arreglo de barba","days":"Solo los martes","normalPrice":250,"promoPrice":210}]'::jsonb
where not exists (select 1 from public.businesses);

-- 2) TABLAS DE CADA NEGOCIO ----------------------------------------------

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete cascade,
  title text not null,
  price integer not null check (price >= 0),
  duration_minutes integer not null check (duration_minutes > 0),
  description text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- Una fila por negocio con su horario
create table if not exists public.settings (
  business_id uuid references public.businesses(id) on delete cascade,
  work_start text not null default '10:00',
  work_end text not null default '20:00',
  break_start text,
  break_end text,
  off_days integer[] not null default '{0}',   -- 0 = domingo ... 6 = sábado
  slot_interval integer not null default 30 check (slot_interval between 5 and 240),
  -- Máximo de citas próximas por celular (se cambia desde el panel, en Configuración)
  max_bookings_per_phone integer not null default 3 check (max_bookings_per_phone between 1 and 20)
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete cascade,
  customer_name text not null check (char_length(customer_name) between 1 and 120),
  customer_phone text not null check (char_length(customer_phone) between 10 and 20),
  services jsonb not null default '[]'::jsonb,   -- copia de los servicios elegidos
  total_price integer not null default 0 check (total_price >= 0),
  total_duration integer not null default 30 check (total_duration > 0),
  booking_date date not null,
  time_slot text not null check (time_slot ~ '^[0-2][0-9]:[0-5][0-9]$'),
  created_at timestamptz not null default now()
);

-- Cupo y deslinde (se cambian desde el panel, en Configuración)
--   capacity: lugares por horario (barbería con 3 sillas = 3; estudio con 6 tubos = 6)
--   waiver_enabled / waiver_text: deslinde que el cliente acepta al reservar (si el texto está en blanco se usa uno general)
alter table public.settings add column if not exists capacity integer not null default 1
  check (capacity between 1 and 50);
alter table public.settings add column if not exists waiver_enabled boolean not null default false;
alter table public.settings add column if not exists waiver_text text not null default ''
  check (char_length(waiver_text) <= 4000);

-- Sucursales de un negocio. Todo lo que quede en blanco (null) usa lo de Configuración del negocio.
-- Mientras un negocio no tenga sucursales, funciona como siempre (un solo lugar).
create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  address text not null default '' check (char_length(address) <= 200),
  maps_url text not null default '' check (maps_url = '' or maps_url ~* '^https?://[^ ]+$'),
  capacity integer check (capacity is null or capacity between 1 and 50),
  work_start text check (work_start is null or work_start ~ '^[0-2][0-9]:[0-5][0-9]$'),
  work_end text check (work_end is null or work_end ~ '^[0-2][0-9]:[0-5][0-9]$'),
  break_start text check (break_start is null or break_start ~ '^[0-2][0-9]:[0-5][0-9]$'),
  break_end text check (break_end is null or break_end ~ '^[0-2][0-9]:[0-5][0-9]$'),
  off_days integer[],
  slot_interval integer check (slot_interval is null or slot_interval between 5 and 240),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists locations_business_idx on public.locations (business_id);

-- Un servicio sin sucursal es de todas; con sucursal, solo de esa
alter table public.services add column if not exists location_id uuid references public.locations(id) on delete set null;

-- La cita guarda en qué sucursal es y, si el negocio pide deslinde, cuándo lo aceptó
alter table public.bookings add column if not exists location_id uuid references public.locations(id) on delete set null;
alter table public.bookings add column if not exists waiver_accepted_at timestamptz;
create index if not exists bookings_business_date_idx on public.bookings (business_id, booking_date);

-- Profesionales del negocio (barberos, instructoras, doctores...). Cada uno tiene su foto y su propia agenda:
-- una cita con un profesional solo choca con las demás citas de ese mismo profesional.
-- location_id vacío = trabaja en todas las sucursales. Lo que quede en blanco (null) usa lo de la sucursal o del negocio.
create table if not exists public.professionals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  location_id uuid references public.locations(id) on delete set null,
  name text not null check (char_length(name) between 1 and 80),
  title text not null default '' check (char_length(title) <= 60),
  photo_url text not null default '' check (
    char_length(photo_url) <= 150000 and (
      photo_url = ''
      or photo_url ~* '^https?://[^ ]+$'
      or photo_url ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'
      or photo_url ~ '^[A-Za-z0-9_./-]+$'
    )
  ),
  work_start text check (work_start is null or work_start ~ '^[0-2][0-9]:[0-5][0-9]$'),
  work_end text check (work_end is null or work_end ~ '^[0-2][0-9]:[0-5][0-9]$'),
  break_start text check (break_start is null or break_start ~ '^[0-2][0-9]:[0-5][0-9]$'),
  break_end text check (break_end is null or break_end ~ '^[0-2][0-9]:[0-5][0-9]$'),
  off_days integer[],
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists professionals_business_idx on public.professionals (business_id);

-- La cita guarda con qué profesional es
alter table public.bookings add column if not exists professional_id uuid references public.professionals(id) on delete set null;
create index if not exists bookings_professional_idx on public.bookings (professional_id, booking_date);

-- Folio de la cita (4 letras, ej. RDRY): el cliente lo ve en su ticket y el negocio lo busca en el panel
alter table public.bookings add column if not exists folio text;
create unique index if not exists bookings_folio_idx on public.bookings (business_id, folio) where folio is not null;

-- Estado de la cita: pendiente o confirmada (la confirma el negocio desde el panel)
alter table public.bookings add column if not exists status text not null default 'pending';
alter table public.bookings add column if not exists confirmed_at timestamptz;
-- Cuándo el negocio le mandó el recordatorio por WhatsApp al cliente (vacío = todavía no)
alter table public.bookings add column if not exists reminded_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bookings_status_check') then
    alter table public.bookings
      add constraint bookings_status_check check (status in ('pending', 'confirmed'));
  end if;
end $$;

-- confirmed_at lo pone la base sola cuando cambia el estado
create or replace function public.bookings_set_confirmed_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    new.confirmed_at := now();
  elsif new.status = 'pending' then
    new.confirmed_at := null;
  end if;
  return new;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'bookings_set_confirmed_at' and tgrelid = 'public.bookings'::regclass) then
    create trigger bookings_set_confirmed_at
      before update of status on public.bookings
      for each row execute function public.bookings_set_confirmed_at();
  end if;
end $$;

-- Correos con permiso de administrador (cada uno, en su negocio)
create table if not exists public.admins (
  business_id uuid references public.businesses(id) on delete cascade,
  email text not null
);

-- Chats de Telegram que reciben los avisos de cada negocio (nadie desde la app puede leerla)
create table if not exists public.notify_chats (
  business_id uuid references public.businesses(id) on delete cascade,
  chat_id bigint not null,
  label text not null default '',
  created_at timestamptz not null default now()
);

-- Si las tablas ya existían de una versión anterior, agrega lo que falta
alter table public.services add column if not exists business_id uuid references public.businesses(id) on delete cascade;
alter table public.bookings add column if not exists business_id uuid references public.businesses(id) on delete cascade;
alter table public.settings add column if not exists business_id uuid references public.businesses(id) on delete cascade;
alter table public.admins add column if not exists business_id uuid references public.businesses(id) on delete cascade;
alter table public.notify_chats add column if not exists business_id uuid references public.businesses(id) on delete cascade;
alter table public.settings
  add column if not exists max_bookings_per_phone integer not null default 3
  check (max_bookings_per_phone between 1 and 20);

-- Los datos de la versión de una sola barbería pasan al negocio "demo-barberia"
-- y las llaves primarias antiguas se cambian por otras que incluyen el negocio.
do $$
declare
  v_demo uuid;
  v_table text;
  v_pk text;
begin
  select id into v_demo from public.businesses where slug = 'demo-barberia';

  update public.services set business_id = v_demo where business_id is null;
  update public.bookings set business_id = v_demo where business_id is null;
  update public.settings set business_id = v_demo where business_id is null;
  update public.admins set business_id = v_demo where business_id is null;
  update public.notify_chats set business_id = v_demo where business_id is null;

  -- Antes el horario era una sola fila con id = 1
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'settings' and column_name = 'id'
  ) then
    alter table public.settings drop constraint if exists settings_id_check;
  end if;

  foreach v_table in array array['settings', 'admins', 'notify_chats'] loop
    v_pk := null;
    select c.conname into v_pk
    from pg_constraint c
    where c.conrelid = ('public.' || v_table)::regclass
      and c.contype = 'p'
      and not exists (
        select 1 from pg_attribute a
        where a.attrelid = c.conrelid and a.attnum = any (c.conkey) and a.attname = 'business_id'
      );
    if v_pk is not null then
      execute format('alter table public.%I drop constraint %I', v_table, v_pk);
    end if;
  end loop;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'settings' and column_name = 'id'
  ) then
    alter table public.settings alter column id drop not null;
  end if;

  alter table public.services alter column business_id set not null;
  alter table public.bookings alter column business_id set not null;
  alter table public.settings alter column business_id set not null;
  alter table public.admins alter column business_id set not null;
  alter table public.notify_chats alter column business_id set not null;
  alter table public.admins alter column email set not null;
  alter table public.notify_chats alter column chat_id set not null;

  if not exists (select 1 from pg_constraint where conrelid = 'public.settings'::regclass and contype = 'p') then
    alter table public.settings add primary key (business_id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.admins'::regclass and contype = 'p') then
    alter table public.admins add primary key (business_id, email);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.notify_chats'::regclass and contype = 'p') then
    alter table public.notify_chats add primary key (business_id, chat_id);
  end if;
end;
$$;

drop index if exists public.bookings_date_idx;
create index if not exists bookings_business_date_idx on public.bookings (business_id, booking_date, time_slot);
create index if not exists services_business_idx on public.services (business_id, sort_order);

-- Cada negocio nuevo nace con su horario por defecto
insert into public.settings (business_id)
select b.id from public.businesses b
where not exists (select 1 from public.settings s where s.business_id = b.id);

create or replace function public.businesses_create_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.settings (business_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

revoke all on function public.businesses_create_settings() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'businesses_settings_insert' and tgrelid = 'public.businesses'::regclass
  ) then
    create trigger businesses_settings_insert
      after insert on public.businesses
      for each row execute function public.businesses_create_settings();
  end if;
end;
$$;

-- 3) ¿QUIÉN ES ADMINISTRADOR? ----------------------------------------

create or replace function public.is_business_admin(p_business uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins a
    where a.business_id = p_business
      and lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

grant execute on function public.is_business_admin(uuid) to anon, authenticated;

-- 4) SEGURIDAD A NIVEL DE FILA (RLS) -----------------------------------

alter table public.businesses enable row level security;
alter table public.services enable row level security;
alter table public.settings enable row level security;
alter table public.bookings enable row level security;
alter table public.admins enable row level security;         -- sin políticas: nadie la lee directo
alter table public.notify_chats enable row level security;   -- sin políticas: nadie la lee directo
alter table public.locations enable row level security;
alter table public.professionals enable row level security;

-- Negocios: los ven todos (solo los activos). Se crean y cambian desde el editor SQL.
drop policy if exists "businesses_select" on public.businesses;
create policy "businesses_select" on public.businesses
  for select to anon, authenticated using (active);

-- Servicios: los ve cualquiera; solo el admin de ese negocio los cambia
drop policy if exists "services_select" on public.services;
create policy "services_select" on public.services
  for select to anon, authenticated using (true);

-- (la sucursal de un servicio tiene que ser de ese mismo negocio)
drop policy if exists "services_insert" on public.services;
create policy "services_insert" on public.services
  for insert to authenticated with check (
    public.is_business_admin(business_id)
    and (location_id is null or exists (
      select 1 from public.locations l where l.id = services.location_id and l.business_id = services.business_id))
  );

drop policy if exists "services_update" on public.services;
create policy "services_update" on public.services
  for update to authenticated
  using (public.is_business_admin(business_id))
  with check (
    public.is_business_admin(business_id)
    and (location_id is null or exists (
      select 1 from public.locations l where l.id = services.location_id and l.business_id = services.business_id))
  );

drop policy if exists "services_delete" on public.services;
create policy "services_delete" on public.services
  for delete to authenticated using (public.is_business_admin(business_id));

-- Configuración: la ve cualquiera; solo el admin de ese negocio la cambia
drop policy if exists "settings_select" on public.settings;
create policy "settings_select" on public.settings
  for select to anon, authenticated using (true);

drop policy if exists "settings_update" on public.settings;
create policy "settings_update" on public.settings
  for update to authenticated
  using (public.is_business_admin(business_id)) with check (public.is_business_admin(business_id));

-- Sucursales: las ve cualquiera (dirección y mapa son públicos); solo el admin de ese negocio las crea y cambia.
-- No se borran: se ocultan (active = false) para no perder el historial de sus citas.
drop policy if exists "locations_select" on public.locations;
create policy "locations_select" on public.locations
  for select to anon, authenticated using (true);

drop policy if exists "locations_insert" on public.locations;
create policy "locations_insert" on public.locations
  for insert to authenticated with check (public.is_business_admin(business_id));

drop policy if exists "locations_update" on public.locations;
create policy "locations_update" on public.locations
  for update to authenticated
  using (public.is_business_admin(business_id)) with check (public.is_business_admin(business_id));

-- Profesionales: los ve cualquiera (nombre, foto y puesto son públicos); solo el admin de ese negocio los crea y cambia.
-- No se borran: se ocultan (active = false) para no perder el historial de sus citas.
drop policy if exists "professionals_select" on public.professionals;
create policy "professionals_select" on public.professionals
  for select to anon, authenticated using (true);

drop policy if exists "professionals_insert" on public.professionals;
create policy "professionals_insert" on public.professionals
  for insert to authenticated with check (public.is_business_admin(business_id));

drop policy if exists "professionals_update" on public.professionals;
create policy "professionals_update" on public.professionals
  for update to authenticated
  using (public.is_business_admin(business_id)) with check (public.is_business_admin(business_id));

-- Citas: solo el admin de ese negocio las ve y las cancela. Los clientes NO tienen acceso directo.
drop policy if exists "bookings_select" on public.bookings;
create policy "bookings_select" on public.bookings
  for select to authenticated using (public.is_business_admin(business_id));

drop policy if exists "bookings_delete" on public.bookings;
create policy "bookings_delete" on public.bookings
  for delete to authenticated using (public.is_business_admin(business_id));

-- Permisos de tabla: primero se quitan todos y luego se dan solo los necesarios
-- (las reglas de arriba deciden además qué filas se ven). Las columnas business_id
-- e id nunca se pueden modificar desde la app.
revoke all on public.businesses, public.services, public.settings, public.bookings,
  public.admins, public.notify_chats, public.locations, public.professionals from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.businesses, public.services, public.settings, public.locations, public.professionals to anon, authenticated;
grant insert, delete on public.services to authenticated;
grant update (title, price, duration_minutes, description, sort_order, location_id) on public.services to authenticated;
grant update (work_start, work_end, break_start, break_end, off_days, slot_interval, max_bookings_per_phone,
  capacity, waiver_enabled, waiver_text)
  on public.settings to authenticated;
grant insert on public.professionals to authenticated;
grant update (location_id, name, title, photo_url, work_start, work_end, break_start, break_end, off_days, sort_order, active)
  on public.professionals to authenticated;
grant insert on public.locations to authenticated;
grant update (name, address, maps_url, capacity, work_start, work_end, break_start, break_end, off_days,
  slot_interval, sort_order, active)
  on public.locations to authenticated;
grant select, delete on public.bookings to authenticated;

-- Solo el administrador del negocio puede cambiar el estado de una cita, y únicamente ese dato
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'bookings' and policyname = 'bookings_update') then
    create policy bookings_update on public.bookings
      for update to authenticated
      using (public.is_business_admin(business_id))
      with check (public.is_business_admin(business_id));
  end if;
end $$;
grant update (status, reminded_at) on public.bookings to authenticated;

-- 5) HORARIOS OCUPADOS (sin datos personales) ---------------------------

create or replace function public.get_taken_slots(p_business uuid, p_from date default current_date)
returns table (booking_date date, time_slot text, total_duration integer)
language sql
stable
security definer
set search_path = public
as $$
  select b.booking_date, b.time_slot, b.total_duration
  from public.bookings b
  where b.business_id = p_business
    and b.booking_date >= p_from
    and b.booking_date <= p_from + 120
  order by b.booking_date, b.time_slot;
$$;

grant execute on function public.get_taken_slots(uuid, date) to anon, authenticated;

-- Igual que la anterior, pero dice en qué sucursal y con qué profesional es cada cita (la pantalla de reservas la usa para contar el cupo)
-- Cambió la lista de datos (ahora dice el profesional): se quita la versión anterior
drop function if exists public.get_booked_slots(uuid, date);

create or replace function public.get_booked_slots(p_business uuid, p_from date default current_date)
returns table (booking_date date, time_slot text, total_duration integer, location_id uuid, professional_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select b.booking_date, b.time_slot, b.total_duration, b.location_id, b.professional_id
  from public.bookings b
  where b.business_id = p_business
    and b.booking_date >= p_from
    and b.booking_date <= p_from + 120
  order by b.booking_date, b.time_slot;
$$;

grant execute on function public.get_booked_slots(uuid, date) to anon, authenticated;

-- 6) CREAR UNA CITA (validada en el servidor, sin citas dobles) -----------

-- Cambió la lista de datos: se quitan las versiones anteriores (la nueva acepta las mismas llamadas de antes)
drop function if exists public.create_booking(uuid, text, text, uuid[], date, text);
drop function if exists public.create_booking(uuid, text, text, uuid[], date, text, uuid, boolean);

-- p_location: la sucursal elegida (si el negocio tiene varias es obligatorio; si tiene una, se usa esa).
-- p_waiver: true si el cliente aceptó el deslinde (obligatorio solo si el negocio lo pide).
-- p_professional: el profesional elegido (si el negocio tiene profesionales en esa sucursal es obligatorio).
-- Cupo: en cada instante puede haber hasta "capacity" citas en la misma sucursal; con un profesional, una a la vez (la suya).
create or replace function public.create_booking(
  p_business uuid,
  p_name text,
  p_phone text,
  p_service_ids uuid[],
  p_date date,
  p_time_slot text,
  p_location uuid default null,
  p_waiver boolean default false,
  p_professional uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_digits text;
  v_start integer;
  v_end integer;
  v_price integer;
  v_duration integer;
  v_services jsonb;
  v_found integer;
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
begin
  if not exists (select 1 from public.businesses where id = p_business and active) then
    raise exception 'business_not_found';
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
    coalesce(sum(s.price), 0),
    coalesce(sum(s.duration_minutes), 0),
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'title', s.title,
          'price', s.price,
          'durationMinutes', s.duration_minutes,
          'description', s.description
        ) order by s.sort_order, s.created_at
      ),
      '[]'::jsonb
    )
  into v_found, v_price, v_duration, v_services
  from public.services s
  where s.business_id = p_business
    and s.id = any(p_service_ids)
    and (s.location_id is null or s.location_id = v_location);

  select count(distinct x) into v_requested from unnest(coalesce(p_service_ids, '{}'::uuid[])) as x;

  if v_duration <= 0 or v_found <> v_requested then
    raise exception 'invalid_services';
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

  -- Cupo: se revisa el momento de inicio y el inicio de cada cita que empieza durante esta;
  -- si en alguno ya están todos los lugares ocupados, el horario no está disponible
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
$$;

grant execute on function public.create_booking(uuid, text, text, uuid[], date, text, uuid, boolean, uuid) to anon, authenticated;

-- 7) MIS RESERVAS (el cliente ve y cancela sus propias citas) -------------
-- Se busca por celular (se comparan los últimos 10 dígitos). Para no exponer
-- datos personales, la búsqueda NO regresa nombre ni teléfono, solo muestra
-- citas de hoy en adelante, y solo se cancela una cita si el celular coincide.

-- Cambió la lista de datos (ahora dice la sucursal): se quita la versión anterior
drop function if exists public.get_my_bookings(uuid, text);

create or replace function public.get_my_bookings(p_business uuid, p_phone text)
returns table (
  id uuid,
  booking_date date,
  time_slot text,
  services jsonb,
  total_price integer,
  total_duration integer,
  location_id uuid,
  location_name text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_digits text;
begin
  v_digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(v_digits) < 10 or length(v_digits) > 15 then
    raise exception 'invalid_phone';
  end if;

  return query
    select b.id, b.booking_date, b.time_slot, b.services, b.total_price, b.total_duration, b.location_id, l.name
    from public.bookings b
    left join public.locations l on l.id = b.location_id
    where b.business_id = p_business
      and right(regexp_replace(b.customer_phone, '\D', '', 'g'), 10) = right(v_digits, 10)
      and b.booking_date >= (now() at time zone 'America/Mexico_City')::date
    order by b.booking_date, b.time_slot;
end;
$$;

-- Regresa true si canceló la cita, false si no pudo (celular distinto, cita pasada, inexistente
-- o de otro negocio). Si se canceló, avisa por Telegram (sección 8; si no está configurado, no hace nada).
create or replace function public.cancel_my_booking(p_business uuid, p_booking_id uuid, p_phone text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_digits text;
  v_row public.bookings%rowtype;
  v_name text;
begin
  v_digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(v_digits) < 10 or length(v_digits) > 15 then
    raise exception 'invalid_phone';
  end if;

  delete from public.bookings b
  where b.id = p_booking_id
    and b.business_id = p_business
    and right(regexp_replace(b.customer_phone, '\D', '', 'g'), 10) = right(v_digits, 10)
    and b.booking_date >= (now() at time zone 'America/Mexico_City')::date
  returning b.* into v_row;

  if not found then
    return false;
  end if;

  select name into v_name from public.businesses where id = p_business;

  perform public.send_telegram(
    p_business,
    E'❌ Cita cancelada por el cliente · ' || coalesce(v_name, '') || E'\n' ||
    E'👤 ' || v_row.customer_name || E'\n' ||
    E'📅 ' || public.format_slot_es(v_row.booking_date, v_row.time_slot) || E'\n' ||
    E'✂️ ' || coalesce((select string_agg(e ->> 'title', ', ') from jsonb_array_elements(v_row.services) e), '') || E'\n' ||
    coalesce(E'📍 ' || (select l.name from public.locations l where l.id = v_row.location_id) || E'\n', '') ||
    coalesce(E'🧑 Con ' || (select pr.name from public.professionals pr where pr.id = v_row.professional_id) || E'\n', '') ||
    coalesce(E'🎟 Folio ' || v_row.folio || E'\n', '') ||
    E'📱 ' || v_row.customer_phone
  );

  return true;
end;
$$;

revoke all on function public.get_my_bookings(uuid, text) from public, anon, authenticated;
revoke all on function public.cancel_my_booking(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.get_my_bookings(uuid, text) to anon, authenticated;
grant execute on function public.cancel_my_booking(uuid, uuid, text) to anon, authenticated;

-- 8) AVISOS POR TELEGRAM AL NEGOCIO ----------------------------------------
-- Cada vez que se reserva una cita (o un cliente cancela la suya) llega un
-- mensaje al Telegram de quien atiende ese negocio. Es opcional: mientras no
-- exista el token, no hace nada y las citas se guardan normal.
--
-- Cómo activarlo:
--   1. Una sola vez: crea el bot con @BotFather (/newbot) y guarda su token en
--      Supabase Vault (queda cifrado, nunca en el código):
--        select vault.create_secret('PEGA_AQUÍ_EL_TOKEN', 'telegram_bot_token');
--   2. Por cada negocio: la persona que recibirá los avisos abre el bot y toca
--      "Iniciar" (si no, el bot no puede escribirle), y con @userinfobot obtiene
--      su Id (un número). Luego:
--        insert into public.notify_chats (business_id, chat_id, label)
--        select id, 123456789, 'Dueño' from public.businesses where slug = 'sonrisa-dental';
--   Para quitar a alguien:  delete from public.notify_chats where chat_id = 123456789;

create extension if not exists pg_net;

-- "Jueves 3 de diciembre, 2:00 p.m."
create or replace function public.format_slot_es(p_date date, p_slot text)
returns text
language sql
immutable
set search_path = public
as $$
  select
    upper(left((array['domingo','lunes','martes','miércoles','jueves','viernes','sábado'])[extract(dow from p_date)::int + 1], 1))
    || substr((array['domingo','lunes','martes','miércoles','jueves','viernes','sábado'])[extract(dow from p_date)::int + 1], 2)
    || ' ' || extract(day from p_date)::int
    || ' de ' || (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from p_date)::int]
    || ', '
    || (case when split_part(p_slot, ':', 1)::int % 12 = 0 then 12 else split_part(p_slot, ':', 1)::int % 12 end)
    || ':' || split_part(p_slot, ':', 2)
    || ' ' || (case when split_part(p_slot, ':', 1)::int < 12 then 'a.m.' else 'p.m.' end);
$$;

-- Manda un texto a todos los chats registrados de ese negocio. Nunca lanza errores:
-- avisar no debe impedir guardar o cancelar una cita.
create or replace function public.send_telegram(p_business uuid, p_text text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
  v_chat record;
begin
  select s.decrypted_secret into v_token
  from vault.decrypted_secrets s
  where s.name = 'telegram_bot_token'
  limit 1;

  if v_token is null or v_token = '' then
    return;
  end if;

  for v_chat in select chat_id from public.notify_chats where business_id = p_business loop
    perform net.http_post(
      url := 'https://api.telegram.org/bot' || v_token || '/sendMessage',
      body := jsonb_build_object('chat_id', v_chat.chat_id, 'text', p_text),
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  end loop;
exception when others then
  null;
end;
$$;

revoke all on function public.send_telegram(uuid, text) from public, anon, authenticated;

-- Aviso de cita nueva
create or replace function public.notify_new_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  -- Al reagendar, reschedule_my_booking manda su propio aviso (y apaga este)
  if coalesce(current_setting('app.skip_notify', true), '') = '1' then
    return new;
  end if;

  select name into v_name from public.businesses where id = new.business_id;

  perform public.send_telegram(
    new.business_id,
    E'💈 Nueva cita · ' || coalesce(v_name, '') || E'\n' ||
    E'👤 ' || new.customer_name || E'\n' ||
    E'📅 ' || public.format_slot_es(new.booking_date, new.time_slot) || E'\n' ||
    E'✂️ ' || coalesce((select string_agg(e ->> 'title', ', ') from jsonb_array_elements(new.services) e), '') || E'\n' ||
    E'💵 $' || to_char(new.total_price, 'FM999,999,990') || E'\n' ||
    coalesce(E'📍 ' || (select l.name from public.locations l where l.id = new.location_id) || E'\n', '') ||
    coalesce(E'🧑 Con ' || (select pr.name from public.professionals pr where pr.id = new.professional_id) || E'\n', '') ||
    coalesce(E'🎟 Folio ' || new.folio || E'\n', '') ||
    E'📱 ' || new.customer_phone
  );
  return new;
exception when others then
  return new;
end;
$$;

revoke all on function public.notify_new_booking() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'bookings_notify_insert' and tgrelid = 'public.bookings'::regclass
  ) then
    create trigger bookings_notify_insert
      after insert on public.bookings
      for each row execute function public.notify_new_booking();
  end if;
end;
$$;

-- Al crear la PRIMERA sucursal de un negocio, las citas que ya tenía pasan a esa sucursal
create or replace function public.locations_assign_first()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.locations l where l.business_id = new.business_id) = 1 then
    update public.bookings set location_id = new.id
    where business_id = new.business_id and location_id is null;
  end if;
  return new;
end;
$$;

revoke all on function public.locations_assign_first() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'locations_assign_first_insert' and tgrelid = 'public.locations'::regclass
  ) then
    create trigger locations_assign_first_insert
      after insert on public.locations
      for each row execute function public.locations_assign_first();
  end if;
end;
$$;

-- 8b) CONECTAR TELEGRAM DESDE EL PANEL ---------------------------------------
-- El dueño toca "Activar avisos de Telegram" (Configuración), se abre el bot con
-- un código de un solo uso (vale 15 minutos), toca "Iniciar" y su chat queda
-- conectado a su negocio. Telegram le avisa a la función de Supabase
-- "telegram-webhook" (carpeta supabase/functions/telegram-webhook), que se la
-- pasa a telegram_handle_update.
--
-- Una sola vez por proyecto de Supabase (después del paso 1 de la sección 8):
--   1. Publica la función "telegram-webhook" SIN verificación JWT.
--   2. Guarda en Vault un secreto para el webhook y el nombre del bot (sin @):
--        select vault.create_secret(replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''), 'telegram_webhook_secret');
--        select vault.create_secret('NOMBRE_DEL_BOT', 'telegram_bot_username');
--   3. Dile a Telegram a dónde mandar los mensajes del bot:
--        select public.set_telegram_webhook('https://TU-PROYECTO.supabase.co/functions/v1/telegram-webhook');
--      Revisa la respuesta con:  select content from net._http_response order by id desc limit 1;

-- Código vigente por negocio (nadie desde la app puede leerla)
create table if not exists public.telegram_link_codes (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.telegram_link_codes enable row level security;
revoke all on public.telegram_link_codes from anon, authenticated;

-- Cada chat conectado tiene su identificador para poder quitarlo desde el panel
alter table public.notify_chats add column if not exists id uuid not null default gen_random_uuid();
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'notify_chats_id_key' and conrelid = 'public.notify_chats'::regclass) then
    alter table public.notify_chats add constraint notify_chats_id_key unique (id);
  end if;
end $$;

-- Le dice a Telegram a dónde mandar los mensajes del bot (solo desde el editor SQL de Supabase)
create or replace function public.set_telegram_webhook(p_url text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
  v_secret text;
begin
  select s.decrypted_secret into v_token from vault.decrypted_secrets s where s.name = 'telegram_bot_token' limit 1;
  select s.decrypted_secret into v_secret from vault.decrypted_secrets s where s.name = 'telegram_webhook_secret' limit 1;
  if coalesce(v_token, '') = '' or coalesce(v_secret, '') = '' then
    raise exception 'Falta telegram_bot_token o telegram_webhook_secret en Vault';
  end if;

  return net.http_post(
    url := 'https://api.telegram.org/bot' || v_token || '/setWebhook',
    body := jsonb_build_object('url', p_url, 'secret_token', v_secret, 'allowed_updates', jsonb_build_array('message')),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
end;
$$;

revoke all on function public.set_telegram_webhook(text) from public, anon, authenticated;

-- Responde a un chat en particular (para contestarle al que escribe al bot). Nunca lanza errores.
create or replace function public.telegram_send_chat(p_chat bigint, p_text text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  select s.decrypted_secret into v_token
  from vault.decrypted_secrets s
  where s.name = 'telegram_bot_token'
  limit 1;

  if v_token is null or v_token = '' then
    return;
  end if;

  perform net.http_post(
    url := 'https://api.telegram.org/bot' || v_token || '/sendMessage',
    body := jsonb_build_object('chat_id', p_chat, 'text', p_text),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
exception when others then
  null;
end;
$$;

revoke all on function public.telegram_send_chat(bigint, text) from public, anon, authenticated;

-- Lo llama la función de Supabase "telegram-webhook" cada vez que alguien le escribe al bot.
-- Solo hace caso si trae el secreto correcto (el que se le dio a Telegram al conectar el bot).
create or replace function public.telegram_handle_update(p_secret text, p_update jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
  v_msg jsonb;
  v_chat bigint;
  v_text text;
  v_code text;
  v_biz uuid;
  v_name text;
  v_label text;
  v_others int;
begin
  select s.decrypted_secret into v_secret
  from vault.decrypted_secrets s
  where s.name = 'telegram_webhook_secret'
  limit 1;

  if v_secret is null or v_secret = '' or p_secret is distinct from v_secret then
    return;
  end if;

  v_msg := p_update -> 'message';
  if v_msg is null or coalesce(v_msg -> 'chat' ->> 'type', '') <> 'private' then
    return;
  end if;

  v_chat := (v_msg -> 'chat' ->> 'id')::bigint;
  v_text := btrim(coalesce(v_msg ->> 'text', ''));

  -- Solo se atiende "/start" o "/start CODIGO"
  if v_text !~* '^/start(@[A-Za-z0-9_]+)?(\s|$)' then
    return;
  end if;

  v_code := upper(substring(v_text from '^/start(?:@[A-Za-z0-9_]+)?\s+([A-Za-z0-9_-]{6,64})\s*$'));

  if v_code is null then
    perform public.telegram_send_chat(v_chat,
      'Hola 👋 Para recibir los avisos de citas, entra al panel de tu negocio, ve a Configuración › Avisos de Telegram y toca "Activar avisos de Telegram".');
    return;
  end if;

  -- El código se gasta al usarse (un solo uso) y solo vale mientras no venza
  update public.telegram_link_codes
     set expires_at = now()
   where code = v_code and expires_at > now()
  returning business_id into v_biz;

  if v_biz is null then
    perform public.telegram_send_chat(v_chat,
      'Ese código ya no sirve (venció o ya se usó). Genera uno nuevo desde el panel: Configuración › Avisos de Telegram.');
    return;
  end if;

  select b.name into v_name from public.businesses b where b.id = v_biz;

  select count(*) into v_others from public.notify_chats n where n.business_id = v_biz and n.chat_id <> v_chat;
  if v_others >= 10 then
    perform public.telegram_send_chat(v_chat,
      'Este negocio ya tiene 10 chats conectados. Quita alguno desde el panel y genera un código nuevo.');
    return;
  end if;

  v_label := coalesce(nullif(btrim(coalesce(v_msg -> 'from' ->> 'first_name', '')), ''), 'Telegram');

  insert into public.notify_chats (business_id, chat_id, label)
  values (v_biz, v_chat, left(v_label, 60))
  on conflict (business_id, chat_id) do update set label = excluded.label;

  perform public.telegram_send_chat(v_chat,
    '✅ Listo. Este chat recibirá los avisos de ' || coalesce(v_name, 'tu negocio') || ': citas nuevas, reagendadas y canceladas.');
end;
$$;

revoke all on function public.telegram_handle_update(text, jsonb) from public, anon, authenticated;
grant execute on function public.telegram_handle_update(text, jsonb) to anon;

-- Estado de los avisos para el panel: ¿está disponible el bot?, ¿hay un código esperando? y chats conectados
create or replace function public.get_telegram_status(p_business uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bot text;
  v_has_token boolean;
  v_has_secret boolean;
begin
  if not public.is_business_admin(p_business) then
    raise exception 'forbidden';
  end if;

  select exists (select 1 from vault.decrypted_secrets s where s.name = 'telegram_bot_token' and s.decrypted_secret <> '') into v_has_token;
  select exists (select 1 from vault.decrypted_secrets s where s.name = 'telegram_webhook_secret' and s.decrypted_secret <> '') into v_has_secret;
  select nullif(btrim(s.decrypted_secret), '') into v_bot from vault.decrypted_secrets s where s.name = 'telegram_bot_username' limit 1;

  return jsonb_build_object(
    'configured', (v_has_token and v_has_secret and v_bot is not null),
    'bot', v_bot,
    'codePending', exists (select 1 from public.telegram_link_codes c where c.business_id = p_business and c.expires_at > now()),
    'chats', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'label', n.label, 'createdAt', n.created_at) order by n.created_at)
      from public.notify_chats n
      where n.business_id = p_business
    ), '[]'::jsonb)
  );
end;
$$;

-- Crea un código de un solo uso (vale 15 minutos) para conectar un Telegram a este negocio
create or replace function public.create_telegram_link_code(p_business uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bot text;
  v_code text;
  v_expires timestamptz := now() + interval '15 minutes';
begin
  if not public.is_business_admin(p_business) then
    raise exception 'forbidden';
  end if;

  select nullif(btrim(s.decrypted_secret), '') into v_bot from vault.decrypted_secrets s where s.name = 'telegram_bot_username' limit 1;
  if v_bot is null
     or not exists (select 1 from vault.decrypted_secrets s where s.name = 'telegram_bot_token' and s.decrypted_secret <> '')
     or not exists (select 1 from vault.decrypted_secrets s where s.name = 'telegram_webhook_secret' and s.decrypted_secret <> '') then
    raise exception 'telegram_not_configured';
  end if;

  v_code := upper(
    substr(replace(gen_random_uuid()::text, '-', ''), 1, 8) ||
    substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)
  );

  insert into public.telegram_link_codes (business_id, code, expires_at)
  values (p_business, v_code, v_expires)
  on conflict (business_id) do update
    set code = excluded.code, expires_at = excluded.expires_at, created_at = now();

  return jsonb_build_object('code', v_code, 'bot', v_bot, 'expiresAt', v_expires);
end;
$$;

-- Quitar un chat conectado desde el panel (solo del propio negocio)
create or replace function public.remove_telegram_chat(p_business uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_business_admin(p_business) then
    raise exception 'forbidden';
  end if;

  delete from public.notify_chats where id = p_id and business_id = p_business;
end;
$$;

-- Manda un aviso de prueba a los chats conectados; regresa cuántos son
create or replace function public.send_telegram_test(p_business uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
  v_name text;
begin
  if not public.is_business_admin(p_business) then
    raise exception 'forbidden';
  end if;

  select count(*) into v_count from public.notify_chats n where n.business_id = p_business;
  if v_count = 0 then
    return 0;
  end if;

  select b.name into v_name from public.businesses b where b.id = p_business;
  perform public.send_telegram(p_business,
    '🔔 Aviso de prueba de ' || coalesce(v_name, 'tu negocio') || E'\nAsí te llegarán las citas nuevas, reagendadas y canceladas.');
  return v_count;
end;
$$;

revoke all on function public.get_telegram_status(uuid) from public, anon, authenticated;
revoke all on function public.create_telegram_link_code(uuid) from public, anon, authenticated;
revoke all on function public.remove_telegram_chat(uuid, uuid) from public, anon, authenticated;
revoke all on function public.send_telegram_test(uuid) from public, anon, authenticated;
grant execute on function public.get_telegram_status(uuid) to authenticated;
grant execute on function public.create_telegram_link_code(uuid) to authenticated;
grant execute on function public.remove_telegram_chat(uuid, uuid) to authenticated;
grant execute on function public.send_telegram_test(uuid) to authenticated;

-- 9) DAR DE ALTA UN NEGOCIO NUEVO ------------------------------------------
-- Solo se usa desde el editor SQL (la app no puede llamarla). Crea el negocio,
-- su horario por defecto, unos servicios de ejemplo según el giro (se editan
-- desde el panel) y, si se da el correo, al administrador.

create or replace function public.create_business(
  p_slug text,
  p_name text,
  p_category text default 'otro',
  p_whatsapp text default '',
  p_admin_email text default null,
  p_address text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_digits text;
  v_category text;
  v_starter jsonb;
begin
  v_digits := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  -- Número de México de 10 dígitos: se le agrega la lada 52
  if length(v_digits) = 10 then
    v_digits := '52' || v_digits;
  end if;
  v_category := coalesce(nullif(lower(trim(p_category)), ''), 'otro');

  insert into public.businesses (slug, name, category, tagline, whatsapp_number, display_phone, address)
  values (
    lower(trim(p_slug)),
    trim(p_name),
    v_category,
    'Reserva tu cita en menos de un minuto.',
    v_digits,
    case when length(v_digits) >= 10
      then regexp_replace(right(v_digits, 10), '^(\d{2})(\d{4})(\d{4})$', '\1 \2 \3')
      else '' end,
    coalesce(trim(p_address), '')
  )
  returning id into v_id;

  v_starter := case v_category
    when 'barberia' then
      '[{"t":"Corte de cabello","p":150,"d":30,"x":"Clásico o moderno"},{"t":"Arreglo de barba","p":100,"d":20,"x":"Perfilado con toalla caliente"},{"t":"Corte y barba","p":220,"d":50,"x":"El combo completo"}]'
    when 'spa' then
      '[{"t":"Masaje relajante","p":600,"d":60,"x":"Descontractura y relajación"},{"t":"Facial hidratante","p":450,"d":45,"x":"Limpieza e hidratación"},{"t":"Masaje con piedras calientes","p":850,"d":75,"x":"Relajación profunda"}]'
    when 'dentista' then
      '[{"t":"Consulta de valoración","p":400,"d":30,"x":"Revisión y plan de tratamiento"},{"t":"Limpieza dental","p":600,"d":45,"x":"Profilaxis y pulido"},{"t":"Blanqueamiento dental","p":2500,"d":60,"x":"Un tono más claro en una sesión"}]'
    when 'nutriologo' then
      '[{"t":"Primera consulta","p":700,"d":60,"x":"Valoración y plan de alimentación"},{"t":"Consulta de seguimiento","p":450,"d":30,"x":"Ajustes y avances"}]'
    when 'medico' then
      '[{"t":"Consulta general","p":500,"d":30,"x":"Revisión y diagnóstico"},{"t":"Consulta de seguimiento","p":350,"d":20,"x":"Control y resultados"}]'
    when 'estetica' then
      '[{"t":"Corte de cabello","p":250,"d":45,"x":"Corte y peinado"},{"t":"Manicure","p":200,"d":45,"x":"Cuidado y esmaltado"},{"t":"Tinte","p":800,"d":120,"x":"Color completo"}]'
    when 'estudio' then
      '[{"t":"Clase grupal","p":150,"d":60,"x":"Cupo limitado, cada quien con su lugar"},{"t":"Clase privada","p":300,"d":60,"x":"Atención 1 a 1 a tu ritmo"}]'
    else
      '[{"t":"Consulta o servicio","p":300,"d":30,"x":"Edita este servicio desde tu panel"}]'
  end::jsonb;

  insert into public.services (business_id, title, price, duration_minutes, description, sort_order)
  select v_id, e.x ->> 't', (e.x ->> 'p')::integer, (e.x ->> 'd')::integer, e.x ->> 'x', e.n::integer
  from jsonb_array_elements(v_starter) with ordinality as e(x, n);

  if p_admin_email is not null and length(trim(p_admin_email)) > 0 then
    insert into public.admins (business_id, email) values (v_id, lower(trim(p_admin_email)));
  end if;

  return v_id;
end;
$$;

revoke all on function public.create_business(text, text, text, text, text, text) from public, anon, authenticated;

-- Servicios de ejemplo del negocio demo (solo si todavía no tiene)
insert into public.services (business_id, title, price, duration_minutes, description, sort_order)
select b.id, v.title, v.price, v.duration_minutes, v.description, v.sort_order
from public.businesses b,
  (values
    ('Corte de cabello', 150, 30, 'Clásico o moderno, con máquina y tijera', 1),
    ('Arreglo de barba', 100, 20, 'Perfilado con navaja y toalla caliente', 2),
    ('Paquete novio', 800, 120, 'Corte, barba, limpieza facial y peinado', 3),
    ('Limpieza facial', 250, 45, 'Mascarilla negra y vapor caliente', 4)
  ) as v(title, price, duration_minutes, description, sort_order)
where b.slug = 'demo-barberia'
  and not exists (select 1 from public.services s where s.business_id = b.id);

-- 10) COMPATIBILIDAD CON LA VERSIÓN ANTERIOR (de una sola barbería) --------
-- La página anterior llama a estas funciones sin indicar negocio: aquí apuntan
-- al negocio "demo-barberia" para que la página ya publicada siga funcionando
-- mientras se publica la nueva. Cuando ya no se use la versión anterior se
-- pueden borrar (ver README).

create or replace function public.legacy_business_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.businesses where slug = 'demo-barberia';
$$;

revoke all on function public.legacy_business_id() from public, anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_business_admin(public.legacy_business_id());
$$;

create or replace function public.get_taken_slots(p_from date default current_date)
returns table (booking_date date, time_slot text, total_duration integer)
language sql
stable
security definer
set search_path = public
as $$
  select * from public.get_taken_slots(public.legacy_business_id(), p_from);
$$;

create or replace function public.create_booking(
  p_name text,
  p_phone text,
  p_service_ids uuid[],
  p_date date,
  p_time_slot text
)
returns uuid
language sql
security definer
set search_path = public
as $$
  select public.create_booking(public.legacy_business_id(), p_name, p_phone, p_service_ids, p_date, p_time_slot);
$$;

create or replace function public.get_my_bookings(p_phone text)
returns table (
  id uuid,
  booking_date date,
  time_slot text,
  services jsonb,
  total_price integer,
  total_duration integer
)
language sql
stable
security definer
set search_path = public
as $$
  select m.id, m.booking_date, m.time_slot, m.services, m.total_price, m.total_duration
  from public.get_my_bookings(public.legacy_business_id(), p_phone) m;
$$;

create or replace function public.cancel_my_booking(p_booking_id uuid, p_phone text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select public.cancel_my_booking(public.legacy_business_id(), p_booking_id, p_phone);
$$;

-- Dic 2026: la página ya no usa estas funciones de la versión anterior, así que se dejan cerradas
-- (nadie puede llamarlas desde internet). Siguen existiendo por si hace falta consultarlas.
revoke all on function public.is_admin() from public, anon, authenticated;
revoke all on function public.get_taken_slots(date) from public, anon, authenticated;
revoke all on function public.create_booking(text, text, uuid[], date, text) from public, anon, authenticated;
revoke all on function public.get_my_bookings(text) from public, anon, authenticated;
revoke all on function public.cancel_my_booking(uuid, text) from public, anon, authenticated;

-- Ya no se usa: ahora el aviso lleva el negocio
drop function if exists public.send_telegram(text);

-- 11) TICKET DE LA CITA: FOLIO, VERLA Y REAGENDAR --------------------------
-- Cada cita recibe un folio de 4 letras (sin I, L, O ni Q, que se confunden), único por negocio.

create or replace function public.gen_folio(p_business uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_letters constant text := 'ABCDEFGHJKMNPRSTUVWXYZ';
  v_folio text;
  v_try integer := 0;
  v_len integer := 4;
  i integer;
begin
  -- un candado por negocio para que dos citas a la vez no saquen el mismo folio
  perform pg_advisory_xact_lock(hashtext('folio:' || p_business::text));
  loop
    v_try := v_try + 1;
    if v_try > 30 then v_len := 5; end if;
    v_folio := '';
    for i in 1..v_len loop
      v_folio := v_folio || substr(v_letters, 1 + floor(random() * length(v_letters))::integer, 1);
    end loop;
    exit when not exists (select 1 from public.bookings where business_id = p_business and folio = v_folio);
  end loop;
  return v_folio;
end;
$$;

revoke all on function public.gen_folio(uuid) from public, anon, authenticated;

create or replace function public.bookings_set_folio()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.folio is null then
    new.folio := public.gen_folio(new.business_id);
  end if;
  return new;
end;
$$;

revoke all on function public.bookings_set_folio() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'bookings_set_folio_insert' and tgrelid = 'public.bookings'::regclass
  ) then
    create trigger bookings_set_folio_insert
      before insert on public.bookings
      for each row execute function public.bookings_set_folio();
  end if;
end;
$$;

-- Las citas que ya existían reciben su folio
update public.bookings set folio = public.gen_folio(business_id) where folio is null;

-- Los datos del ticket de las citas de un celular (de hoy en adelante). Igual que get_my_bookings,
-- pero agrega folio, dirección y mapa de la sucursal, el profesional y si ya aceptó el deslinde. No regresa nombre ni celular.
-- Cambió la lista de datos (ahora dice el estado de la cita): se quita la versión anterior
drop function if exists public.get_my_tickets(uuid, text);

create or replace function public.get_my_tickets(p_business uuid, p_phone text)
returns table (
  id uuid,
  booking_date date,
  time_slot text,
  services jsonb,
  total_price integer,
  total_duration integer,
  location_id uuid,
  location_name text,
  location_address text,
  location_maps_url text,
  folio text,
  waiver_accepted boolean,
  professional_id uuid,
  professional_name text,
  status text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_digits text;
begin
  v_digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(v_digits) < 10 or length(v_digits) > 15 then
    raise exception 'invalid_phone';
  end if;

  return query
    select b.id, b.booking_date, b.time_slot, b.services, b.total_price, b.total_duration,
           b.location_id, l.name, l.address, l.maps_url, b.folio, (b.waiver_accepted_at is not null),
           b.professional_id, pr.name, b.status
    from public.bookings b
    left join public.locations l on l.id = b.location_id
    left join public.professionals pr on pr.id = b.professional_id
    where b.business_id = p_business
      and right(regexp_replace(b.customer_phone, '\D', '', 'g'), 10) = right(v_digits, 10)
      and b.booking_date >= (now() at time zone 'America/Mexico_City')::date
    order by b.booking_date, b.time_slot;
end;
$$;

revoke all on function public.get_my_tickets(uuid, text) from public, anon, authenticated;
grant execute on function public.get_my_tickets(uuid, text) to anon, authenticated;

-- Reagendar: cambia el día y la hora de una cita (mismos servicios y sucursal) validando todo igual que
-- una cita nueva. Quita la anterior y crea la nueva en una sola operación: si el nuevo horario no se puede,
-- la cita anterior se conserva. El folio no cambia. Avisa por Telegram (un solo mensaje).
create or replace function public.reschedule_my_booking(
  p_business uuid,
  p_booking_id uuid,
  p_phone text,
  p_date date,
  p_time_slot text,
  p_waiver boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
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

  -- create_booking avisaría "Nueva cita"; aquí se manda un solo aviso de reagendado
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

  -- conserva el folio de la cita original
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
    E'📱 ' || v_old.customer_phone
  );

  return v_new;
end;
$$;

revoke all on function public.reschedule_my_booking(uuid, uuid, text, date, text, boolean) from public, anon, authenticated;
grant execute on function public.reschedule_my_booking(uuid, uuid, text, date, text, boolean) to anon, authenticated;

-- 12) TOURS: SALIDAS CON FECHA, BOLETOS (ADULTO / NIÑO) Y CUPO POR SALIDA ---------------
-- Para negocios de recorridos (giro "tours"). En vez de una agenda con horas libres, el negocio da de alta
-- "salidas": un tour en una fecha y hora fijas, con su cupo y su punto de encuentro. El cliente elige la salida
-- y cuántos boletos (adultos y, si el tour lo tiene, niños). Cada boleto ocupa un lugar.
-- La reserva se guarda en "bookings" como cualquier cita (folio, ticket, panel, Telegram y Mis reservas siguen igual).

-- Looks "lente" (ciudad de noche y fotografía, para los tours), "oro" (negro y dorado, para salones de belleza)
-- y "ambar" (cacao, vino y luz ámbar de estudio, para C.A.M.I Interlomas)
alter table public.businesses drop constraint if exists businesses_theme_check;
alter table public.businesses add constraint businesses_theme_check
  check (theme in ('', 'barberia', 'spa', 'clinica', 'natural', 'esencia', 'tinta', 'lente', 'oro', 'ambar'));

-- Inglés (opcional): si está activo, la página del negocio muestra el botón ES / EN.
-- tagline_en: la frase de la portada en inglés (en blanco se usa la de español).
alter table public.businesses add column if not exists english boolean not null default false;
alter table public.businesses add column if not exists tagline_en text not null default ''
  check (char_length(tagline_en) <= 300);

-- Datos extra del servicio (en los tours, cada servicio es un recorrido):
--   child_price: precio del boleto de niño (vacío = el tour no tiene boleto de niño)
--   child_label: quiénes pagan boleto de niño ("7 a 15 años")
--   title_en / description_en: nombre y descripción en inglés (en blanco se usan los de español)
--   stops: lugares que se visitan, en orden (se muestran como lista)
--   photo_url: foto de portada del tour (link, archivo de la app o foto subida desde el panel)
alter table public.services add column if not exists child_price integer check (child_price is null or child_price >= 0);
alter table public.services add column if not exists child_label text not null default '' check (char_length(child_label) <= 60);
alter table public.services add column if not exists title_en text not null default '' check (char_length(title_en) <= 120);
alter table public.services add column if not exists description_en text not null default '' check (char_length(description_en) <= 600);
alter table public.services add column if not exists stops text[] not null default '{}' check (cardinality(stops) <= 20);
alter table public.services add column if not exists photo_url text not null default '' check (
  char_length(photo_url) <= 150000 and (
    photo_url = ''
    or photo_url ~* '^https?://[^ ]+$'
    or photo_url ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'
    or photo_url ~ '^[A-Za-z0-9_./-]+$'
  )
);

-- Salidas: un tour en una fecha y hora, con su cupo. location_id vacío = el punto de encuentro del tour.
create table if not exists public.departures (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  location_id uuid references public.locations(id) on delete set null,
  departure_date date not null,
  time_slot text not null check (time_slot ~ '^[0-2][0-9]:[0-5][0-9]$'),
  capacity integer not null default 20 check (capacity between 1 and 500),
  note text not null default '' check (char_length(note) <= 120),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (service_id, departure_date, time_slot)
);
create index if not exists departures_business_date_idx on public.departures (business_id, departure_date);

-- La reserva de un tour guarda su salida y cuántas personas van (cada una ocupa un lugar)
alter table public.bookings add column if not exists departure_id uuid references public.departures(id) on delete set null;
alter table public.bookings add column if not exists adults integer not null default 1 check (adults between 0 and 500);
alter table public.bookings add column if not exists children integer not null default 0 check (children between 0 and 500);
alter table public.bookings add column if not exists party_size integer not null default 1 check (party_size between 1 and 500);
create index if not exists bookings_departure_idx on public.bookings (departure_id);

alter table public.departures enable row level security;

-- Las salidas las ve cualquiera (fecha, hora y cupo son públicos); solo el admin de ese negocio las crea y cambia.
-- Una salida con reservas no se borra: se oculta (active = false).
drop policy if exists "departures_select" on public.departures;
create policy "departures_select" on public.departures
  for select to anon, authenticated using (true);

drop policy if exists "departures_insert" on public.departures;
create policy "departures_insert" on public.departures
  for insert to authenticated with check (
    public.is_business_admin(business_id)
    and exists (select 1 from public.services s where s.id = departures.service_id and s.business_id = departures.business_id)
    and (location_id is null or exists (
      select 1 from public.locations l where l.id = departures.location_id and l.business_id = departures.business_id))
  );

drop policy if exists "departures_update" on public.departures;
create policy "departures_update" on public.departures
  for update to authenticated
  using (public.is_business_admin(business_id))
  with check (
    public.is_business_admin(business_id)
    and (location_id is null or exists (
      select 1 from public.locations l where l.id = departures.location_id and l.business_id = departures.business_id))
  );

drop policy if exists "departures_delete" on public.departures;
create policy "departures_delete" on public.departures
  for delete to authenticated using (
    public.is_business_admin(business_id)
    and not exists (select 1 from public.bookings b where b.departure_id = departures.id)
  );

revoke all on public.departures from anon, authenticated;
grant select on public.departures to anon, authenticated;
grant insert, delete on public.departures to authenticated;
grant update (location_id, departure_date, time_slot, capacity, note, active) on public.departures to authenticated;
grant update (title, price, duration_minutes, description, sort_order, location_id,
  child_price, child_label, title_en, description_en, stops, photo_url) on public.services to authenticated;

-- Salidas próximas con cuántos lugares ya están ocupados (sin datos de quién reservó).
-- Solo las activas y que todavía no salen (hora de la Ciudad de México).
create or replace function public.get_departures(p_business uuid)
returns table (
  id uuid,
  service_id uuid,
  location_id uuid,
  departure_date date,
  time_slot text,
  capacity integer,
  note text,
  seats_taken integer
)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.service_id, d.location_id, d.departure_date, d.time_slot, d.capacity, d.note,
         coalesce((select sum(b.party_size) from public.bookings b where b.departure_id = d.id), 0)::integer
  from public.departures d
  where d.business_id = p_business
    and d.active
    and (d.departure_date > (now() at time zone 'America/Mexico_City')::date
         or (d.departure_date = (now() at time zone 'America/Mexico_City')::date
             and d.time_slot > to_char(now() at time zone 'America/Mexico_City', 'HH24:MI')))
    and d.departure_date <= (now() at time zone 'America/Mexico_City')::date + 366
  order by d.departure_date, d.time_slot;
$$;

revoke all on function public.get_departures(uuid) from public, anon, authenticated;
grant execute on function public.get_departures(uuid) to anon, authenticated;

-- Reservar lugares en una salida. El precio lo calcula el servidor (adultos × precio + niños × precio de niño).
-- Errores: business_not_found, invalid_name, invalid_phone, invalid_departure, departure_closed, invalid_tickets,
-- waiver_required, too_many_bookings, not_enough_seats.
create or replace function public.create_tour_booking(
  p_business uuid,
  p_name text,
  p_phone text,
  p_departure uuid,
  p_adults integer,
  p_children integer default 0,
  p_waiver boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_digits text;
  v_dep public.departures%rowtype;
  v_svc public.services%rowtype;
  v_set public.settings%rowtype;
  v_adults integer := coalesce(p_adults, 0);
  v_children integer := coalesce(p_children, 0);
  v_party integer;
  v_taken integer;
  v_active integer;
  v_now timestamp := now() at time zone 'America/Mexico_City';
begin
  if not exists (select 1 from public.businesses where id = p_business and active) then
    raise exception 'business_not_found';
  end if;

  if p_name is null or length(trim(p_name)) = 0 or length(p_name) > 120 then
    raise exception 'invalid_name';
  end if;

  v_digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(v_digits) < 10 or length(v_digits) > 15 then
    raise exception 'invalid_phone';
  end if;

  select * into v_dep from public.departures where id = p_departure and business_id = p_business and active;
  if not found then
    raise exception 'invalid_departure';
  end if;

  if v_dep.departure_date < v_now::date
     or (v_dep.departure_date = v_now::date and v_dep.time_slot <= to_char(v_now, 'HH24:MI')) then
    raise exception 'departure_closed';
  end if;

  select * into v_svc from public.services where id = v_dep.service_id and business_id = p_business;
  if not found then
    raise exception 'invalid_departure';
  end if;

  -- Boletos: al menos uno; niños solo si el tour tiene precio de niño
  v_party := v_adults + v_children;
  if v_adults < 0 or v_children < 0 or v_party < 1 or v_party > 50
     or (v_children > 0 and v_svc.child_price is null) then
    raise exception 'invalid_tickets';
  end if;

  select * into v_set from public.settings where business_id = p_business;
  if coalesce(v_set.waiver_enabled, false) and not coalesce(p_waiver, false) then
    raise exception 'waiver_required';
  end if;

  -- Límite de reservas próximas por celular (igual que las citas)
  perform pg_advisory_xact_lock(hashtext('phone:' || p_business::text || ':' || right(v_digits, 10)));
  select count(*) into v_active
  from public.bookings b
  where b.business_id = p_business
    and right(regexp_replace(b.customer_phone, '\D', '', 'g'), 10) = right(v_digits, 10)
    and b.booking_date >= v_now::date;
  if v_active >= coalesce(v_set.max_bookings_per_phone, 3) then
    raise exception 'too_many_bookings';
  end if;

  -- Una reserva a la vez por salida, para que dos personas no se queden con los últimos lugares
  perform pg_advisory_xact_lock(hashtext('departure:' || v_dep.id::text));
  select coalesce(sum(b.party_size), 0) into v_taken from public.bookings b where b.departure_id = v_dep.id;
  if v_taken + v_party > v_dep.capacity then
    raise exception 'not_enough_seats';
  end if;

  insert into public.bookings (
    business_id, customer_name, customer_phone, services, total_price, total_duration, booking_date, time_slot,
    location_id, waiver_accepted_at, departure_id, adults, children, party_size
  ) values (
    p_business, trim(p_name), trim(p_phone),
    jsonb_build_array(jsonb_build_object(
      'id', v_svc.id,
      'title', v_svc.title,
      'price', v_svc.price,
      'durationMinutes', v_svc.duration_minutes,
      'description', v_svc.description,
      'childPrice', v_svc.child_price
    )),
    v_adults * v_svc.price + v_children * coalesce(v_svc.child_price, 0),
    v_svc.duration_minutes,
    v_dep.departure_date, v_dep.time_slot,
    coalesce(v_dep.location_id, v_svc.location_id),
    case when coalesce(v_set.waiver_enabled, false) then now() else null end,
    v_dep.id, v_adults, v_children, v_party
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.create_tour_booking(uuid, text, text, uuid, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.create_tour_booking(uuid, text, text, uuid, integer, integer, boolean) to anon, authenticated;

-- "2 adultos, 1 niño" (para los avisos de Telegram)
create or replace function public.party_line_es(p_adults integer, p_children integer)
returns text
language sql
immutable
as $$
  select concat_ws(', ',
    case when coalesce(p_adults, 0) > 0 then p_adults || case when p_adults = 1 then ' adulto' else ' adultos' end end,
    case when coalesce(p_children, 0) > 0 then p_children || case when p_children = 1 then ' niño' else ' niños' end end);
$$;

-- Aviso de reserva nueva: en los tours dice cuántas personas van
create or replace function public.notify_new_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if coalesce(current_setting('app.skip_notify', true), '') = '1' then
    return new;
  end if;

  select name into v_name from public.businesses where id = new.business_id;

  perform public.send_telegram(
    new.business_id,
    case when new.departure_id is not null then E'🎟 Nueva reserva · ' else E'💈 Nueva cita · ' end || coalesce(v_name, '') || E'\n' ||
    E'👤 ' || new.customer_name || E'\n' ||
    E'📅 ' || public.format_slot_es(new.booking_date, new.time_slot) || E'\n' ||
    case when new.departure_id is not null then E'🗺 ' else E'✂️ ' end ||
      coalesce((select string_agg(e ->> 'title', ', ') from jsonb_array_elements(new.services) e), '') || E'\n' ||
    case when new.departure_id is not null then E'👥 ' || public.party_line_es(new.adults, new.children) || E'\n' else '' end ||
    E'💵 $' || to_char(new.total_price, 'FM999,999,990') || E'\n' ||
    coalesce(E'📍 ' || (select l.name from public.locations l where l.id = new.location_id) || E'\n', '') ||
    coalesce(E'🧑 Con ' || (select pr.name from public.professionals pr where pr.id = new.professional_id) || E'\n', '') ||
    coalesce(E'🎟 Folio ' || new.folio || E'\n', '') ||
    E'📱 ' || new.customer_phone
  );
  return new;
exception when others then
  return new;
end;
$$;

revoke all on function public.notify_new_booking() from public, anon, authenticated;

-- Cancelar: igual que antes, y en los tours el aviso dice cuántas personas iban (sus lugares se liberan solos)
create or replace function public.cancel_my_booking(p_business uuid, p_booking_id uuid, p_phone text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_digits text;
  v_row public.bookings%rowtype;
  v_name text;
begin
  v_digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(v_digits) < 10 or length(v_digits) > 15 then
    raise exception 'invalid_phone';
  end if;

  delete from public.bookings b
  where b.id = p_booking_id
    and b.business_id = p_business
    and right(regexp_replace(b.customer_phone, '\D', '', 'g'), 10) = right(v_digits, 10)
    and b.booking_date >= (now() at time zone 'America/Mexico_City')::date
  returning b.* into v_row;

  if not found then
    return false;
  end if;

  select name into v_name from public.businesses where id = p_business;

  perform public.send_telegram(
    p_business,
    case when v_row.departure_id is not null then E'❌ Reserva cancelada por el cliente · ' else E'❌ Cita cancelada por el cliente · ' end ||
      coalesce(v_name, '') || E'\n' ||
    E'👤 ' || v_row.customer_name || E'\n' ||
    E'📅 ' || public.format_slot_es(v_row.booking_date, v_row.time_slot) || E'\n' ||
    case when v_row.departure_id is not null then E'🗺 ' else E'✂️ ' end ||
      coalesce((select string_agg(e ->> 'title', ', ') from jsonb_array_elements(v_row.services) e), '') || E'\n' ||
    case when v_row.departure_id is not null then E'👥 ' || public.party_line_es(v_row.adults, v_row.children) || E'\n' else '' end ||
    coalesce(E'📍 ' || (select l.name from public.locations l where l.id = v_row.location_id) || E'\n', '') ||
    coalesce(E'🧑 Con ' || (select pr.name from public.professionals pr where pr.id = v_row.professional_id) || E'\n', '') ||
    coalesce(E'🎟 Folio ' || v_row.folio || E'\n', '') ||
    E'📱 ' || v_row.customer_phone
  );

  return true;
end;
$$;

revoke all on function public.cancel_my_booking(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_my_booking(uuid, uuid, text) to anon, authenticated;

-- El ticket ahora dice si es la reserva de un tour y cuántas personas van
drop function if exists public.get_my_tickets(uuid, text);

create or replace function public.get_my_tickets(p_business uuid, p_phone text)
returns table (
  id uuid,
  booking_date date,
  time_slot text,
  services jsonb,
  total_price integer,
  total_duration integer,
  location_id uuid,
  location_name text,
  location_address text,
  location_maps_url text,
  folio text,
  waiver_accepted boolean,
  professional_id uuid,
  professional_name text,
  status text,
  departure_id uuid,
  adults integer,
  children integer,
  party_size integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_digits text;
begin
  v_digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(v_digits) < 10 or length(v_digits) > 15 then
    raise exception 'invalid_phone';
  end if;

  return query
    select b.id, b.booking_date, b.time_slot, b.services, b.total_price, b.total_duration,
           b.location_id, l.name, l.address, l.maps_url, b.folio, (b.waiver_accepted_at is not null),
           b.professional_id, pr.name, b.status, b.departure_id, b.adults, b.children, b.party_size
    from public.bookings b
    left join public.locations l on l.id = b.location_id
    left join public.professionals pr on pr.id = b.professional_id
    where b.business_id = p_business
      and right(regexp_replace(b.customer_phone, '\D', '', 'g'), 10) = right(v_digits, 10)
      and b.booking_date >= (now() at time zone 'America/Mexico_City')::date
    order by b.booking_date, b.time_slot;
end;
$$;

revoke all on function public.get_my_tickets(uuid, text) from public, anon, authenticated;
grant execute on function public.get_my_tickets(uuid, text) to anon, authenticated;

-- La reserva de un tour no se reagenda (se cancela y se aparta otra salida): la cita normal sí
create or replace function public.bookings_block_tour_reschedule()
returns trigger
language plpgsql
as $$
begin
  if old.departure_id is not null and coalesce(current_setting('app.skip_notify', true), '') = '1' then
    raise exception 'tour_reschedule';
  end if;
  return old;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'bookings_block_tour_reschedule' and tgrelid = 'public.bookings'::regclass
  ) then
    create trigger bookings_block_tour_reschedule
      before delete on public.bookings
      for each row execute function public.bookings_block_tour_reschedule();
  end if;
end;
$$;

-- 12) SEGURIDAD (dic 2026) ---------------------------------------------------
-- Funciones con la ruta de búsqueda fija (que nadie pueda "disfrazar" una tabla)
alter function public.bookings_set_confirmed_at() set search_path = public, pg_temp;
alter function public.bookings_block_tour_reschedule() set search_path = public, pg_temp;
alter function public.party_line_es(integer, integer) set search_path = public, pg_temp;

-- Freno contra citas falsas en masa: máximo 40 citas (o reservas de tour) nuevas por negocio cada
-- 10 minutos, y máximo 20 servicios por cita. La pantalla muestra "Están entrando muchas citas...".
-- Se agrega al principio de las dos funciones que crean citas; se puede correr varias veces.
create index if not exists bookings_business_created_idx on public.bookings (business_id, created_at desc);

do $$
declare
  d text;
  anchor text := E'    raise exception ''business_not_found'';\n  end if;';
begin
  d := pg_get_functiondef('public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)'::regprocedure);
  if position('rate_limited' in d) = 0 then
    if position(anchor in d) = 0 then
      raise exception 'No encontre el punto de insercion en create_booking';
    end if;
    d := replace(d, anchor, anchor || E'\n\n'
      || E'  if cardinality(coalesce(p_service_ids, ''{}''::uuid[])) > 20 then\n'
      || E'    raise exception ''invalid_services'';\n'
      || E'  end if;\n\n'
      || E'  -- Freno anti-abuso: maximo 40 citas nuevas por negocio cada 10 minutos\n'
      || E'  if (select count(*) from public.bookings b0 where b0.business_id = p_business and b0.created_at > now() - interval ''10 minutes'') >= 40 then\n'
      || E'    raise exception ''rate_limited'';\n'
      || E'  end if;');
    execute d;
  end if;

  d := pg_get_functiondef('public.create_tour_booking(uuid,text,text,uuid,integer,integer,boolean)'::regprocedure);
  if position('rate_limited' in d) = 0 then
    if position(anchor in d) = 0 then
      raise exception 'No encontre el punto de insercion en create_tour_booking';
    end if;
    d := replace(d, anchor, anchor || E'\n\n'
      || E'  -- Freno anti-abuso: maximo 40 reservas nuevas por negocio cada 10 minutos\n'
      || E'  if (select count(*) from public.bookings b0 where b0.business_id = p_business and b0.created_at > now() - interval ''10 minutes'') >= 40 then\n'
      || E'    raise exception ''rate_limited'';\n'
      || E'  end if;');
    execute d;
  end if;
end;
$$;


-- =====================================================================
-- 13) CAPTCHA EN LAS RESERVAS (Cloudflare Turnstile)  -- ACTIVAR AL FINAL
-- =====================================================================
-- Con el CAPTCHA activo, las reservas del público ya no llaman directo a la base de datos: pasan por la
-- función supabase/functions/reservar, que confirma con Cloudflare que las hizo una persona y luego
-- llama a create_booking / create_tour_booking con la llave de servicio.
--
-- Orden (importa: si se cierra la base antes de que la app nueva esté en vivo, las reservas fallan):
--   1. Crear el widget en Cloudflare › Turnstile (modo Managed, con el dominio de la app).
--   2. Guardar el secreto en Supabase › Edge Functions › Secrets con el nombre TURNSTILE_SECRET_KEY.
--   3. Publicar la función supabase/functions/reservar SIN verificación JWT.
--   4. Poner la llave del sitio en TURNSTILE_SITE_KEY (constants.ts) y desplegar la app.
--      Probar una reserva de verdad en el celular.
--   5. Solo entonces, correr esto para cerrar la puerta directa:
--
--   revoke execute on function public.create_booking(uuid, text, text, uuid[], date, text, uuid, boolean, uuid)
--     from public, anon, authenticated;
--   revoke execute on function public.create_tour_booking(uuid, text, text, uuid, integer, integer, boolean)
--     from public, anon, authenticated;
--
-- Para volver atrás (por ejemplo, si Cloudflare tiene una falla), se devuelve el permiso:
--
--   grant execute on function public.create_booking(uuid, text, text, uuid[], date, text, uuid, boolean, uuid)
--     to anon, authenticated;
--   grant execute on function public.create_tour_booking(uuid, text, text, uuid, integer, integer, boolean)
--     to anon, authenticated;


-- =====================================================================
-- 14) ÍNDICES PARA LAS SEDES (location_id)
-- =====================================================================
-- Hacen más rápido borrar o consultar una sede cuando ya hay muchas citas, servicios o salidas.
-- Es seguro repetirlo.
create index if not exists bookings_location_idx      on public.bookings (location_id);
create index if not exists departures_location_idx    on public.departures (location_id);
create index if not exists professionals_location_idx on public.professionals (location_id);
create index if not exists services_location_idx      on public.services (location_id);


-- =====================================================================
-- 15) EL NEGOCIO REAGENDA Y CANCELA (panel y conector de IA)
-- =====================================================================
-- reschedule_booking_core y cancel_booking_core hacen el trabajo y mandan el aviso de Telegram.
-- Nadie las puede llamar desde la app: el panel usa admin_reschedule_booking (revisa que quien llama
-- sea administrador de ese negocio) y el conector de IA (función mcp-demo) las llama con la llave de servicio.
--
-- Reagendar sigue las mismas reglas que una reserva nueva (create_booking): horario, descanso, días libres,
-- lugares y agenda de cada profesional. Conserva folio, servicios, sucursal y deslinde, y se puede cambiar
-- de profesional. La cita vuelve a "Por confirmar" (es una fila nueva, igual que cuando reagenda el cliente).
-- Si el horario nuevo no se puede, la cita queda como estaba. Las reservas de tour no se reagendan.
-- Es seguro repetirlo.

create or replace function public.reschedule_booking_core(
  p_business uuid,
  p_booking_id uuid,
  p_date date,
  p_time_slot text,
  p_professional uuid default null,
  p_by text default 'por el negocio'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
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

  -- Para hoy, solo a una hora que todavía no pasa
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

  -- create_booking avisaría "Nueva cita"; aquí se manda un solo aviso de reagendado
  perform set_config('app.skip_notify', '1', true);

  delete from public.bookings where id = v_old.id;

  -- p_waiver = true porque la cita ya existía; abajo se le deja la fecha de deslinde que tenía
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
    E'📱 ' || v_old.customer_phone
  );

  return v_new;
end;
$$;

create or replace function public.cancel_booking_core(
  p_business uuid,
  p_booking_id uuid,
  p_by text default 'por el negocio'
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.bookings%rowtype;
  v_name text;
begin
  delete from public.bookings b
  where b.id = p_booking_id
    and b.business_id = p_business
    and b.booking_date >= (now() at time zone 'America/Mexico_City')::date
  returning b.* into v_row;

  if not found then
    return false;
  end if;

  select name into v_name from public.businesses where id = p_business;

  perform public.send_telegram(
    p_business,
    case when v_row.departure_id is not null then E'❌ Reserva cancelada ' else E'❌ Cita cancelada ' end ||
      coalesce(p_by, '') || E' · ' || coalesce(v_name, '') || E'\n' ||
    E'👤 ' || v_row.customer_name || E'\n' ||
    E'📅 ' || public.format_slot_es(v_row.booking_date, v_row.time_slot) || E'\n' ||
    case when v_row.departure_id is not null then E'🗺 ' else E'✂️ ' end ||
      coalesce((select string_agg(e ->> 'title', ', ') from jsonb_array_elements(v_row.services) e), '') || E'\n' ||
    case when v_row.departure_id is not null then E'👥 ' || public.party_line_es(v_row.adults, v_row.children) || E'\n' else '' end ||
    coalesce(E'📍 ' || (select l.name from public.locations l where l.id = v_row.location_id) || E'\n', '') ||
    coalesce(E'🧑 Con ' || (select pr.name from public.professionals pr where pr.id = v_row.professional_id) || E'\n', '') ||
    coalesce(E'🎟 Folio ' || v_row.folio || E'\n', '') ||
    E'📱 ' || v_row.customer_phone
  );

  return true;
end;
$$;

-- Lo que llama el panel: solo un administrador de ese negocio
create or replace function public.admin_reschedule_booking(
  p_business uuid,
  p_booking_id uuid,
  p_date date,
  p_time_slot text,
  p_professional uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_business_admin(p_business) then
    raise exception 'not_allowed';
  end if;
  return public.reschedule_booking_core(p_business, p_booking_id, p_date, p_time_slot, p_professional, 'por el negocio');
end;
$$;

revoke all on function public.reschedule_booking_core(uuid, uuid, date, text, uuid, text) from public, anon, authenticated;
grant execute on function public.reschedule_booking_core(uuid, uuid, date, text, uuid, text) to service_role;
revoke all on function public.cancel_booking_core(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_booking_core(uuid, uuid, text) to service_role;
revoke all on function public.admin_reschedule_booking(uuid, uuid, date, text, uuid) from public, anon;
grant execute on function public.admin_reschedule_booking(uuid, uuid, date, text, uuid) to authenticated;

-- =====================================================================
-- 16) PEDIR RESEÑA EN GOOGLE (panel y conector de IA)
-- =====================================================================
-- google_review_url: enlace para que los clientes califiquen al negocio en Google. Lo pega el dueño en
--   Configuración › Reseñas en Google (en su Perfil de Negocio: "Pedir reseñas" y copiar el enlace).
--   Es público como el resto de la configuración (la app lo necesita para armar el mensaje).
-- review_requested_at: cuándo el negocio le pidió la reseña al cliente de esa cita (vacío = todavía no).
--   El panel la marca al tocar "Pedir reseña" (se abre WhatsApp con el mensaje listo) y el conector de IA
--   con pedir_resena. Al reagendar, la cita nueva nace sin marcar.
-- Migración `pedir_resenas` (aplicada en vivo el 10 dic 2026). Es seguro repetirlo.

alter table public.settings add column if not exists google_review_url text not null default '';
alter table public.settings drop constraint if exists settings_google_review_url_check;
alter table public.settings add constraint settings_google_review_url_check
  check (google_review_url = '' or (google_review_url ~* '^https://[^[:space:]]+$' and char_length(google_review_url) <= 500));
grant update (google_review_url) on public.settings to authenticated;

alter table public.bookings add column if not exists review_requested_at timestamptz;
grant update (review_requested_at) on public.bookings to authenticated;


-- =====================================================================
-- 17. REGLAS DE RESERVA POR NEGOCIO: reagendar y compromiso de pago
-- =====================================================================
-- businesses.allow_reschedule (por defecto true): si es false, el cliente ya no puede reagendar por su cuenta.
--   La app oculta el botón "Reagendar" y la base lo exige: reschedule_my_booking responde 'reschedule_disabled'.
--   El negocio sí puede reagendar desde su panel (admin_reschedule_booking no se toca).
-- businesses.commits_payment (por defecto false): si es true, la app avisa al cliente que apartar compromete
--   el pago aunque cancele o no asista (aviso en reservar, en el ticket, en Mis reservas y al cancelar).
--   La app no cobra: el pago se acuerda por WhatsApp con el negocio. Cancelar sigue disponible.
-- Las fija Balam Logic por negocio (Table Editor › businesses); el dueño no las cambia desde su panel.
-- Migración `politica_reservas` (aplicada en vivo el 11 dic 2026; Pole Essence: false y true). Es seguro repetirlo.

alter table public.businesses add column if not exists allow_reschedule boolean not null default true;
alter table public.businesses add column if not exists commits_payment boolean not null default false;

create or replace function public.reschedule_my_booking(p_business uuid, p_booking_id uuid, p_phone text, p_date date, p_time_slot text, p_waiver boolean default false)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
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
    E'📱 ' || v_old.customer_phone
  );

  return v_new;
end;
$function$;

-- Para un negocio con estas reglas (ejemplo):
--   update public.businesses set allow_reschedule = false, commits_payment = true where slug = 'pole-essence';

-- 17) NIVELES DE ACCESO DEL PANEL (Dueño / Gerencia / Recepción) ---------------------
-- Cada correo de la tabla admins tiene un nivel:
--   owner (Dueño):      todo, y además agrega, cambia y quita accesos.
--   manager (Gerencia): la agenda y también servicios, precios, horarios, sucursales, equipo, salidas y avisos de Telegram.
--   reception (Recepción): solo atiende la agenda y los clientes (citas, recordatorios, reseñas, reagendar).
-- Los correos que ya existían quedan como owner (valor por defecto), así nada cambia para ellos.
-- Esta sección va AL FINAL: cambia las reglas de arriba de "cualquier admin" a "Dueño o Gerencia" para la configuración.
-- Las citas (bookings) y admin_reschedule_booking se quedan con is_business_admin: Recepción sí las atiende.
-- Los accesos se manejan desde el panel (Configuración › Accesos), con la función invite-admin
-- (supabase/functions/invite-admin) para mandar el correo de "crear contraseña".
-- Nota: lo que el panel esconde a Recepción (ingresos del Resumen, total gastado por cliente) es solo de pantalla; las citas
-- que Recepción atiende sí traen su precio, porque lo necesita para cobrar.

alter table public.admins add column if not exists role text not null default 'owner';
alter table public.admins add column if not exists created_at timestamptz not null default now();
alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins add constraint admins_role_check check (role in ('owner', 'manager', 'reception'));

-- Nivel de quien tiene la sesión iniciada en ese negocio (null si no es admin de ese negocio)
create or replace function public.my_admin_role(p_business uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select a.role from public.admins a
  where a.business_id = p_business
    and lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1;
$$;

-- Dueño o Gerencia: pueden cambiar servicios, precios, horarios, sucursales, equipo y avisos
create or replace function public.can_manage_business(p_business uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.my_admin_role(p_business) in ('owner', 'manager'), false);
$$;

-- Solo el Dueño: agrega, cambia y quita accesos
create or replace function public.is_business_owner(p_business uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.my_admin_role(p_business) = 'owner', false);
$$;

revoke all on function public.my_admin_role(uuid) from public, anon, authenticated;
revoke all on function public.can_manage_business(uuid) from public, anon, authenticated;
revoke all on function public.is_business_owner(uuid) from public, anon, authenticated;
grant execute on function public.my_admin_role(uuid) to authenticated;
grant execute on function public.can_manage_business(uuid) to authenticated;
grant execute on function public.is_business_owner(uuid) to authenticated;

-- Las tablas de configuración y los avisos de Telegram pasan de "cualquier admin" a "Dueño o Gerencia".
-- Se toma la definición que ya está en la base y solo se cambia la función de permiso (se puede correr varias veces).
do $$
declare
  r record;
  v_using text;
  v_check text;
  v_sql text;
  v_def text;
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and tablename in ('services', 'settings', 'locations', 'professionals', 'departures')
      and (coalesce(qual, '') like '%is_business_admin%' or coalesce(with_check, '') like '%is_business_admin%')
  loop
    v_sql := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if r.qual is not null then
      v_using := replace(r.qual, 'is_business_admin(', 'can_manage_business(');
      v_sql := v_sql || ' using (' || v_using || ')';
    end if;
    if r.with_check is not null then
      v_check := replace(r.with_check, 'is_business_admin(', 'can_manage_business(');
      v_sql := v_sql || ' with check (' || v_check || ')';
    end if;
    execute v_sql;
  end loop;

  for r in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('get_telegram_status', 'create_telegram_link_code', 'remove_telegram_chat', 'send_telegram_test')
  loop
    v_def := pg_get_functiondef(r.oid);
    v_def := replace(v_def, 'public.is_business_admin(p_business)', 'public.can_manage_business(p_business)');
    execute v_def;
  end loop;
end $$;

-- Administrar accesos (solo el Dueño). Nadie cambia ni quita su propio acceso, así que siempre queda al menos un Dueño.

-- Lista de accesos del negocio
create or replace function public.list_business_admins(p_business uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not public.is_business_owner(p_business) then
    raise exception 'forbidden';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object('email', a.email, 'role', a.role, 'createdAt', a.created_at, 'isMe', lower(a.email) = v_me)
      order by case a.role when 'owner' then 0 when 'manager' then 1 else 2 end, a.created_at, a.email
    )
    from public.admins a
    where a.business_id = p_business
  ), '[]'::jsonb);
end;
$$;

-- Agrega un acceso (máximo 10 por negocio). Regresa el correo y el nivel guardados.
create or replace function public.add_business_admin(p_business uuid, p_email text, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  -- se bloquean los accesos del negocio para que dos cambios a la vez no se pisen
  perform 1 from public.admins where business_id = p_business order by email for update;

  if not public.is_business_owner(p_business) then
    raise exception 'forbidden';
  end if;
  if p_role is null or p_role not in ('owner', 'manager', 'reception') then
    raise exception 'invalid_role';
  end if;
  if length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'invalid_email';
  end if;
  if (select count(*) from public.admins where business_id = p_business) >= 10 then
    raise exception 'limit_reached';
  end if;
  if exists (select 1 from public.admins where business_id = p_business and lower(email) = v_email) then
    raise exception 'already_admin';
  end if;

  insert into public.admins (business_id, email, role) values (p_business, v_email, p_role);
  return jsonb_build_object('email', v_email, 'role', p_role);
end;
$$;

-- Cambia el nivel de un acceso (nadie cambia el suyo)
create or replace function public.set_business_admin_role(p_business uuid, p_email text, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  perform 1 from public.admins where business_id = p_business order by email for update;

  if not public.is_business_owner(p_business) then
    raise exception 'forbidden';
  end if;
  if p_role is null or p_role not in ('owner', 'manager', 'reception') then
    raise exception 'invalid_role';
  end if;
  if v_email = v_me then
    raise exception 'cannot_change_self';
  end if;

  update public.admins set role = p_role where business_id = p_business and lower(email) = v_email;
  if not found then
    raise exception 'not_found';
  end if;
  if not exists (select 1 from public.admins where business_id = p_business and role = 'owner') then
    raise exception 'last_owner';
  end if;
end;
$$;

-- Quita un acceso (nadie quita el suyo). La persona ya no puede entrar a este panel.
create or replace function public.remove_business_admin(p_business uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  perform 1 from public.admins where business_id = p_business order by email for update;

  if not public.is_business_owner(p_business) then
    raise exception 'forbidden';
  end if;
  if v_email = v_me then
    raise exception 'cannot_change_self';
  end if;

  delete from public.admins where business_id = p_business and lower(email) = v_email;
  if not found then
    raise exception 'not_found';
  end if;
  if not exists (select 1 from public.admins where business_id = p_business and role = 'owner') then
    raise exception 'last_owner';
  end if;
end;
$$;

revoke all on function public.list_business_admins(uuid) from public, anon, authenticated;
revoke all on function public.add_business_admin(uuid, text, text) from public, anon, authenticated;
revoke all on function public.set_business_admin_role(uuid, text, text) from public, anon, authenticated;
revoke all on function public.remove_business_admin(uuid, text) from public, anon, authenticated;
grant execute on function public.list_business_admins(uuid) to authenticated;
grant execute on function public.add_business_admin(uuid, text, text) to authenticated;
grant execute on function public.set_business_admin_role(uuid, text, text) to authenticated;
grant execute on function public.remove_business_admin(uuid, text) to authenticated;


-- 18) CADENA DE ACCESOS Y NIVEL MAESTRO ------------------------------------------------
-- Cada nivel agrega a los de abajo: Dueño agrega a cualquiera; Gerencia agrega Recepción y Maestro;
-- Recepción agrega Maestro. El nivel Maestro solo se da en negocios de clases (giro estudio).
-- El Maestro está ligado a su ficha de Equipo: ve solo sus citas y edita solo
-- su propia ficha (puesto, foto, horario, descanso y días libres). Los accesos que ya existían no cambian.

create unique index if not exists professionals_business_id_id_idx on public.professionals (business_id, id);

alter table public.admins add column if not exists professional_id uuid;
alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins add constraint admins_role_check check (role in ('owner', 'manager', 'reception', 'teacher'));
alter table public.admins drop constraint if exists admins_professional_fk;
alter table public.admins add constraint admins_professional_fk
  foreign key (business_id, professional_id) references public.professionals (business_id, id) on delete cascade;
alter table public.admins drop constraint if exists admins_teacher_card_check;
alter table public.admins add constraint admins_teacher_card_check check ((role = 'teacher') = (professional_id is not null));
create unique index if not exists admins_professional_idx on public.admins (professional_id) where professional_id is not null;

-- Ficha de Equipo de quien tiene la sesión (solo la tiene el Maestro)
create or replace function public.my_professional(p_business uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select a.professional_id from public.admins a
  where a.business_id = p_business
    and lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1;
$$;

-- Nivel y ficha en una sola respuesta, para el panel
create or replace function public.my_admin_info(p_business uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('role', a.role, 'professionalId', a.professional_id)
  from public.admins a
  where a.business_id = p_business
    and lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1;
$$;

-- ¿Un nivel puede dar, cambiar o quitar acceso de otro? (cada nivel solo maneja los de abajo; el Dueño maneja a todos)
create or replace function public.can_grant_role(p_caller text, p_target text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select case p_caller
    when 'owner' then p_target in ('owner', 'manager', 'reception', 'teacher')
    when 'manager' then p_target in ('reception', 'teacher')
    when 'reception' then p_target = 'teacher'
    else false
  end;
$$;

-- ¿Puede ver y atender esta cita? Todos los niveles menos el Maestro ven todas; el Maestro solo las de su ficha
create or replace function public.can_see_booking(p_business uuid, p_professional uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins a
    where a.business_id = p_business
      and lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (a.role <> 'teacher' or (p_professional is not null and a.professional_id = p_professional))
  );
$$;

revoke all on function public.my_professional(uuid) from public, anon, authenticated;
revoke all on function public.my_admin_info(uuid) from public, anon, authenticated;
revoke all on function public.can_grant_role(text, text) from public, anon, authenticated;
revoke all on function public.can_see_booking(uuid, uuid) from public, anon, authenticated;
grant execute on function public.my_professional(uuid) to authenticated;
grant execute on function public.my_admin_info(uuid) to authenticated;
grant execute on function public.can_see_booking(uuid, uuid) to authenticated;

-- Citas: el Maestro solo ve, confirma, recuerda y cancela las suyas
alter policy "bookings_select" on public.bookings using (public.can_see_booking(business_id, professional_id));
alter policy "bookings_delete" on public.bookings using (public.can_see_booking(business_id, professional_id));
alter policy "bookings_update" on public.bookings
  using (public.can_see_booking(business_id, professional_id))
  with check (public.can_see_booking(business_id, professional_id));

-- Reagendar desde el panel: el Maestro no (lo hace Recepción, Gerencia o el Dueño)
create or replace function public.admin_reschedule_booking(p_business uuid, p_booking_id uuid, p_date date, p_time_slot text, p_professional uuid default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_business_admin(p_business) or public.my_admin_role(p_business) = 'teacher' then
    raise exception 'not_allowed';
  end if;
  return public.reschedule_booking_core(p_business, p_booking_id, p_date, p_time_slot, p_professional, 'por el negocio');
end;
$function$;

-- Equipo: el Maestro edita su propia ficha, pero solo su puesto, foto, horario, descanso y días libres
drop policy if exists "professionals_update_self" on public.professionals;
create policy "professionals_update_self" on public.professionals
  for update to authenticated
  using (public.my_professional(business_id) = id)
  with check (public.my_professional(business_id) = id);

create or replace function public.professionals_guard_teacher()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.my_admin_role(new.business_id) = 'teacher' then
    if new.name is distinct from old.name
       or new.location_id is distinct from old.location_id
       or new.sort_order is distinct from old.sort_order
       or new.active is distinct from old.active
       or new.business_id is distinct from old.business_id then
      raise exception 'forbidden';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists professionals_guard_teacher on public.professionals;
create trigger professionals_guard_teacher
  before update on public.professionals
  for each row execute function public.professionals_guard_teacher();
revoke all on function public.professionals_guard_teacher() from public, anon, authenticated;

-- Administrar accesos, ahora por niveles

drop function if exists public.add_business_admin(uuid, text, text);
drop function if exists public.remove_business_admin(uuid, text);

-- Lista: cada quien ve su propio acceso y los de los niveles que puede manejar
create or replace function public.list_business_admins(p_business uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_role text := public.my_admin_role(p_business);
begin
  if v_role is null or v_role = 'teacher' then
    raise exception 'forbidden';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'email', a.email, 'role', a.role, 'createdAt', a.created_at, 'isMe', lower(a.email) = v_me,
        'professionalId', a.professional_id, 'professionalName', pr.name
      )
      order by case a.role when 'owner' then 0 when 'manager' then 1 when 'reception' then 2 else 3 end, a.created_at, a.email
    )
    from public.admins a
    left join public.professionals pr on pr.id = a.professional_id
    where a.business_id = p_business
      and (lower(a.email) = v_me or public.can_grant_role(v_role, a.role))
  ), '[]'::jsonb);
end;
$$;

-- Agrega un acceso (máximo 30 por negocio).
-- Maestro: se liga a una ficha de Equipo que ya existe (p_professional) o se crea una nueva con p_name y p_title.
create or replace function public.add_business_admin(
  p_business uuid, p_email text, p_role text,
  p_name text default null, p_title text default null, p_professional uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_role text;
  v_card uuid := null;
  v_name text := btrim(coalesce(p_name, ''));
  v_title text := btrim(coalesce(p_title, ''));
begin
  -- se bloquean los accesos del negocio para que dos cambios a la vez no se pisen
  perform 1 from public.admins where business_id = p_business order by email for update;

  v_role := public.my_admin_role(p_business);
  if v_role is null or v_role = 'teacher' then
    raise exception 'forbidden';
  end if;
  if p_role is null or p_role not in ('owner', 'manager', 'reception', 'teacher') then
    raise exception 'invalid_role';
  end if;
  if not public.can_grant_role(v_role, p_role) then
    raise exception 'forbidden';
  end if;
  -- El Maestro es solo de los negocios de clases (spec #25; en el panel, CLASS_CATEGORIES de services/classes.ts).
  -- Va aquí y no en can_grant_role: esa también decide a quién se puede ver y quitar.
  if p_role = 'teacher' and not exists (
    select 1 from public.businesses where id = p_business and category = 'estudio'
  ) then
    raise exception 'invalid_role';
  end if;
  if length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'invalid_email';
  end if;
  if (select count(*) from public.admins where business_id = p_business) >= 30 then
    raise exception 'limit_reached';
  end if;
  if exists (select 1 from public.admins where business_id = p_business and lower(email) = v_email) then
    raise exception 'already_admin';
  end if;

  if p_role = 'teacher' then
    if p_professional is not null then
      if not exists (select 1 from public.professionals where id = p_professional and business_id = p_business) then
        raise exception 'invalid_professional';
      end if;
      if exists (select 1 from public.admins where professional_id = p_professional) then
        raise exception 'professional_taken';
      end if;
      v_card := p_professional;
    else
      if v_name = '' or length(v_name) > 80 then
        raise exception 'invalid_name';
      end if;
      if length(v_title) > 60 then
        raise exception 'invalid_title';
      end if;
      insert into public.professionals (business_id, name, title, sort_order)
      values (p_business, v_name, v_title, coalesce((select max(sort_order) from public.professionals where business_id = p_business), 0) + 1)
      returning id into v_card;
    end if;
  end if;

  insert into public.admins (business_id, email, role, professional_id) values (p_business, v_email, p_role, v_card);
  return jsonb_build_object('email', v_email, 'role', p_role, 'professionalId', v_card);
end;
$$;

-- Cambia el nivel de un acceso entre Dueño, Gerencia y Recepción (el Maestro no cambia de nivel: se quita y se vuelve a agregar)
create or replace function public.set_business_admin_role(p_business uuid, p_email text, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_role text;
  v_old text;
begin
  perform 1 from public.admins where business_id = p_business order by email for update;

  v_role := public.my_admin_role(p_business);
  if v_role is null or v_role = 'teacher' then
    raise exception 'forbidden';
  end if;
  if p_role is null or p_role not in ('owner', 'manager', 'reception') then
    raise exception 'invalid_role';
  end if;
  if v_email = v_me then
    raise exception 'cannot_change_self';
  end if;

  select a.role into v_old from public.admins a where a.business_id = p_business and lower(a.email) = v_email;
  if v_old is null then
    raise exception 'not_found';
  end if;
  if v_old = 'teacher' then
    raise exception 'invalid_role';
  end if;
  if not public.can_grant_role(v_role, v_old) or not public.can_grant_role(v_role, p_role) then
    raise exception 'forbidden';
  end if;

  update public.admins set role = p_role where business_id = p_business and lower(email) = v_email;
  if not exists (select 1 from public.admins where business_id = p_business and role = 'owner') then
    raise exception 'last_owner';
  end if;
end;
$$;

-- Quita un acceso (nadie quita el suyo). Con p_delete_card, si era Maestro y su ficha no tiene citas, también se borra la ficha.
create or replace function public.remove_business_admin(p_business uuid, p_email text, p_delete_card boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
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
$$;

revoke all on function public.list_business_admins(uuid) from public, anon, authenticated;
revoke all on function public.add_business_admin(uuid, text, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.set_business_admin_role(uuid, text, text) from public, anon, authenticated;
revoke all on function public.remove_business_admin(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.list_business_admins(uuid) to authenticated;
grant execute on function public.add_business_admin(uuid, text, text, text, text, uuid) to authenticated;
grant execute on function public.set_business_admin_role(uuid, text, text) to authenticated;
grant execute on function public.remove_business_admin(uuid, text, boolean) to authenticated;


-- =====================================================================
-- 19. CUPO POR CLASE (lugares por servicio)
-- =====================================================================
-- services.capacity: cuántas personas caben en cada clase o sesión de ese servicio (1 a 50; vacío = sin cupo propio,
--   manda el cupo general del horario de la sucursal o del negocio). Lo pone el dueño o la gerencia en Servicios › "Lugares por clase".
-- Cada servicio con lugares cuenta solo las citas de ESE servicio a la misma hora (misma sucursal, o mismo maestro si lo hay).
--   Si todos los servicios de la cita tienen lugares, no cuenta el cupo general ni el "una persona a la vez" del maestro.
--   Si se mezcla uno con lugares y uno sin ellos, valen las dos reglas (la más estricta).
-- get_booked_slots ahora trae service_ids (solo ids, sin nombres ni celulares) para que la pantalla de reservas cuente los lugares.
-- create_booking conserva sus permisos: con el CAPTCHA activo solo la llama la función reservar.
-- Migración `cupo_por_clase` (aplicada en vivo el 11 dic 2026; probada con citas de prueba que se revirtieron). Es seguro repetirlo.

alter table public.services add column if not exists capacity integer
  check (capacity is null or capacity between 1 and 50);

grant update (capacity) on public.services to authenticated;

-- La pantalla de reservas necesita saber qué servicio tiene cada cita para contar los lugares de cada clase
-- (solo los ids de los servicios, sin nombres ni celulares). Cambió la lista de datos: se quita la versión anterior.
drop function if exists public.get_booked_slots(uuid, date);

create or replace function public.get_booked_slots(p_business uuid, p_from date default current_date)
returns table (booking_date date, time_slot text, total_duration integer, location_id uuid, professional_id uuid, service_ids uuid[])
language sql
stable
security definer
set search_path = public
as $$
  select b.booking_date, b.time_slot, b.total_duration, b.location_id, b.professional_id,
    array(
      select (e ->> 'id')::uuid
      from jsonb_array_elements(case when jsonb_typeof(b.services) = 'array' then b.services else '[]'::jsonb end) e
      where e ->> 'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
  from public.bookings b
  where b.business_id = p_business
    and b.booking_date >= p_from
    and b.booking_date <= p_from + 120
  order by b.booking_date, b.time_slot;
$$;

grant execute on function public.get_booked_slots(uuid, date) to anon, authenticated;

-- create_booking con cupo por clase: igual que antes, y además cada servicio con "lugares" (services.capacity)
-- tiene su propio cupo: se cuentan las citas de ESE servicio a la misma hora (misma sucursal, o mismo profesional si lo hay).
-- Si TODOS los servicios de la cita tienen lugares, ya no cuenta el cupo general del horario (ni el "una persona a la vez"
-- del profesional): una clase puede tener a varias personas con el mismo maestro.
-- Si la cita mezcla un servicio con lugares y uno sin ellos, se revisan las dos reglas (así nunca se sobrevende).
create or replace function public.create_booking(
  p_business uuid,
  p_name text,
  p_phone text,
  p_service_ids uuid[],
  p_date date,
  p_time_slot text,
  p_location uuid default null,
  p_waiver boolean default false,
  p_professional uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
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
          'description', s.description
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
$$;

-- Ojo: no se vuelve a dar permiso sobre create_booking: con el CAPTCHA activo solo la llama la función reservar (llave de servicio).
-- create or replace conserva los permisos que ya tiene.


-- =====================================================================
-- 20. CLASE CON MAESTRO Y WHATSAPP PROPIO
-- =====================================================================
-- services.professional_id: el maestro que da la clase (una ficha de Equipo del MISMO negocio; si se borra la ficha, la clase queda sin maestro).
-- services.whatsapp: WhatsApp de la clase (52 + 10 dígitos); vacío = el del negocio. A él llega el mensaje "Confirmar por WhatsApp".
-- create_booking: la cita guarda de cada servicio su maestro y su WhatsApp (para reagendar o cancelar), y rechaza (invalid_professional)
--   una cita con un profesional distinto al maestro de la clase, salvo que ese maestro ya no esté activo o no atienda en esa sucursal.
-- Requiere la sección 19. Migración `clase_con_maestro_y_whatsapp` (aplicada en vivo el 12 dic 2026; probada con citas de prueba revertidas).
-- Es seguro repetirlo: el parche de create_booking se salta solo si ya está aplicado.

alter table public.services add column if not exists professional_id uuid;
alter table public.services add column if not exists whatsapp text;

-- La clase se da con una ficha de Equipo del MISMO negocio. Si se borra la ficha, la clase se queda sin maestro.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'services_professional_fk' and conrelid = 'public.services'::regclass) then
    alter table public.services
      add constraint services_professional_fk
      foreign key (business_id, professional_id) references public.professionals (business_id, id)
      on delete set null (professional_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'services_whatsapp_check' and conrelid = 'public.services'::regclass) then
    alter table public.services
      add constraint services_whatsapp_check check (whatsapp is null or whatsapp ~ '^[0-9]{10,15}$');
  end if;
end;
$$;

create index if not exists services_professional_idx on public.services (professional_id) where professional_id is not null;

grant update (professional_id, whatsapp) on public.services to authenticated;

-- create_booking: (1) la cita guarda de cada servicio su maestro y su WhatsApp (el cliente los necesita al reagendar o cancelar)
-- y (2) si el cliente trae un profesional distinto al maestro de la clase, se rechaza (invalid_professional).
-- La regla (2) solo cuenta si el maestro de la clase sigue activo y atiende en esa sucursal; si ya no, la clase se reserva como antes.
do $$
declare
  v_def text;
  v_new text;
  v_snapshot_old constant text := '''description'', s.description';
  v_snapshot_new constant text := E'''description'', s.description,\n          ''professionalId'', s.professional_id,\n          ''whatsapp'', s.whatsapp';
  v_anchor constant text := '-- Horario, días de descanso y cupo: lo del profesional si lo tiene';
  v_check constant text := E'-- La clase tiene un maestro fijo: la cita tiene que ser con él\n'
    || E'  if v_pro.id is not null and exists (\n'
    || E'    select 1\n'
    || E'    from public.services s\n'
    || E'    join public.professionals t on t.id = s.professional_id\n'
    || E'    where s.business_id = p_business\n'
    || E'      and s.id = any(p_service_ids)\n'
    || E'      and s.professional_id <> v_pro.id\n'
    || E'      and t.active\n'
    || E'      and (t.location_id is null or t.location_id is not distinct from v_location)\n'
    || E'  ) then\n'
    || E'    raise exception ''invalid_professional'';\n'
    || E'  end if;\n\n  ';
begin
  v_def := pg_get_functiondef('public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)'::regprocedure);

  -- Si ya se aplicó, no se repite
  if position('''whatsapp'', s.whatsapp' in v_def) > 0 then
    return;
  end if;

  if (length(v_def) - length(replace(v_def, v_snapshot_old, ''))) / length(v_snapshot_old) <> 1
     or (length(v_def) - length(replace(v_def, v_anchor, ''))) / length(v_anchor) <> 1 then
    raise exception 'create_booking cambió: revisar el parche de la sección 20';
  end if;

  v_new := replace(v_def, v_snapshot_old, v_snapshot_new);
  v_new := replace(v_new, v_anchor, v_check || v_anchor);
  execute v_new;
end;
$$;


-- =====================================================================
-- 21. AVISOS DE TELEGRAM POR MAESTRO
-- =====================================================================
-- Cada chat de Telegram puede ser de todo el negocio (como siempre: recibe todos los avisos) o de un maestro
-- (notify_chats.professional_id: recibe solo las citas nuevas, reagendadas y canceladas de su clase, sin la línea del precio).
-- El maestro conecta su propio Telegram desde Mi horario (get_my_telegram_status, create_my_telegram_link_code,
-- remove_my_telegram_chat, send_my_telegram_test; códigos en telegram_teacher_link_codes). Un chat que ya recibe todo no baja a maestro.
-- send_telegram(negocio, texto, maestros, solo_maestros): lo llaman notify_new_booking, cancel_my_booking, cancel_booking_core,
-- reschedule_my_booking y reschedule_booking_core con el maestro de la cita (al reagendar con otro maestro, avisan a los dos).
-- Al quitar el acceso de un maestro (trigger sobre admins) se borran sus chats y su código pendiente.
-- Sube el límite de chats por negocio de 10 a 30.
-- Requiere las secciones 8b, 17, 18 y 20. Migración `avisos_telegram_por_maestro` (aplicada en vivo el 12 dic 2026; probada con
-- citas, chats y accesos de prueba que se revirtieron). Es seguro repetirlo: el parche de las 5 funciones se salta solo si ya está aplicado.

-- 1) Cada chat de Telegram puede ser de un maestro (professional_id) o de todo el negocio (professional_id vacío, como siempre).
alter table public.notify_chats add column if not exists professional_id uuid;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'notify_chats_professional_fk' and conrelid = 'public.notify_chats'::regclass) then
    alter table public.notify_chats
      add constraint notify_chats_professional_fk
      foreign key (business_id, professional_id) references public.professionals (business_id, id) on delete cascade;
  end if;
end $$;
create index if not exists notify_chats_professional_idx on public.notify_chats (business_id, professional_id);

-- 2) Código de enlace de un maestro (uno vigente por maestro; nadie desde la app puede leerlo)
create table if not exists public.telegram_teacher_link_codes (
  professional_id uuid primary key references public.professionals(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.telegram_teacher_link_codes enable row level security;
revoke all on public.telegram_teacher_link_codes from anon, authenticated;

-- 3) send_telegram: ahora sabe a qué maestros avisar.
--    Los chats de todo el negocio reciben siempre; los chats de un maestro, solo si el aviso es de su clase.
--    A los maestros no se les manda la línea del precio (no ven ingresos). Nunca lanza errores.
drop function if exists public.send_telegram(uuid, text);
create or replace function public.send_telegram(
  p_business uuid,
  p_text text,
  p_professionals uuid[] default '{}'::uuid[],
  p_only_professionals boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
  v_chat record;
  v_teacher_text text;
begin
  select s.decrypted_secret into v_token
  from vault.decrypted_secrets s
  where s.name = 'telegram_bot_token'
  limit 1;

  if v_token is null or v_token = '' then
    return;
  end if;

  v_teacher_text := regexp_replace(p_text, E'💵[^\n]*\n?', '', 'g');

  for v_chat in
    select n.chat_id, n.professional_id
    from public.notify_chats n
    where n.business_id = p_business
      and (
        (n.professional_id is null and not coalesce(p_only_professionals, false))
        or n.professional_id = any (coalesce(p_professionals, '{}'::uuid[]))
      )
  loop
    perform net.http_post(
      url := 'https://api.telegram.org/bot' || v_token || '/sendMessage',
      body := jsonb_build_object('chat_id', v_chat.chat_id, 'text', case when v_chat.professional_id is null then p_text else v_teacher_text end),
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  end loop;
exception when others then
  null;
end;
$$;
revoke all on function public.send_telegram(uuid, text, uuid[], boolean) from public, anon, authenticated;

-- 4) Los avisos de cita nueva, cancelada y reagendada le pasan a send_telegram el maestro de la cita
--    (al reagendar con otro maestro, avisan al de antes y al de ahora). Es seguro repetirlo.
do $$
declare
  v_target record;
  v_def text;
  v_start int;
  v_end int;
begin
  for v_target in
    select * from (values
      ('public.notify_new_booking()'::text, 'array[new.professional_id]'::text),
      ('public.cancel_booking_core(uuid,uuid,text)', 'array[v_row.professional_id]'),
      ('public.cancel_my_booking(uuid,uuid,text)', 'array[v_row.professional_id]'),
      ('public.reschedule_booking_core(uuid,uuid,date,text,uuid,text)', 'array[v_old.professional_id, v_pro]'),
      ('public.reschedule_my_booking(uuid,uuid,text,date,text,boolean)', 'array[v_old.professional_id]')
    ) as t(fn, arr)
  loop
    v_def := pg_get_functiondef(v_target.fn::regprocedure);
    if (length(v_def) - length(replace(v_def, 'perform public.send_telegram(', ''))) <> length('perform public.send_telegram(') then
      raise exception 'se esperaba una sola llamada a send_telegram en %', v_target.fn;
    end if;
    v_start := position('perform public.send_telegram(' in v_def);
    v_end := position(E'\n  );' in substr(v_def, v_start));
    if v_end = 0 then
      raise exception 'no se encontró el final de la llamada en %', v_target.fn;
    end if;
    v_end := v_start + v_end - 1;
    if position('array[' in substr(v_def, v_start, v_end - v_start)) > 0 then
      continue; -- ya aplicado
    end if;
    execute substr(v_def, 1, v_end - 1) || E',\n    ' || v_target.arr || substr(v_def, v_end);
  end loop;
end $$;

-- 5) Panel de Dueño y Gerencia: cada chat dice si es de un maestro; el aviso de prueba va solo a los de todo el negocio
create or replace function public.get_telegram_status(p_business uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bot text;
  v_has_token boolean;
  v_has_secret boolean;
begin
  if not public.can_manage_business(p_business) then
    raise exception 'forbidden';
  end if;

  select exists (select 1 from vault.decrypted_secrets s where s.name = 'telegram_bot_token' and s.decrypted_secret <> '') into v_has_token;
  select exists (select 1 from vault.decrypted_secrets s where s.name = 'telegram_webhook_secret' and s.decrypted_secret <> '') into v_has_secret;
  select nullif(btrim(s.decrypted_secret), '') into v_bot from vault.decrypted_secrets s where s.name = 'telegram_bot_username' limit 1;

  return jsonb_build_object(
    'configured', (v_has_token and v_has_secret and v_bot is not null),
    'bot', v_bot,
    'codePending', exists (select 1 from public.telegram_link_codes c where c.business_id = p_business and c.expires_at > now()),
    'chats', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', n.id, 'label', n.label, 'createdAt', n.created_at, 'professionalId', n.professional_id, 'professionalName', pr.name)
        order by n.created_at
      )
      from public.notify_chats n
      left join public.professionals pr on pr.id = n.professional_id
      where n.business_id = p_business
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.send_telegram_test(p_business uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
  v_name text;
begin
  if not public.can_manage_business(p_business) then
    raise exception 'forbidden';
  end if;

  select count(*) into v_count from public.notify_chats n where n.business_id = p_business and n.professional_id is null;
  if v_count = 0 then
    return 0;
  end if;

  select b.name into v_name from public.businesses b where b.id = p_business;
  perform public.send_telegram(p_business,
    '🔔 Aviso de prueba de ' || coalesce(v_name, 'tu negocio') || E'\nAsí te llegarán las citas nuevas, reagendadas y canceladas.');
  return v_count;
end;
$$;

-- 6) El webhook del bot: acepta también el código de un maestro y sube el límite a 30 chats por negocio
create or replace function public.telegram_handle_update(p_secret text, p_update jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
  v_msg jsonb;
  v_chat bigint;
  v_text text;
  v_code text;
  v_biz uuid;
  v_pro uuid;
  v_pro_name text;
  v_final uuid;
  v_name text;
  v_label text;
  v_others int;
begin
  select s.decrypted_secret into v_secret
  from vault.decrypted_secrets s
  where s.name = 'telegram_webhook_secret'
  limit 1;

  if v_secret is null or v_secret = '' or p_secret is distinct from v_secret then
    return;
  end if;

  v_msg := p_update -> 'message';
  if v_msg is null or coalesce(v_msg -> 'chat' ->> 'type', '') <> 'private' then
    return;
  end if;

  v_chat := (v_msg -> 'chat' ->> 'id')::bigint;
  v_text := btrim(coalesce(v_msg ->> 'text', ''));

  -- Solo se atiende "/start" o "/start CODIGO"
  if v_text !~* '^/start(@[A-Za-z0-9_]+)?(\s|$)' then
    return;
  end if;

  v_code := upper(substring(v_text from '^/start(?:@[A-Za-z0-9_]+)?\s+([A-Za-z0-9_-]{6,64})\s*$'));

  if v_code is null then
    perform public.telegram_send_chat(v_chat,
      'Hola 👋 Para recibir los avisos de citas, entra al panel y toca "Activar avisos de Telegram": en Configuración › Avisos de Telegram, o en Mi horario si eres maestro.');
    return;
  end if;

  -- El código se gasta al usarse (un solo uso) y solo vale mientras no venza.
  -- Primero se busca entre los del negocio y luego entre los de maestros.
  update public.telegram_link_codes
     set expires_at = now()
   where code = v_code and expires_at > now()
  returning business_id into v_biz;

  if v_biz is null then
    update public.telegram_teacher_link_codes
       set expires_at = now()
     where code = v_code and expires_at > now()
    returning business_id, professional_id into v_biz, v_pro;
  end if;

  if v_biz is null then
    perform public.telegram_send_chat(v_chat,
      'Ese código ya no sirve (venció o ya se usó). Genera uno nuevo desde el panel: Configuración › Avisos de Telegram, o Mi horario si eres maestro.');
    return;
  end if;

  if v_pro is not null then
    select pr.name into v_pro_name from public.professionals pr where pr.id = v_pro and pr.business_id = v_biz;
    if v_pro_name is null then
      perform public.telegram_send_chat(v_chat,
        'Ese código ya no sirve (venció o ya se usó). Genera uno nuevo desde el panel: Configuración › Avisos de Telegram, o Mi horario si eres maestro.');
      return;
    end if;
  end if;

  select b.name into v_name from public.businesses b where b.id = v_biz;

  select count(*) into v_others from public.notify_chats n where n.business_id = v_biz and n.chat_id <> v_chat;
  if v_others >= 30 then
    perform public.telegram_send_chat(v_chat,
      'Este negocio ya tiene 30 chats conectados. Quita alguno desde el panel y genera un código nuevo.');
    return;
  end if;

  v_label := coalesce(nullif(btrim(coalesce(v_msg -> 'from' ->> 'first_name', '')), ''), 'Telegram');

  if v_pro is null then
    -- Código del negocio: el chat recibe todos los avisos (aunque antes fuera de un maestro)
    insert into public.notify_chats (business_id, chat_id, label, professional_id)
    values (v_biz, v_chat, left(v_label, 60), null)
    on conflict (business_id, chat_id) do update set label = excluded.label, professional_id = null;

    perform public.telegram_send_chat(v_chat,
      '✅ Listo. Este chat recibirá los avisos de ' || coalesce(v_name, 'tu negocio') || ': citas nuevas, reagendadas y canceladas.');
  else
    -- Código de un maestro: solo recibe las citas de sus clases. Si el chat ya recibía todo, se queda así.
    insert into public.notify_chats (business_id, chat_id, label, professional_id)
    values (v_biz, v_chat, left(v_label, 60), v_pro)
    on conflict (business_id, chat_id) do update
      set label = excluded.label,
          professional_id = case when public.notify_chats.professional_id is null then null else excluded.professional_id end;

    select n.professional_id into v_final from public.notify_chats n where n.business_id = v_biz and n.chat_id = v_chat;

    if v_final is null then
      perform public.telegram_send_chat(v_chat,
        '✅ Este chat ya recibe todos los avisos de ' || coalesce(v_name, 'tu negocio') || ', así que no hace falta nada más.');
    else
      perform public.telegram_send_chat(v_chat,
        '✅ Listo, ' || v_pro_name || '. Este chat recibirá los avisos de tus clases en ' || coalesce(v_name, 'tu negocio') || ': citas nuevas, reagendadas y canceladas.');
    end if;
  end if;
end;
$$;

-- 7) El maestro conecta su propio Telegram desde Mi horario (solo ve y quita los suyos)
create or replace function public.get_my_telegram_status(p_business uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pro uuid := public.my_professional(p_business);
  v_bot text;
  v_has_token boolean;
  v_has_secret boolean;
begin
  if v_pro is null then
    raise exception 'forbidden';
  end if;

  select exists (select 1 from vault.decrypted_secrets s where s.name = 'telegram_bot_token' and s.decrypted_secret <> '') into v_has_token;
  select exists (select 1 from vault.decrypted_secrets s where s.name = 'telegram_webhook_secret' and s.decrypted_secret <> '') into v_has_secret;
  select nullif(btrim(s.decrypted_secret), '') into v_bot from vault.decrypted_secrets s where s.name = 'telegram_bot_username' limit 1;

  return jsonb_build_object(
    'configured', (v_has_token and v_has_secret and v_bot is not null),
    'bot', v_bot,
    'codePending', exists (select 1 from public.telegram_teacher_link_codes c where c.professional_id = v_pro and c.expires_at > now()),
    'chats', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', n.id, 'label', n.label, 'createdAt', n.created_at, 'professionalId', n.professional_id, 'professionalName', pr.name)
        order by n.created_at
      )
      from public.notify_chats n
      join public.professionals pr on pr.id = n.professional_id
      where n.business_id = p_business and n.professional_id = v_pro
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.create_my_telegram_link_code(p_business uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pro uuid := public.my_professional(p_business);
  v_bot text;
  v_code text;
  v_expires timestamptz := now() + interval '15 minutes';
begin
  if v_pro is null then
    raise exception 'forbidden';
  end if;

  select nullif(btrim(s.decrypted_secret), '') into v_bot from vault.decrypted_secrets s where s.name = 'telegram_bot_username' limit 1;
  if v_bot is null
     or not exists (select 1 from vault.decrypted_secrets s where s.name = 'telegram_bot_token' and s.decrypted_secret <> '')
     or not exists (select 1 from vault.decrypted_secrets s where s.name = 'telegram_webhook_secret' and s.decrypted_secret <> '') then
    raise exception 'telegram_not_configured';
  end if;

  v_code := upper(
    substr(replace(gen_random_uuid()::text, '-', ''), 1, 8) ||
    substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)
  );

  insert into public.telegram_teacher_link_codes (professional_id, business_id, code, expires_at)
  values (v_pro, p_business, v_code, v_expires)
  on conflict (professional_id) do update
    set code = excluded.code, expires_at = excluded.expires_at, created_at = now();

  return jsonb_build_object('code', v_code, 'bot', v_bot, 'expiresAt', v_expires);
end;
$$;

create or replace function public.remove_my_telegram_chat(p_business uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pro uuid := public.my_professional(p_business);
begin
  if v_pro is null then
    raise exception 'forbidden';
  end if;

  delete from public.notify_chats where id = p_id and business_id = p_business and professional_id = v_pro;
end;
$$;

create or replace function public.send_my_telegram_test(p_business uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pro uuid := public.my_professional(p_business);
  v_count int;
  v_name text;
begin
  if v_pro is null then
    raise exception 'forbidden';
  end if;

  select count(*) into v_count from public.notify_chats n where n.business_id = p_business and n.professional_id = v_pro;
  if v_count = 0 then
    return 0;
  end if;

  select b.name into v_name from public.businesses b where b.id = p_business;
  perform public.send_telegram(p_business,
    '🔔 Aviso de prueba de ' || coalesce(v_name, 'tu negocio') || E'\nAsí te llegarán las citas nuevas, reagendadas y canceladas de tus clases.',
    array[v_pro], true);
  return v_count;
end;
$$;

revoke all on function public.get_my_telegram_status(uuid) from public, anon, authenticated;
revoke all on function public.create_my_telegram_link_code(uuid) from public, anon, authenticated;
revoke all on function public.remove_my_telegram_chat(uuid, uuid) from public, anon, authenticated;
revoke all on function public.send_my_telegram_test(uuid) from public, anon, authenticated;
grant execute on function public.get_my_telegram_status(uuid) to authenticated;
grant execute on function public.create_my_telegram_link_code(uuid) to authenticated;
grant execute on function public.remove_my_telegram_chat(uuid, uuid) to authenticated;
grant execute on function public.send_my_telegram_test(uuid) to authenticated;

-- 8) Si a un maestro se le quita el acceso, sus Telegram dejan de recibir avisos
create or replace function public.admins_drop_teacher_chats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.professional_id is not null
     and not exists (select 1 from public.admins a where a.business_id = old.business_id and a.professional_id = old.professional_id) then
    delete from public.notify_chats where business_id = old.business_id and professional_id = old.professional_id;
    delete from public.telegram_teacher_link_codes where professional_id = old.professional_id;
  end if;
  return old;
end;
$$;
revoke all on function public.admins_drop_teacher_chats() from public, anon, authenticated;

drop trigger if exists admins_drop_teacher_chats on public.admins;
create trigger admins_drop_teacher_chats
  after delete on public.admins
  for each row execute function public.admins_drop_teacher_chats();

-- 21-medias-horas: inicio
-- Horas válidas (00:00 a 23:59) y en orden en las tres tablas de horarios: settings (horario general),
-- locations (sucursales) y professionals (equipo). Así se rechazan horas como "25:00", "7:3" o texto vacío,
-- una salida antes de la entrada o un descanso a medias, aunque no lleguen por el panel.
-- Solo agrega reglas: no cambia datos ni permisos. Se puede volver a correr.
-- Spec: .kiro/specs/21-medias-horas/

alter table public.settings drop constraint if exists settings_times_format;
alter table public.settings add constraint settings_times_format check (
  work_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  and work_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  and (break_start is null or break_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  and (break_end is null or break_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);

alter table public.settings drop constraint if exists settings_times_order;
alter table public.settings add constraint settings_times_order check (
  work_end > work_start
  and (break_start is null) = (break_end is null)
  and (break_start is null or break_end > break_start)
);

-- Sucursales y equipo: horas vacías = usa el horario general (las dos vacías o las dos llenas)
alter table public.locations drop constraint if exists locations_times_format;
alter table public.locations add constraint locations_times_format check (
  (work_start is null or work_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  and (work_end is null or work_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  and (break_start is null or break_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  and (break_end is null or break_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);

alter table public.locations drop constraint if exists locations_times_order;
alter table public.locations add constraint locations_times_order check (
  (work_start is null) = (work_end is null)
  and (work_start is null or work_end > work_start)
  and (break_start is null) = (break_end is null)
  and (break_start is null or (break_end > break_start and work_start is not null))
);

alter table public.professionals drop constraint if exists professionals_times_format;
alter table public.professionals add constraint professionals_times_format check (
  (work_start is null or work_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  and (work_end is null or work_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  and (break_start is null or break_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  and (break_end is null or break_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);

alter table public.professionals drop constraint if exists professionals_times_order;
alter table public.professionals add constraint professionals_times_order check (
  (work_start is null) = (work_end is null)
  and (work_start is null or work_end > work_start)
  and (break_start is null) = (break_end is null)
  and (break_start is null or (break_end > break_start and work_start is not null))
);
-- 21-medias-horas: fin

-- =====================================================================
-- 22-clases-fijas: inicio
-- Clases con horario fijo semanal: cada clase tiene sus horas fijas de la semana, con un maestro por día,
-- y se puede cancelar un solo día (un festivo). Solo negocios de clases (category = 'estudio') con plan Completa.
-- Una clase con al menos una clase fija solo se aparta a sus horas (create_booking y los reagendados lo revisan).
-- Los servicios sin clases fijas quedan igual que antes. Spec: .kiro/specs/22-clases-fijas/
-- Migración `clases_fijas_22`. Antes de aplicarla se guardó supabase/respaldos/22-antes.sql (las cuatro funciones
-- que se parchan, para volver atrás). Las pruebas están en supabase/pruebas/22-clases-fijas.sql (se revierten).
-- Es seguro repetirlo: las tablas usan "if not exists" y cada parche se salta si ya está aplicado.
-- Los giros de clases de este bloque (solo 'estudio') son los de CLASS_CATEGORIES en services/classes.ts.

-- 1) Tablas. Ninguna guarda datos de clientes (R6.6).
create table if not exists public.class_times (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  service_id uuid not null references public.services (id) on delete cascade,
  -- Si se intenta borrar la ficha de Equipo con clases fijas, se rechaza (R6.9). Se revisa al final de la operación,
  -- así que borrar un negocio completo (que en cascada borra sus fichas y sus clases fijas) sí funciona.
  professional_id uuid not null references public.professionals (id) on delete no action,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = domingo … 6 = sábado
  time_slot text not null check (time_slot ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  created_at timestamptz not null default now(),
  unique (service_id, weekday, time_slot)
);

create table if not exists public.class_cancellations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  class_time_id uuid not null references public.class_times (id) on delete cascade,
  class_date date not null,
  created_at timestamptz not null default now(),
  unique (class_time_id, class_date)
);

-- Tope de avisos de Telegram por negocio (R6.10). Solo la usan las funciones de este bloque.
create table if not exists public.class_notices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists class_times_business_weekday_idx on public.class_times (business_id, weekday);
create index if not exists class_times_professional_weekday_idx on public.class_times (professional_id, weekday);
create index if not exists class_cancellations_business_date_idx on public.class_cancellations (business_id, class_date);
create index if not exists class_notices_business_created_idx on public.class_notices (business_id, created_at);

alter table public.class_times enable row level security;
alter table public.class_cancellations enable row level security;
alter table public.class_notices enable row level security;

-- 2) Ayudantes. Ninguno tiene permiso para nadie: solo los usan los disparadores y las funciones de la base.

-- Minutos desde la medianoche de "HH:MM"
create or replace function public.class_slot_minutes(p_slot text)
returns integer
language sql
immutable
set search_path = public
as $$
  select split_part(p_slot, ':', 1)::integer * 60 + split_part(p_slot, ':', 2)::integer;
$$;

-- ¿Es próxima? De una fecha futura, o de hoy cuya hora todavía no llega, en hora de Ciudad de México
create or replace function public.class_is_upcoming(p_date date, p_slot text)
returns boolean
language sql
stable
set search_path = public
as $$
  select p_date > (now() at time zone 'America/Mexico_City')::date
      or (p_date = (now() at time zone 'America/Mexico_City')::date
          and public.class_slot_minutes(p_slot) > extract(hour from now() at time zone 'America/Mexico_City')::integer * 60
                                                 + extract(minute from now() at time zone 'America/Mexico_City')::integer);
$$;

-- Sucursal efectiva de una clase (R1.3, R1.4): la suya; si no tiene, la única sucursal activa; sin sucursales activas,
-- todo el negocio (location_id vacío); con 2 o más y sin sucursal, no existe (ok = false). Igual que classLocationOf.
create or replace function public.class_location(p_business uuid, p_service_location uuid, out ok boolean, out location_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_n integer;
begin
  if p_service_location is not null then
    ok := true;
    location_id := p_service_location;
    return;
  end if;
  select count(*) into v_n from public.locations l where l.business_id = p_business and l.active;
  if v_n = 0 then
    ok := true;
    location_id := null;
  elsif v_n = 1 then
    ok := true;
    select l.id into location_id from public.locations l where l.business_id = p_business and l.active;
  else
    ok := false;
    location_id := null;
  end if;
end;
$$;

-- Textos de los avisos, sin nombres ni celulares de clientes (R6.6). Iguales a esTime, esAt, esWeekdayPlural y esDate.
create or replace function public.es_time(p_slot text)
returns text
language sql
immutable
set search_path = public
as $$
  select (case when split_part(p_slot, ':', 1)::integer % 12 = 0 then 12 else split_part(p_slot, ':', 1)::integer % 12 end)::text
      || ':' || lpad(split_part(p_slot, ':', 2), 2, '0')
      || case when split_part(p_slot, ':', 1)::integer < 12 then ' a.m.' else ' p.m.' end;
$$;

-- "a las 7:00 a.m.", pero "a la 1:30 p.m."
create or replace function public.es_at(p_slot text)
returns text
language sql
immutable
set search_path = public
as $$
  select case when split_part(p_slot, ':', 1)::integer % 12 = 1 then 'a la ' else 'a las ' end || public.es_time(p_slot);
$$;

create or replace function public.es_weekday_plural(p_dow integer)
returns text
language sql
immutable
set search_path = public
as $$
  select 'los ' || (array['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'])[p_dow + 1];
$$;

-- "lunes 21 de diciembre"
create or replace function public.es_date(p_date date)
returns text
language sql
immutable
set search_path = public
as $$
  select (array['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'])[extract(dow from p_date)::integer + 1]
      || ' ' || extract(day from p_date)::integer::text || ' de '
      || (array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'])[extract(month from p_date)::integer];
$$;

-- R2.1: "Ahora das Yoga los lunes a las 7:00 a.m.: te pasaron 3 clases."
create or replace function public.class_teacher_change_notice(p_title text, p_dow integer, p_slot text, p_n integer)
returns text
language sql
immutable
set search_path = public
as $$
  select 'Ahora das ' || p_title || ' ' || public.es_weekday_plural(p_dow) || ' ' || public.es_at(p_slot) || ': '
      || case when p_n = 0 then 'no tenía citas apartadas.'
              when p_n = 1 then 'te pasaron 1 clase.'
              else 'te pasaron ' || p_n::text || ' clases.' end;
$$;

-- R4.3: "📅 Se canceló Yoga del lunes 21 de diciembre a las 7:00 a.m. Hay 3 personas apartadas: …" (la hora ya termina en punto)
create or replace function public.class_cancel_notice(p_title text, p_date date, p_slot text, p_n integer)
returns text
language sql
immutable
set search_path = public
as $$
  select '📅 Se canceló ' || p_title || ' del ' || public.es_date(p_date) || ' ' || public.es_at(p_slot) || ' '
      || case when p_n = 0 then 'No hay nadie apartado.'
              when p_n = 1 then 'Hay 1 persona apartada: entra al panel para decidir qué hacer con su clase.'
              else 'Hay ' || p_n::text || ' personas apartadas: entra al panel para decidir qué hacer con sus clases.' end;
$$;

-- R4.5: "✅ Siempre sí hay Yoga el lunes 21 de diciembre a las 7:00 a.m."
create or replace function public.class_restore_notice(p_title text, p_date date, p_slot text)
returns text
language sql
immutable
set search_path = public
as $$
  select '✅ Siempre sí hay ' || p_title || ' el ' || public.es_date(p_date) || ' ' || public.es_at(p_slot);
$$;

-- R6.10: cuántos avisos le quedan al negocio en los últimos 10 minutos (30 como máximo)
create or replace function public.class_notices_left(p_business uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select 30 - count(*)::integer
  from public.class_notices n
  where n.business_id = p_business and n.created_at > now() - interval '10 minutes';
$$;

-- Revisa y anota un aviso en el tope. Se llama en los disparadores "before", con el candado class_times:<negocio>,
-- así en una petición con muchas filas cada fila ve las anteriores y la 31 rechaza toda la petición.
create or replace function public.class_take_notice(p_business uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.class_notices_left(p_business) <= 0 then
    raise exception 'class_changes_limit';
  end if;
  delete from public.class_notices where business_id = p_business and created_at < now() - interval '1 day';
  insert into public.class_notices (business_id) values (p_business);
end;
$$;

-- 3) Permisos de edición (R3.2, R6.4): Dueño, Gerencia y Recepción del negocio, cualquier clase fija;
-- el Maestro, solo si la clase fija y su servicio tienen su nombre. Las políticas la llaman con la sesión de quien edita.
create or replace function public.can_edit_class(p_business uuid, p_service uuid, p_professional uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    case
      when public.my_admin_role(p_business) in ('owner', 'manager', 'reception') then true
      when public.my_admin_role(p_business) = 'teacher' then
        p_professional = public.my_professional(p_business)
        and exists (
          select 1 from public.services s
          where s.id = p_service and s.business_id = p_business and s.professional_id = public.my_professional(p_business)
        )
      else false
    end,
    false
  );
$$;

-- 4) Reglas al capturar y cambiar una clase fija (R1.2 a R1.8, R6.5, R6.7, R6.10)
create or replace function public.class_times_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz public.businesses%rowtype;
  v_svc public.services%rowtype;
  v_pro public.professionals%rowtype;
  v_ok boolean;
  v_loc uuid;
  v_other record;
begin
  perform pg_advisory_xact_lock(hashtext('class_times:' || new.business_id::text));

  -- Hora o día con mal formato: los rechaza el "check" de la tabla
  if new.time_slot is null or new.time_slot !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or new.weekday is null or new.weekday not between 0 and 6 then
    return new;
  end if;

  if tg_op = 'UPDATE' and (new.business_id <> old.business_id or new.service_id <> old.service_id) then
    raise exception 'invalid_class';
  end if;

  select * into v_biz from public.businesses b where b.id = new.business_id;
  select * into v_svc from public.services s where s.id = new.service_id and s.business_id = new.business_id;
  select * into v_pro from public.professionals p where p.id = new.professional_id and p.business_id = new.business_id;
  if v_biz.id is null or v_svc.id is null or v_pro.id is null
     or v_biz.category is distinct from 'estudio' or v_biz.plan is distinct from 'completa' then
    raise exception 'invalid_class';
  end if;

  if v_svc.capacity is null then
    raise exception 'class_needs_capacity';
  end if;

  if tg_op = 'UPDATE' and new.professional_id <> old.professional_id
     and (new.weekday <> old.weekday or new.time_slot <> old.time_slot) then
    raise exception 'one_change_at_a_time';
  end if;

  if exists (
    select 1 from public.class_times c
    where c.service_id = new.service_id and c.weekday = new.weekday and c.time_slot = new.time_slot and c.id <> new.id
  ) then
    raise exception 'class_duplicate';
  end if;

  select l.ok, l.location_id into v_ok, v_loc from public.class_location(new.business_id, v_svc.location_id) l;
  if not v_ok then
    raise exception 'class_needs_location';
  end if;

  if not v_pro.active or not (v_pro.location_id is null or v_pro.location_id is not distinct from v_loc) then
    raise exception 'teacher_not_available';
  end if;

  if public.class_slot_minutes(new.time_slot) + v_svc.duration_minutes > 1440 then
    raise exception 'class_after_midnight';
  end if;

  select c.time_slot, s.title, p.name into v_other
  from public.class_times c
  join public.services s on s.id = c.service_id
  join public.professionals p on p.id = c.professional_id
  where c.business_id = new.business_id
    and c.professional_id = new.professional_id
    and c.weekday = new.weekday
    and c.id <> new.id
    and public.class_slot_minutes(c.time_slot) < public.class_slot_minutes(new.time_slot) + v_svc.duration_minutes
    and public.class_slot_minutes(c.time_slot) + s.duration_minutes > public.class_slot_minutes(new.time_slot)
  order by c.time_slot
  limit 1;
  if found then
    raise exception '%', 'class_overlap: ' || v_other.name || ' ya tiene ' || v_other.title || ' ' || public.es_at(v_other.time_slot) || ' ese día.';
  end if;

  if tg_op = 'INSERT' and (select count(*) from public.class_times c where c.business_id = new.business_id) >= 300 then
    raise exception 'too_many_classes';
  end if;

  -- Cambio de maestro: manda un aviso (R2.1), así que cuenta en el tope (R6.10)
  if tg_op = 'UPDATE' and new.professional_id <> old.professional_id then
    perform public.class_take_notice(new.business_id);
  end if;

  return new;
end;
$$;

drop trigger if exists class_times_guard on public.class_times;
create trigger class_times_guard
  before insert or update of business_id, service_id, professional_id, weekday, time_slot on public.class_times
  for each row execute function public.class_times_guard();

-- Mientras una clase tenga clases fijas, "Lugares por clase" no puede quedar vacío (R1.2)
create or replace function public.services_keep_class_capacity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.capacity is null and old.capacity is not null then
    perform pg_advisory_xact_lock(hashtext('class_times:' || new.business_id::text));
    if exists (select 1 from public.class_times c where c.service_id = new.id) then
      raise exception 'class_keeps_capacity';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists services_keep_class_capacity on public.services;
create trigger services_keep_class_capacity
  before update of capacity on public.services
  for each row execute function public.services_keep_class_capacity();

-- Después de cambiar una clase fija:
--  - nuevo maestro: le pasan las citas próximas de esa clase fija y se le avisa por Telegram (R2.1);
--  - nuevo día: se quitan sus fechas canceladas próximas, que ya no caen en su día (R2.5);
--  - solo nueva hora: las fechas canceladas siguen canceladas (R2.8).
-- Ningún disparador de bookings corre al cambiar professional_id (el único "before update" es el de status).
create or replace function public.class_times_after_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer;
  v_title text;
begin
  if new.professional_id <> old.professional_id then
    update public.bookings b
    set professional_id = new.professional_id
    where b.business_id = new.business_id
      and b.services @> jsonb_build_array(jsonb_build_object('id', new.service_id))
      and extract(dow from b.booking_date)::integer = old.weekday
      and b.time_slot = old.time_slot
      and public.class_is_upcoming(b.booking_date, b.time_slot);
    get diagnostics v_n = row_count;
    select s.title into v_title from public.services s where s.id = new.service_id;
    perform public.send_telegram(
      new.business_id,
      public.class_teacher_change_notice(coalesce(v_title, ''), new.weekday, new.time_slot, v_n),
      array[new.professional_id],
      true
    );
  end if;

  if new.weekday <> old.weekday then
    delete from public.class_cancellations x
    where x.class_time_id = new.id
      and public.class_is_upcoming(x.class_date, old.time_slot);
  end if;

  return null;
end;
$$;

drop trigger if exists class_times_after_change on public.class_times;
create trigger class_times_after_change
  after update of professional_id, weekday on public.class_times
  for each row execute function public.class_times_after_change();

-- 5) Cancelar una fecha (R4.1, R4.2, R4.7, R6.7, R6.10). Primero la fila de la clase fija y luego el candado,
-- el mismo orden que un cambio de maestro, así no se bloquean entre sí.
create or replace function public.class_cancellations_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ct public.class_times%rowtype;
begin
  select * into v_ct from public.class_times c where c.id = new.class_time_id for update;
  if not found or v_ct.business_id <> new.business_id then
    raise exception 'invalid_class';
  end if;

  perform pg_advisory_xact_lock(hashtext('class_times:' || new.business_id::text));

  if exists (
    select 1 from public.class_cancellations x
    where x.class_time_id = new.class_time_id and x.class_date = new.class_date
  ) then
    raise exception 'class_already_cancelled';
  end if;

  if new.class_date is null or not public.class_is_upcoming(new.class_date, v_ct.time_slot)
     or extract(dow from new.class_date)::integer <> v_ct.weekday then
    raise exception 'invalid_cancel_date';
  end if;

  if (
    select count(*)
    from public.class_cancellations x
    join public.class_times c on c.id = x.class_time_id
    where x.business_id = new.business_id and public.class_is_upcoming(x.class_date, c.time_slot)
  ) >= 500 then
    raise exception 'too_many_cancellations';
  end if;

  perform public.class_take_notice(new.business_id);
  return new;
end;
$$;

drop trigger if exists class_cancellations_guard on public.class_cancellations;
create trigger class_cancellations_guard
  before insert on public.class_cancellations
  for each row execute function public.class_cancellations_guard();

-- Aviso de la cancelación a todo el negocio y al maestro, solo con el número de citas (R4.3)
create or replace function public.class_cancellations_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ct public.class_times%rowtype;
  v_title text;
  v_n integer;
begin
  select * into v_ct from public.class_times c where c.id = new.class_time_id;
  select s.title into v_title from public.services s where s.id = v_ct.service_id;
  select count(*) into v_n
  from public.bookings b
  where b.business_id = new.business_id
    and b.services @> jsonb_build_array(jsonb_build_object('id', v_ct.service_id))
    and b.booking_date = new.class_date
    and b.time_slot = v_ct.time_slot;
  perform public.send_telegram(
    new.business_id,
    public.class_cancel_notice(coalesce(v_title, ''), new.class_date, v_ct.time_slot, v_n),
    array[v_ct.professional_id],
    false
  );
  return null;
end;
$$;

drop trigger if exists class_cancellations_after_insert on public.class_cancellations;
create trigger class_cancellations_after_insert
  after insert on public.class_cancellations
  for each row execute function public.class_cancellations_after_insert();

-- Reactivar a mano (R4.8, R6.10). Solo cuando lo hace una persona (pg_trigger_depth() = 1): no bloquea los borrados
-- en cascada ni el de un cambio de día (R2.5).
create or replace function public.class_cancellations_before_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ct public.class_times%rowtype;
begin
  if pg_trigger_depth() > 1 then
    return old;
  end if;

  select * into v_ct from public.class_times c where c.id = old.class_time_id for update;
  perform pg_advisory_xact_lock(hashtext('class_times:' || old.business_id::text));

  if v_ct.id is not null and not public.class_is_upcoming(old.class_date, v_ct.time_slot) then
    raise exception 'invalid_restore_date';
  end if;

  perform public.class_take_notice(old.business_id);
  return old;
end;
$$;

drop trigger if exists class_cancellations_before_delete on public.class_cancellations;
create trigger class_cancellations_before_delete
  before delete on public.class_cancellations
  for each row execute function public.class_cancellations_before_delete();

-- "Siempre sí hay clase" (R4.5): solo al reactivar a mano una fecha próxima de una clase fija que sigue en ese día.
-- No sale al cambiar el día, al quitar la clase fija ni al borrar el servicio.
create or replace function public.class_cancellations_after_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ct public.class_times%rowtype;
  v_title text;
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  select * into v_ct from public.class_times c where c.id = old.class_time_id;
  if v_ct.id is null
     or extract(dow from old.class_date)::integer <> v_ct.weekday
     or not public.class_is_upcoming(old.class_date, v_ct.time_slot) then
    return null;
  end if;
  select s.title into v_title from public.services s where s.id = v_ct.service_id;
  perform public.send_telegram(
    old.business_id,
    public.class_restore_notice(coalesce(v_title, ''), old.class_date, v_ct.time_slot),
    array[v_ct.professional_id],
    false
  );
  return null;
end;
$$;

drop trigger if exists class_cancellations_after_delete on public.class_cancellations;
create trigger class_cancellations_after_delete
  after delete on public.class_cancellations
  for each row execute function public.class_cancellations_after_delete();

-- 6) Funciones sin permiso para nadie (solo las usan los disparadores y create_booking); can_edit_class la llaman las políticas
revoke all on function public.class_slot_minutes(text) from public, anon, authenticated;
revoke all on function public.class_is_upcoming(date, text) from public, anon, authenticated;
revoke all on function public.class_location(uuid, uuid) from public, anon, authenticated;
revoke all on function public.es_time(text) from public, anon, authenticated;
revoke all on function public.es_at(text) from public, anon, authenticated;
revoke all on function public.es_weekday_plural(integer) from public, anon, authenticated;
revoke all on function public.es_date(date) from public, anon, authenticated;
revoke all on function public.class_teacher_change_notice(text, integer, text, integer) from public, anon, authenticated;
revoke all on function public.class_cancel_notice(text, date, text, integer) from public, anon, authenticated;
revoke all on function public.class_restore_notice(text, date, text) from public, anon, authenticated;
revoke all on function public.class_notices_left(uuid) from public, anon, authenticated;
revoke all on function public.class_take_notice(uuid) from public, anon, authenticated;
revoke all on function public.class_times_guard() from public, anon, authenticated;
revoke all on function public.services_keep_class_capacity() from public, anon, authenticated;
revoke all on function public.class_times_after_change() from public, anon, authenticated;
revoke all on function public.class_cancellations_guard() from public, anon, authenticated;
revoke all on function public.class_cancellations_after_insert() from public, anon, authenticated;
revoke all on function public.class_cancellations_before_delete() from public, anon, authenticated;
revoke all on function public.class_cancellations_after_delete() from public, anon, authenticated;
revoke all on function public.can_edit_class(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.can_edit_class(uuid, uuid, uuid) to authenticated;

-- 7) Quién ve y quién cambia (R6.4). Las clases fijas y sus fechas canceladas son públicas, como los servicios.
revoke all on public.class_times, public.class_cancellations, public.class_notices from anon, authenticated;
grant select on public.class_times, public.class_cancellations to anon, authenticated;
grant insert, delete on public.class_times, public.class_cancellations to authenticated;
grant update (weekday, time_slot, professional_id) on public.class_times to authenticated;

drop policy if exists class_times_read on public.class_times;
create policy class_times_read on public.class_times for select to anon, authenticated using (true);
drop policy if exists class_times_insert on public.class_times;
create policy class_times_insert on public.class_times for insert to authenticated
  with check (public.can_edit_class(business_id, service_id, professional_id));
drop policy if exists class_times_update on public.class_times;
create policy class_times_update on public.class_times for update to authenticated
  using (public.can_edit_class(business_id, service_id, professional_id))
  with check (public.can_edit_class(business_id, service_id, professional_id));
drop policy if exists class_times_delete on public.class_times;
create policy class_times_delete on public.class_times for delete to authenticated
  using (public.can_edit_class(business_id, service_id, professional_id));

drop policy if exists class_cancellations_read on public.class_cancellations;
create policy class_cancellations_read on public.class_cancellations for select to anon, authenticated using (true);
drop policy if exists class_cancellations_insert on public.class_cancellations;
create policy class_cancellations_insert on public.class_cancellations for insert to authenticated
  with check (exists (
    select 1 from public.class_times c
    where c.id = class_time_id and c.business_id = class_cancellations.business_id
      and public.can_edit_class(c.business_id, c.service_id, c.professional_id)
  ));
drop policy if exists class_cancellations_delete on public.class_cancellations;
create policy class_cancellations_delete on public.class_cancellations for delete to authenticated
  using (exists (
    select 1 from public.class_times c
    where c.id = class_time_id and c.business_id = class_cancellations.business_id
      and public.can_edit_class(c.business_id, c.service_id, c.professional_id)
  ));
-- class_notices: RLS sin políticas ni permisos (solo la usan las funciones)

-- 8) create_booking: una clase con clases fijas solo se aparta a sus horas, con su maestro y su cupo (R5, R6.1 a R6.3, R6.8).
-- Parche con anclas que se cuentan, en el estilo de las secciones 20 y 21. Cada salto se escribe
-- "if not v_clase_fija then -- 22: salto" … "end if; -- 22: fin del salto". Ningún salto queda abierto a través del bloque
-- del celular: los de horarios se cierran antes de él y el del ciclo "Cupo por clase" se abre después.
do $p22$
declare
  v_def text;
  v_new text;
  v_anon_before boolean;
  v_auth_before boolean;
  v_phone_start constant text := '  -- Límite de citas próximas por celular';
  v_phone_end constant text := 'raise exception ''too_many_bookings''';
  v_phone_old text;
  v_phone_new text;
  v_pos integer;
  v_open integer;
  v_close integer;
  v_a_declare constant text := $t$  v_svc record;
begin
$t$;
  v_a_pro constant text := $t$  -- Profesional: si el negocio tiene profesionales en esta sucursal hay que elegir uno (de esa sucursal o de todas)
$t$;
  v_a_rule20 constant text := $t$  -- La clase tiene un maestro fijo: la cita tiene que ser con él
$t$;
  v_a_start constant text := $t$  v_start := split_part(p_time_slot, ':', 1)::integer * 60 + split_part(p_time_slot, ':', 2)::integer;
  v_end := v_start + v_duration;
$t$;
  v_a_work constant text := $t$  if v_work_start is not null and v_work_end is not null then
$t$;
  v_a_cupo constant text := $t$  -- Cupo por clase: cada servicio con "lugares" cuenta solo las citas de ese mismo servicio
$t$;
  v_a_loop_end constant text := $t$  end loop;
$t$;
  v_declare constant text := $t$  v_svc record;
  -- 22: clase con horario fijo
  v_clase_fija boolean := false;
  v_ct public.class_times%rowtype;
  v_ct_service uuid;
  v_ct_ok boolean;
  v_ct_location uuid;
  v_ct_capacity integer;
  v_ct_taken integer;
begin
$t$;
  v_step constant text := $t$  -- 22: clase con horario fijo. Si el servicio elegido tiene clases fijas, solo se aparta a sus horas y con su maestro.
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

$t$;
  v_open_rule20 constant text := $t$  if not v_clase_fija then -- 22: salto
$t$;
  v_close_before_start constant text := $t$  end if; -- 22: fin del salto

$t$;
  v_open_work constant text := $t$  if not v_clase_fija then -- 22: salto
$t$;
  v_close_before_phone constant text := $t$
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

$t$;
  v_open_cupo constant text := $t$  if not v_clase_fija then -- 22: salto
$t$;
  v_close_cupo constant text := $t$  end if; -- 22: fin del salto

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
$t$;
begin
  v_def := pg_get_functiondef('public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)'::regprocedure);

  -- Si ya se aplicó, no se repite
  if position('-- 22: clase con horario fijo' in v_def) > 0 then
    return;
  end if;

  -- Cada ancla tiene que estar exactamente una vez
  if (length(v_def) - length(replace(v_def, v_a_declare, ''))) / length(v_a_declare) <> 1
     or (length(v_def) - length(replace(v_def, v_a_pro, ''))) / length(v_a_pro) <> 1
     or (length(v_def) - length(replace(v_def, v_a_rule20, ''))) / length(v_a_rule20) <> 1
     or (length(v_def) - length(replace(v_def, v_a_start, ''))) / length(v_a_start) <> 1
     or (length(v_def) - length(replace(v_def, v_a_work, ''))) / length(v_a_work) <> 1
     or (length(v_def) - length(replace(v_def, v_phone_start, ''))) / length(v_phone_start) <> 1
     or (length(v_def) - length(replace(v_def, v_phone_end, ''))) / length(v_phone_end) <> 1
     or (length(v_def) - length(replace(v_def, v_a_cupo, ''))) / length(v_a_cupo) <> 1
     or (length(v_def) - length(replace(v_def, v_a_loop_end, ''))) / length(v_a_loop_end) <> 1 then
    raise exception 'create_booking cambió: revisar el parche de la sección 22';
  end if;

  v_anon_before := has_function_privilege('anon', 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)', 'execute');
  v_auth_before := has_function_privilege('authenticated', 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)', 'execute');

  -- El bloque del celular, tal como está hoy
  v_pos := position(v_phone_start in v_def);
  v_phone_old := substr(v_def, v_pos, position(v_phone_end in v_def) - v_pos + length(v_phone_end));

  v_new := replace(v_def, v_a_declare, v_declare);
  v_new := replace(v_new, v_a_pro, v_step || v_a_pro);
  v_new := replace(v_new, v_a_rule20, v_open_rule20 || v_a_rule20);
  v_new := replace(v_new, v_a_start, v_close_before_start || v_a_start);
  v_new := replace(v_new, v_a_work, v_open_work || v_a_work);
  v_new := replace(v_new, v_phone_start, v_close_before_phone || v_phone_start);
  v_new := replace(v_new, v_a_cupo, v_open_cupo || v_a_cupo);
  v_new := replace(v_new, v_a_loop_end, v_a_loop_end || v_close_cupo);
  execute v_new;

  -- Comprobación: lo que ya hacía sigue ahí (R6.8)
  v_def := pg_get_functiondef('public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)'::regprocedure);
  if position('rate_limited' in v_def) = 0
     or position('slot_taken' in v_def) = 0
     or position('''whatsapp'', s.whatsapp' in v_def) = 0
     or position('''professionalId'', s.professional_id' in v_def) = 0
     or position(v_a_rule20 in v_def) = 0
     or position('invalid_professional' in v_def) = 0
     or position('-- 22: clase con horario fijo' in v_def) = 0
     or position('not_a_class_time' in v_def) = 0 then
    raise exception 'create_booking cambió: revisar el parche de la sección 22 (falta algo)';
  end if;

  -- El bloque del celular está una sola vez y es idéntico al de antes
  if (length(v_def) - length(replace(v_def, v_phone_start, ''))) / length(v_phone_start) <> 1 then
    raise exception 'create_booking cambió: revisar el parche de la sección 22 (bloque del celular)';
  end if;
  v_pos := position(v_phone_start in v_def);
  v_phone_new := substr(v_def, v_pos, position(v_phone_end in v_def) - v_pos + length(v_phone_end));
  if v_phone_new is distinct from v_phone_old then
    raise exception 'create_booking cambió: revisar el parche de la sección 22 (bloque del celular distinto)';
  end if;

  -- Tantos saltos abiertos como cerrados, y ninguno abierto a través del bloque del celular
  v_open := (length(v_def) - length(replace(v_def, '-- 22: salto', ''))) / length('-- 22: salto');
  v_close := (length(v_def) - length(replace(v_def, '-- 22: fin del salto', ''))) / length('-- 22: fin del salto');
  if v_open <> 3 or v_close <> 3 then
    raise exception 'create_booking cambió: revisar el parche de la sección 22 (saltos)';
  end if;
  if (length(substr(v_def, 1, v_pos)) - length(replace(substr(v_def, 1, v_pos), '-- 22: salto', ''))) / length('-- 22: salto')
     <> (length(substr(v_def, 1, v_pos)) - length(replace(substr(v_def, 1, v_pos), '-- 22: fin del salto', ''))) / length('-- 22: fin del salto')
     or position('-- 22: salto' in v_phone_new) > 0
     or position('-- 22: fin del salto' in v_phone_new) > 0 then
    raise exception 'create_booking cambió: revisar el parche de la sección 22 (salto abierto en el bloque del celular)';
  end if;

  -- El ciclo "Cupo por clase" va dentro de un salto, y el conteo de la clase fija después de los candados bookings: y class:
  if not (position(v_open_cupo || v_a_cupo in v_def) > position(v_phone_end in v_def))
     or not (position('hashtext(''class:''' in v_def) > position('hashtext(''bookings:''' in v_def))
     or not (position('select count(*) into v_ct_taken' in v_def) > position('hashtext(''class:''' in v_def)) then
    raise exception 'create_booking cambió: revisar el parche de la sección 22 (orden del cupo)';
  end if;

  -- El "for share" de class_times filtra por negocio
  if position(E'where ct.business_id = p_business\n      and ct.service_id = v_ct_service' in v_def) = 0 then
    raise exception 'create_booking cambió: revisar el parche de la sección 22 (for share)';
  end if;

  -- Los permisos no cambian (hoy, falso para anon y authenticated en esta base)
  if has_function_privilege('anon', 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)', 'execute') <> v_anon_before
     or has_function_privilege('authenticated', 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)', 'execute') <> v_auth_before then
    raise exception 'create_booking cambió: revisar el parche de la sección 22 (permisos)';
  end if;
end;
$p22$;

-- 9) Reagendar: la cita nueva toma el maestro que le dio create_booking (en una clase fija, el de la clase fija),
-- y el aviso de Telegram nombra y avisa al maestro nuevo (R5.9). No cambia lo que regresan.
do $p22$
declare
  v_def text;
  v_new text;
  v_a_update constant text := $t$      waiver_accepted_at = v_old.waiver_accepted_at
  where id = v_new;
$t$;
  v_read constant text := $t$      waiver_accepted_at = v_old.waiver_accepted_at
  where id = v_new;

  -- 22: el maestro de la cita nueva (en una clase fija, create_booking pone el de la clase fija)
  select b.professional_id into v_pro from public.bookings b where b.id = v_new;
$t$;
begin
  v_def := pg_get_functiondef('public.reschedule_booking_core(uuid,uuid,date,text,uuid,text)'::regprocedure);
  if position('-- 22: el maestro de la cita nueva' in v_def) > 0 then
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_a_update, ''))) / length(v_a_update) <> 1
     or position('array[v_old.professional_id, v_pro]' in v_def) = 0 then
    raise exception 'reschedule_booking_core cambió: revisar el parche de la sección 22';
  end if;
  v_new := replace(v_def, v_a_update, v_read);
  execute v_new;
  v_def := pg_get_functiondef('public.reschedule_booking_core(uuid,uuid,date,text,uuid,text)'::regprocedure);
  if position('array[v_old.professional_id' in v_def) = 0 or position('-- 22: el maestro de la cita nueva' in v_def) = 0 then
    raise exception 'reschedule_booking_core cambió: revisar el parche de la sección 22 (falta algo)';
  end if;
end;
$p22$;

do $p22$
declare
  v_def text;
  v_new text;
  v_a_declare constant text := $t$  v_name text;
begin
$t$;
  v_declare constant text := $t$  v_name text;
  v_nuevo uuid; -- 22: el maestro de la cita nueva
begin
$t$;
  v_a_folio constant text := $t$  if v_old.folio is not null then
    update public.bookings set folio = v_old.folio where id = v_new;
  end if;
$t$;
  v_read constant text := $t$  if v_old.folio is not null then
    update public.bookings set folio = v_old.folio where id = v_new;
  end if;

  -- 22: en una clase fija, create_booking pone el maestro de la clase fija
  select b.professional_id into v_nuevo from public.bookings b where b.id = v_new;
$t$;
  v_a_line constant text := 'where pr.id = v_old.professional_id)';
  v_a_array constant text := 'array[v_old.professional_id]';
begin
  v_def := pg_get_functiondef('public.reschedule_my_booking(uuid,uuid,text,date,text,boolean)'::regprocedure);
  if position('-- 22: el maestro de la cita nueva' in v_def) > 0 then
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_a_declare, ''))) / length(v_a_declare) <> 1
     or (length(v_def) - length(replace(v_def, v_a_folio, ''))) / length(v_a_folio) <> 1
     or (length(v_def) - length(replace(v_def, v_a_line, ''))) / length(v_a_line) <> 1
     or (length(v_def) - length(replace(v_def, v_a_array, ''))) / length(v_a_array) <> 1 then
    raise exception 'reschedule_my_booking cambió: revisar el parche de la sección 22';
  end if;
  v_new := replace(v_def, v_a_declare, v_declare);
  v_new := replace(v_new, v_a_folio, v_read);
  v_new := replace(v_new, v_a_line, 'where pr.id = v_nuevo)');
  v_new := replace(v_new, v_a_array, 'array[v_old.professional_id, v_nuevo]');
  execute v_new;
  v_def := pg_get_functiondef('public.reschedule_my_booking(uuid,uuid,text,date,text,boolean)'::regprocedure);
  if position('array[v_old.professional_id, v_nuevo]' in v_def) = 0 or position('where pr.id = v_nuevo)' in v_def) = 0 then
    raise exception 'reschedule_my_booking cambió: revisar el parche de la sección 22 (falta algo)';
  end if;
end;
$p22$;

-- 10) Quitar un acceso con "borrar ficha": si la ficha tiene clases fijas, se quita el acceso y la ficha se queda (R6.9)
do $p22$
declare
  v_def text;
  v_new text;
  v_a constant text := 'and not exists (select 1 from public.bookings b where b.professional_id = v_card) then';
  v_b constant text := 'and not exists (select 1 from public.bookings b where b.professional_id = v_card)'
    || E'\n     and not exists (select 1 from public.class_times ct where ct.professional_id = v_card) then -- 22: ficha con clases fijas';
begin
  v_def := pg_get_functiondef('public.remove_business_admin(uuid,text,boolean)'::regprocedure);
  if position('-- 22: ficha con clases fijas' in v_def) > 0 then
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_a, ''))) / length(v_a) <> 1 then
    raise exception 'remove_business_admin cambió: revisar el parche de la sección 22';
  end if;
  v_new := replace(v_def, v_a, v_b);
  execute v_new;
end;
$p22$;

-- 22-clases-fijas: fin

-- 24-tarjeta-lealtad: inicio
-- Tarjeta de lealtad (sellos). Spec: .kiro/specs/24-tarjeta-lealtad/
-- La tarjeta no guarda sellos: los cuenta con las citas que ya pasaron. Solo se guardan la tarjeta del negocio y
-- los canjes. Se activa por negocio con el paso "Extras por negocio" del README; este bloque no activa a nadie.
-- Necesita las tablas class_times y class_cancellations del bloque 22-clases-fijas (R1.7).

create table if not exists public.loyalty_programs (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  enabled boolean not null default false,
  goal smallint not null default 10 check (goal between 3 and 50),
  reward text not null default '1 clase gratis'
    check (char_length(reward) between 3 and 80 and reward = btrim(reward) and reward !~ '[[:cntrl:]]'
           and reward !~ '[\u0080-\u009f]'
           and strpos(reward, chr(8232)) = 0 and strpos(reward, chr(8233)) = 0),
  starts_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.loyalty_redemptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  phone_key text not null check (phone_key ~ '^[0-9]{10}$'),
  stamps_used smallint not null check (stamps_used between 3 and 50),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create index if not exists loyalty_redemptions_business_phone on public.loyalty_redemptions (business_id, phone_key);

revoke all on table public.loyalty_programs from public, anon, authenticated;
revoke all on table public.loyalty_redemptions from public, anon, authenticated;

alter table public.loyalty_programs enable row level security;
alter table public.loyalty_redemptions enable row level security;

-- La tarjeta la leen los admins del negocio; meta y premio los cambian Dueño y Gerencia, con la tarjeta activa
-- y plan Completa (R1.6, R4.1). Nadie del panel la crea, la borra, la activa ni mueve su inicio (R1.2).
drop policy if exists loyalty_programs_select on public.loyalty_programs;
create policy loyalty_programs_select on public.loyalty_programs
  for select to authenticated using (public.is_business_admin(business_id));
drop policy if exists loyalty_programs_update on public.loyalty_programs;
create policy loyalty_programs_update on public.loyalty_programs
  for update to authenticated
  using (public.my_admin_role(business_id) in ('owner', 'manager') and enabled
         and exists (select 1 from public.businesses b where b.id = business_id and b.plan = 'completa'))
  with check (public.my_admin_role(business_id) in ('owner', 'manager') and enabled
              and exists (select 1 from public.businesses b where b.id = business_id and b.plan = 'completa'));

-- Los canjes los leen Dueño, Gerencia y Recepción; se crean solo con redeem_loyalty; Dueño y Gerencia borran
-- solo los de hoy en Ciudad de México (R3.5, R5.6). La regla del día va en la política y no en un disparador,
-- así borrar un negocio completo (en cascada) sigue funcionando.
drop policy if exists loyalty_redemptions_select on public.loyalty_redemptions;
create policy loyalty_redemptions_select on public.loyalty_redemptions
  for select to authenticated using (public.my_admin_role(business_id) in ('owner', 'manager', 'reception'));
drop policy if exists loyalty_redemptions_delete on public.loyalty_redemptions;
create policy loyalty_redemptions_delete on public.loyalty_redemptions
  for delete to authenticated
  using (public.my_admin_role(business_id) in ('owner', 'manager')
         and (created_at at time zone 'America/Mexico_City')::date = (now() at time zone 'America/Mexico_City')::date);

grant select, update (goal, reward) on table public.loyalty_programs to authenticated;
grant select, delete on table public.loyalty_redemptions to authenticated;

create or replace function public.loyalty_programs_touch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists loyalty_programs_touch on public.loyalty_programs;
create trigger loyalty_programs_touch before update on public.loyalty_programs
  for each row execute function public.loyalty_programs_touch();

-- Llave del celular: los últimos 10 dígitos, con la regla de get_my_tickets y create_booking (R5.4).
-- Con menos de 10 o más de 15 dígitos (también vacío o null) regresa null.
create or replace function public.loyalty_phone_key(p_phone text)
returns text
language sql
immutable
security definer
set search_path = public
as $$
  select case when length(d) between 10 and 15 then right(d, 10) end
  from (select regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') as d) x;
$$;

-- La única lista de lo que cuenta: una fila por visita (celular, fecha y hora) que ya pasó desde el día de
-- activación, sin las de una fecha cancelada de una clase fija (R1.4, R1.7, R1.8). Con p_all = false cuenta
-- solo p_phone_key (con null no da filas); solo get_loyalty_balances pide todo el negocio (R5.9).
create or replace function public.loyalty_visits(p_business uuid, p_phone_key text, p_all boolean)
returns table (phone_key text, booking_date date, time_slot text, titles text)
language sql
stable
security definer
set search_path = public
as $$
  select c.phone_key, c.booking_date, c.time_slot, string_agg(distinct s.title, ', ' order by s.title)
  from (
    select public.loyalty_phone_key(b.customer_phone) as phone_key, b.business_id, b.booking_date, b.time_slot, b.services
    from public.bookings b
    join public.loyalty_programs lp on lp.business_id = b.business_id
    where b.business_id = p_business
      and b.booking_date >= (lp.starts_at at time zone 'America/Mexico_City')::date
      and b.booking_date < (now() at time zone 'America/Mexico_City')::date
      and public.loyalty_phone_key(b.customer_phone) is not null
      and (p_all or public.loyalty_phone_key(b.customer_phone) = p_phone_key)
  ) c
  left join lateral (select e ->> 'title' as title from jsonb_array_elements(coalesce(c.services, '[]'::jsonb)) e) s on true
  where not exists (
    select 1
    from public.class_times ct
    join public.class_cancellations cc on cc.class_time_id = ct.id and cc.class_date = c.booking_date
    where ct.business_id = c.business_id
      and c.services @> jsonb_build_array(jsonb_build_object('id', ct.service_id))
      and ct.time_slot = c.time_slot)
  group by c.phone_key, c.booking_date, c.time_slot;
$$;

-- La única cuenta: visitas menos sellos gastados desde la hora exacta de activación, nunca menos de 0 (R1.5, R1.9).
create or replace function public.loyalty_counts(p_business uuid, p_phone_key text, p_all boolean)
returns table (phone_key text, earned bigint, used bigint, stamps bigint)
language sql
stable
security definer
set search_path = public
as $$
  with p as (select lp.starts_at from public.loyalty_programs lp where lp.business_id = p_business),
  v as (select x.phone_key, count(*) as earned
        from public.loyalty_visits(p_business, p_phone_key, p_all) x
        group by x.phone_key),
  u as (select r.phone_key, sum(r.stamps_used) as used
        from public.loyalty_redemptions r, p
        where r.business_id = p_business and r.created_at >= p.starts_at
          and (p_all or r.phone_key = p_phone_key)
        group by r.phone_key)
  select phone_key, coalesce(v.earned, 0)::bigint, coalesce(u.used, 0)::bigint,
         greatest(0, coalesce(v.earned, 0) - coalesce(u.used, 0))::bigint
  from v full join u using (phone_key);
$$;

-- Sellos de un solo celular (0 si nunca vino, R1.9). Una llave null es invalid_phone (R5.9).
create or replace function public.loyalty_stamps(p_business uuid, p_phone_key text)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_phone_key is null then raise exception 'invalid_phone'; end if;
  return coalesce((select c.stamps from public.loyalty_counts(p_business, p_phone_key, false) c), 0)::integer;
end;
$$;

-- Panel: los sellos de cada celular del negocio, sin tope (R3.1, R3.7, R3.11). [] con la tarjeta apagada (R1.6).
create or replace function public.get_loyalty_balances(p_business uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_enabled boolean;
  v_plan text;
begin
  v_role := public.my_admin_role(p_business);
  if v_role is null or v_role not in ('owner', 'manager', 'reception') then raise exception 'not_allowed'; end if;
  select lp.enabled into v_enabled from public.loyalty_programs lp where lp.business_id = p_business;
  select b.plan into v_plan from public.businesses b where b.id = p_business;
  if not coalesce(v_enabled, false) or v_plan is distinct from 'completa' then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('phoneKey', c.phone_key, 'stamps', c.stamps) order by c.phone_key), '[]'::jsonb)
          from public.loyalty_counts(p_business, null, true) c);
end;
$$;

-- Panel: las fechas que cuentan de un celular (las más recientes, tantas como la meta), con la hora y el nombre
-- de la clase o servicio, sin nombres de clientes (R3.3, R5.3).
create or replace function public.get_loyalty_dates(p_business uuid, p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_enabled boolean;
  v_plan text;
  v_goal integer;
  v_key text;
begin
  v_role := public.my_admin_role(p_business);
  if v_role is null or v_role not in ('owner', 'manager', 'reception') then raise exception 'not_allowed'; end if;
  select lp.enabled, lp.goal into v_enabled, v_goal from public.loyalty_programs lp where lp.business_id = p_business;
  select b.plan into v_plan from public.businesses b where b.id = p_business;
  if not coalesce(v_enabled, false) or v_plan is distinct from 'completa' then raise exception 'loyalty_off'; end if;
  v_key := public.loyalty_phone_key(p_phone);
  if v_key is null then raise exception 'invalid_phone'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('date', x.booking_date, 'time', x.time_slot, 'services', x.titles)
                                    order by x.booking_date desc, x.time_slot desc), '[]'::jsonb)
          from (select v.booking_date, v.time_slot, v.titles
                from public.loyalty_visits(p_business, v_key, false) v
                order by v.booking_date desc, v.time_slot desc
                limit v_goal) x);
end;
$$;

-- Panel: entregar el premio. El servidor cuenta los sellos con un candado por negocio y celular, y gasta la meta
-- de ese día (R3.4, R3.13, R4.2, R5.5).
create or replace function public.redeem_loyalty(p_business uuid, p_phone text)
returns uuid
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_role text;
  v_enabled boolean;
  v_plan text;
  v_goal integer;
  v_key text;
  v_stamps integer;
  v_id uuid;
begin
  v_role := public.my_admin_role(p_business);
  if v_role is null or v_role not in ('owner', 'manager', 'reception') then raise exception 'not_allowed'; end if;
  select lp.enabled, lp.goal into v_enabled, v_goal from public.loyalty_programs lp where lp.business_id = p_business;
  select b.plan into v_plan from public.businesses b where b.id = p_business;
  if not coalesce(v_enabled, false) or v_plan is distinct from 'completa' then raise exception 'loyalty_off'; end if;
  v_key := public.loyalty_phone_key(p_phone);
  if v_key is null then raise exception 'invalid_phone'; end if;
  perform pg_advisory_xact_lock(hashtext('loyalty:' || p_business::text || ':' || v_key));
  v_stamps := public.loyalty_stamps(p_business, v_key);
  if coalesce(v_stamps, 0) < v_goal then raise exception 'not_enough_stamps'; end if;
  insert into public.loyalty_redemptions (business_id, phone_key, stamps_used) values (p_business, v_key, v_goal)
  returning id into v_id;
  return v_id;
end;
$$;

-- Pública: la meta y el premio, solo con la tarjeta activa y plan Completa (R1.1, R2.4, R5.3).
create or replace function public.get_loyalty_program(p_business uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_enabled boolean;
  v_plan text;
  v_goal integer;
  v_reward text;
begin
  select lp.enabled, lp.goal, lp.reward into v_enabled, v_goal, v_reward
  from public.loyalty_programs lp where lp.business_id = p_business;
  select b.plan into v_plan from public.businesses b where b.id = p_business;
  if not coalesce(v_enabled, false) or v_plan is distinct from 'completa' then return null; end if;
  return jsonb_build_object('goal', v_goal, 'reward', v_reward);
end;
$$;

-- Pública: además, los sellos de ese celular, como máximo la meta (R2.1 a R2.3, R5.3, R5.9).
create or replace function public.get_my_loyalty(p_business uuid, p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_enabled boolean;
  v_plan text;
  v_goal integer;
  v_reward text;
  v_key text;
begin
  select lp.enabled, lp.goal, lp.reward into v_enabled, v_goal, v_reward
  from public.loyalty_programs lp where lp.business_id = p_business;
  select b.plan into v_plan from public.businesses b where b.id = p_business;
  if not coalesce(v_enabled, false) or v_plan is distinct from 'completa' then return null; end if;
  v_key := public.loyalty_phone_key(p_phone);
  if v_key is null then raise exception 'invalid_phone'; end if;
  return jsonb_build_object('goal', v_goal, 'reward', v_reward,
                            'stamps', least(coalesce(public.loyalty_stamps(p_business, v_key), 0), v_goal));
end;
$$;

revoke all on function public.loyalty_programs_touch() from public, anon, authenticated;
revoke all on function public.loyalty_phone_key(text) from public, anon, authenticated;
revoke all on function public.loyalty_visits(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.loyalty_counts(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.loyalty_stamps(uuid, text) from public, anon, authenticated;
revoke all on function public.get_loyalty_balances(uuid) from public, anon, authenticated;
revoke all on function public.get_loyalty_dates(uuid, text) from public, anon, authenticated;
revoke all on function public.redeem_loyalty(uuid, text) from public, anon, authenticated;
revoke all on function public.get_loyalty_program(uuid) from public, anon, authenticated;
revoke all on function public.get_my_loyalty(uuid, text) from public, anon, authenticated;
grant execute on function public.get_loyalty_balances(uuid) to authenticated;
grant execute on function public.get_loyalty_dates(uuid, text) to authenticated;
grant execute on function public.redeem_loyalty(uuid, text) to authenticated;
grant execute on function public.get_loyalty_program(uuid) to anon, authenticated;
grant execute on function public.get_my_loyalty(uuid, text) to anon, authenticated;

-- 24-tarjeta-lealtad: fin

-- 28-clases-servicios-talleres: inicio
-- =====================================================================
-- 28. SECCIONES CLASES, SERVICIOS Y TALLERES (un solo negocio, lo prende Balam Logic). Spec: .kiro/specs/28-clases-servicios-talleres/
-- =====================================================================
-- services.activity_type: en cuál sección va cada actividad. Vacía (null, cuenta como Clase), 'clase', 'servicio'
--   o 'taller'. Sin valor por defecto: las actividades que ya existen quedan vacías y las acomoda el dueño.
--   La cambia quien hoy puede cambiar servicios (política services_update, can_manage_business: Dueño o Gerencia); no hay políticas nuevas.
-- businesses.activity_sections (por defecto false): si es true (con plan Completa y sin ser tours), el inicio, Reservar
--   y el panel muestran las tres secciones. La fija Balam Logic (Table Editor › businesses), como commits_payment;
--   authenticated no tiene ningún grant de update en businesses, así que el dueño no la cambia desde su panel.
-- Va después del "revoke all" de las tablas de la sección 4, así correr el archivo completo no borra su grant.
-- Es seguro repetirlo.

alter table public.services add column if not exists activity_type text;

-- Check con nombre, agregado solo si no existe (mismo patrón que services_whatsapp_check).
-- Un check deja pasar null, así que las filas vacías siguen siendo válidas.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'services_activity_type_check' and conrelid = 'public.services'::regclass) then
    alter table public.services
      add constraint services_activity_type_check check (activity_type in ('clase', 'servicio', 'taller'));
  end if;
end;
$$;

grant update (activity_type) on public.services to authenticated;

alter table public.businesses add column if not exists activity_sections boolean not null default false;

-- 28-clases-servicios-talleres: fin

-- =====================================================================
-- 37-una-persona-a-la-vez: inicio
-- Una persona del equipo atiende una sola actividad a la vez. Antes, si todos los servicios de una cita tenían
-- "lugares", create_booking contaba solo las citas de ese mismo servicio y se saltaba el "una persona a la vez" del
-- profesional: en Cami, con sus servicios individuales en "1 lugar", Sarahí aceptaba Dermaplaning y Gelish a las 7:00.
-- Ahora, en una cita libre con profesional, ninguna otra cita suya (en cualquier sucursal) puede cruzarse con esta,
-- salvo que sea la misma clase: los mismos servicios, la misma hora de inicio y la misma sucursal (esa sigue contando
-- sus lugares).
-- Sin profesional y en clases con horario fijo todo queda igual. Spec: .kiro/specs/37-una-persona-a-la-vez/
-- Migración `una_persona_a_la_vez_37`. Antes de aplicarla se guardó supabase/respaldos/37-antes.sql (para volver atrás).
-- Las pruebas están en supabase/pruebas/37-una-persona-a-la-vez.sql (se revierten).
-- Es seguro repetirlo: si la regla ya está, no hace nada. Si create_booking no es la que se esperaba (md5), falla sin
-- cambiar nada. No cambia tablas, datos, políticas ni permisos.

do $p37$
declare
  v_sig constant text := 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)';
  v_md5_antes constant text := '5c641e1765151a071b26c394596d9a2d';
  v_marca constant text := '-- 37: una persona del equipo';
  v_anchor constant text := '  -- Cupo general: se revisa el momento de inicio';
  v_rule constant text := $t$  -- 37: una persona del equipo atiende una sola actividad a la vez. En una cita libre con profesional, ninguna
  -- otra cita suya (en cualquier sucursal) puede cruzarse con esta, salvo que sea la misma clase: los mismos servicios
  -- y la misma hora de inicio (esa cuenta sus lugares abajo). Spec: .kiro/specs/37-una-persona-a-la-vez/
  if not v_clase_fija and v_pro.id is not null and exists (
    select 1
    from public.bookings b
    where b.business_id = p_business
      and b.booking_date = p_date
      and b.professional_id = v_pro.id
      and public.class_slot_minutes(b.time_slot) < v_end
      and public.class_slot_minutes(b.time_slot) + b.total_duration > v_start
      and (
        b.time_slot <> p_time_slot
        or b.location_id is distinct from v_location  -- y en la misma sucursal
        or array(
             select distinct e ->> 'id'
             from jsonb_array_elements(case when jsonb_typeof(b.services) = 'array' then b.services else '[]'::jsonb end) e
             order by 1
           ) is distinct from array(select distinct e ->> 'id' from jsonb_array_elements(v_services) e order by 1)
      )
  ) then
    raise exception 'slot_taken';
  end if;

$t$;
  v_def text;
  v_new text;
  v_anon boolean;
  v_auth boolean;
  v_pos integer;
begin
  v_def := pg_get_functiondef(v_sig::regprocedure);

  -- Si ya se aplicó, no se repite
  if position(v_marca in v_def) > 0 then
    return;
  end if;

  -- Solo sobre la función que se respaldó en supabase/respaldos/37-antes.sql
  if md5(v_def) <> v_md5_antes then
    raise exception 'create_booking cambió: revisar el bloque 37 (md5 %)', md5(v_def);
  end if;

  -- Segunda red: el punto de inserción está una sola vez y después del candado por profesional
  if (length(v_def) - length(replace(v_def, v_anchor, ''))) / length(v_anchor) <> 1
     or position('hashtext(''pro:''' in v_def) = 0
     or position(v_anchor in v_def) < position('hashtext(''pro:''' in v_def) then
    raise exception 'create_booking cambió: revisar el bloque 37 (punto de inserción)';
  end if;

  v_anon := has_function_privilege('anon', v_sig, 'execute');
  v_auth := has_function_privilege('authenticated', v_sig, 'execute');

  v_new := replace(v_def, v_anchor, v_rule || v_anchor);
  execute v_new;

  -- Comprobación: la regla está una vez, en su lugar, y lo que ya hacía sigue ahí
  v_def := pg_get_functiondef(v_sig::regprocedure);
  v_pos := position(v_marca in v_def);
  if (length(v_def) - length(replace(v_def, v_marca, ''))) / length(v_marca) <> 1
     or v_pos < position('hashtext(''pro:''' in v_def)
     or v_pos > position(v_anchor in v_def) then
    raise exception 'create_booking cambió: revisar el bloque 37 (la regla no quedó en su lugar)';
  end if;
  if position('rate_limited' in v_def) = 0
     or position('too_many_bookings' in v_def) = 0
     or position('invalid_professional' in v_def) = 0
     or position('not_a_class_time' in v_def) = 0
     or (length(v_def) - length(replace(v_def, '-- 22: salto', ''))) / length('-- 22: salto') <> 3
     or (length(v_def) - length(replace(v_def, '-- 22: fin del salto', ''))) / length('-- 22: fin del salto') <> 3 then
    raise exception 'create_booking cambió: revisar el bloque 37 (falta algo de antes)';
  end if;

  -- Sigue siendo security definer con search_path fijo, y los permisos no cambiaron
  if not (select p.prosecdef and p.proconfig = array['search_path=public'] from pg_proc p where p.oid = v_sig::regprocedure)
     or has_function_privilege('anon', v_sig, 'execute') <> v_anon
     or has_function_privilege('authenticated', v_sig, 'execute') <> v_auth then
    raise exception 'create_booking cambió: revisar el bloque 37 (permisos o security definer)';
  end if;
end;
$p37$;

-- Segunda parte (revisión del PR #82): la misma clase también tiene que ser en la misma sucursal; si no, una persona
-- que atiende en todas las sucursales podía dar la misma clase grupal a la misma hora en dos. En una base nueva el
-- primer do ya inserta la regla completa y esto no hace nada. En la base en vivo, que tenía la regla de la primera
-- migración (md5 a881bf9b00cf3f827ee7659232e7b694), agrega la línea de la sucursal. Migración
-- `una_persona_a_la_vez_37_sucursal`. Las dos rutas dejan la misma función (lo revisa tests/una-persona-base.test.ts).

do $p37b$
declare
  v_sig constant text := 'public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)';
  v_md5_v1 constant text := 'a881bf9b00cf3f827ee7659232e7b694';
  v_marca constant text := '-- 37: una persona del equipo';
  v_old_frag constant text := $t$        b.time_slot <> p_time_slot
        or array(
$t$;
  v_new_frag constant text := $t$        b.time_slot <> p_time_slot
        or b.location_id is distinct from v_location  -- y en la misma sucursal
        or array(
$t$;
  v_def text;
  v_new text;
  v_anon boolean;
  v_auth boolean;
begin
  v_def := pg_get_functiondef(v_sig::regprocedure);

  -- Si ya tiene la sucursal (base nueva o ya aplicado), no se repite
  if position(v_new_frag in v_def) > 0 then
    return;
  end if;

  -- Solo sobre la función que dejó la primera migración
  if md5(v_def) <> v_md5_v1 then
    raise exception 'create_booking cambió: revisar el bloque 37, parte de la sucursal (md5 %)', md5(v_def);
  end if;
  if (length(v_def) - length(replace(v_def, v_old_frag, ''))) / length(v_old_frag) <> 1 then
    raise exception 'create_booking cambió: revisar el bloque 37, parte de la sucursal (fragmento)';
  end if;

  v_anon := has_function_privilege('anon', v_sig, 'execute');
  v_auth := has_function_privilege('authenticated', v_sig, 'execute');

  v_new := replace(v_def, v_old_frag, v_new_frag);
  execute v_new;

  -- Comprobación: quedó la sucursal, la regla sigue una sola vez y lo que ya hacía sigue ahí
  v_def := pg_get_functiondef(v_sig::regprocedure);
  if position(v_new_frag in v_def) = 0
     or (length(v_def) - length(replace(v_def, v_marca, ''))) / length(v_marca) <> 1
     or position('rate_limited' in v_def) = 0
     or position('too_many_bookings' in v_def) = 0
     or position('invalid_professional' in v_def) = 0
     or position('not_a_class_time' in v_def) = 0 then
    raise exception 'create_booking cambió: revisar el bloque 37, parte de la sucursal (falta algo)';
  end if;

  -- Sigue siendo security definer con search_path fijo, y los permisos no cambiaron
  if not (select p.prosecdef and p.proconfig = array['search_path=public'] from pg_proc p where p.oid = v_sig::regprocedure)
     or has_function_privilege('anon', v_sig, 'execute') <> v_anon
     or has_function_privilege('authenticated', v_sig, 'execute') <> v_auth then
    raise exception 'create_booking cambió: revisar el bloque 37, parte de la sucursal (permisos o security definer)';
  end if;
end;
$p37b$;

-- 37-una-persona-a-la-vez: fin

-- 39-conectar-ia, puerta: inicio
-- Un "pase de IA" es el token que Supabase le da a Claude cuando una persona lo autoriza (OAuth). Trae el correo de esa
-- persona y el rol authenticated, así que las reglas de abajo lo confundirían con su sesión del panel y dejarían cambiar
-- precios, citas o accesos. Se reconoce porque trae client_id; una sesión normal no.
-- Esta función corre antes de CADA petición a /rest/v1/ (tablas y funciones, también las que se agreguen después) y
-- rechaza esos pases con 403. El conector de IA lee por su lado, con la llave de servicio y sus propias revisiones.
--
-- Si algún día hay que quitarla de emergencia (antes, apagar OAuth Server en Supabase):
--   alter role authenticator reset pgrst.db_pre_request;
--   notify pgrst, 'reload config';
-- No borrar la función sin hacer eso primero: la API entera dejaría de contestar.
create or replace function public.bloquear_pases_de_ia()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'client_id' is not null then
    raise sqlstate 'PT403' using message = 'ai_token_not_allowed';
  end if;
end;
$$;

revoke all on function public.bloquear_pases_de_ia() from public;
grant execute on function public.bloquear_pases_de_ia() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'public.bloquear_pases_de_ia';
notify pgrst, 'reload config';
-- 39-conectar-ia, puerta: fin

-- 39-conectar-ia, conexiones: inicio
-- Qué negocios tienen encendida la conexión con su IA y qué se ha consultado. Solo las usa la función mcp-negocio, con la
-- llave de servicio: tienen RLS sin políticas y sin permisos para anon ni authenticated.
-- Se enciende y se apaga con supabase/activar-ia.sql y supabase/desactivar-ia.sql.
create table if not exists public.ai_connections (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  enabled boolean not null default false,
  starts_at timestamptz,
  expires_at timestamptz,
  constraint ai_connections_dates check (not enabled or (starts_at is not null and expires_at is not null and expires_at > starts_at))
);
alter table public.ai_connections enable row level security;
revoke all on table public.ai_connections from public, anon, authenticated;

-- Registro de consultas: nada de nombres, celulares, correos ni lo que se preguntó
create table if not exists public.ai_access_log (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null,
  tool text not null check (char_length(tool) between 1 and 60),
  result text not null default 'error' check (result in ('error', 'ok', 'limit', 'inactive')),
  created_at timestamptz not null default now()
);
create index if not exists ai_access_log_business_time on public.ai_access_log (business_id, created_at);
alter table public.ai_access_log enable row level security;
revoke all on table public.ai_access_log from public, anon, authenticated;

-- ¿Esta persona puede consultar este negocio con su IA? null = no (sin decir por qué).
-- my_admin_role lee la sesión y el conector usa la llave de servicio: por eso recibe el correo.
create or replace function public.ai_check_access(p_slug text, p_email text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'businessId', b.id,
    'connected', b.plan = 'completa' and b.category <> 'tours' and exists (
      select 1 from public.ai_connections c where c.business_id = b.id and c.enabled and now() < c.expires_at
    )
  )
  from public.businesses b
  join public.admins a on a.business_id = b.id
  where b.slug = p_slug
    and b.active
    and coalesce(p_email, '') <> ''
    and lower(a.email) = lower(p_email)
    and a.role in ('owner', 'manager')
  limit 1;
$$;

-- Anota la consulta y dice si se permite: 60 por negocio cada 10 minutos. El candado evita que dos a la vez se salten el
-- límite. Las rechazadas se anotan, pero no cuentan para el límite.
create or replace function public.ai_begin_call(p_business uuid, p_user uuid, p_tool text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_allowed boolean;
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('ai_call:' || p_business::text, 0));
  select count(*) < 60 into v_allowed
  from public.ai_access_log
  where business_id = p_business and created_at > now() - interval '10 minutes' and result <> 'limit';
  insert into public.ai_access_log (business_id, user_id, tool, result)
  values (p_business, p_user, p_tool, case when v_allowed then 'error' else 'limit' end)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'allowed', v_allowed);
end;
$$;

create or replace function public.ai_end_call(p_id bigint, p_result text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.ai_access_log set result = p_result where id = p_id and result = 'error';
$$;

revoke all on function public.ai_check_access(text, text) from public, anon, authenticated;
revoke all on function public.ai_begin_call(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.ai_end_call(bigint, text) from public, anon, authenticated;
grant execute on function public.ai_check_access(text, text) to service_role;
grant execute on function public.ai_begin_call(uuid, uuid, text) to service_role;
grant execute on function public.ai_end_call(bigint, text) to service_role;

-- Encender por un año (supabase/activar-ia.sql). Regresa hasta cuándo queda encendida.
create or replace function public.ai_enable(p_slug text)
returns timestamptz
language plpgsql
set search_path = public
as $$
declare
  v_until timestamptz;
begin
  insert into public.ai_connections (business_id, enabled, starts_at, expires_at)
  select id, true, now(), now() + interval '1 year'
  from public.businesses
  where slug = p_slug and active and plan = 'completa' and category <> 'tours'
  on conflict (business_id) do update set enabled = true, starts_at = excluded.starts_at, expires_at = excluded.expires_at
  returning expires_at into v_until;
  if v_until is null then
    raise exception 'No se encendió: el negocio no existe, está inactivo, es de tours o es plan Básica';
  end if;
  return v_until;
end;
$$;

-- Apagar (supabase/desactivar-ia.sql): primero la conexión, que surte efecto en la siguiente consulta. Luego cierra las
-- sesiones de IA de sus personas (no las del panel). Esas tablas son internas de Supabase: si un día cambian, la conexión
-- queda apagada de todos modos y el mensaje dice qué faltó.
create or replace function public.ai_disable(p_slug text)
returns text
language plpgsql
set search_path = public
as $$
declare
  v_business uuid := (select id from public.businesses where slug = p_slug);
  v_users uuid[];
  v_pending text := '';
begin
  if v_business is null then
    raise exception 'No existe ese negocio';
  end if;
  update public.ai_connections set enabled = false where business_id = v_business;

  begin
    select coalesce(array_agg(u.id), '{}') into v_users
    from auth.users u join public.admins a on lower(a.email) = lower(u.email)
    where a.business_id = v_business;
  exception when others then
    return 'Conexión apagada. FALTÓ cerrar las sesiones de IA: ' || sqlerrm;
  end;
  -- En este orden: sin autorizaciones a medias ni permisos, ya no puede nacer una sesión después de borrarlas
  begin
    delete from auth.oauth_authorizations where user_id = any (v_users);
  exception when others then
    v_pending := v_pending || ' autorizaciones a medias (' || sqlerrm || ')';
  end;
  begin
    update auth.oauth_consents set revoked_at = now() where user_id = any (v_users) and revoked_at is null;
  exception when others then
    v_pending := v_pending || ' permisos (' || sqlerrm || ')';
  end;
  begin
    delete from auth.sessions where user_id = any (v_users) and oauth_client_id is not null;
  exception when others then
    v_pending := v_pending || ' sesiones (' || sqlerrm || ')';
  end;
  return case when v_pending = '' then 'Conexión apagada y sesiones de IA cerradas.'
    else 'Conexión apagada. FALTÓ cerrar:' || v_pending end;
end;
$$;

-- Solo se corren a mano en el SQL Editor
revoke all on function public.ai_enable(text) from public, anon, authenticated, service_role;
revoke all on function public.ai_disable(text) from public, anon, authenticated, service_role;

-- El registro se borra solo a los 90 días, aunque nadie use el conector (todos los días a las 3:17 a.m. de CDMX)
do $ia_cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ai-access-log-90-dias', '17 9 * * *',
      $sql$delete from public.ai_access_log where created_at < now() - interval '90 days'$sql$);
  else
    raise warning 'pg_cron no está disponible: el registro de IA no se borrará solo';
  end if;
end;
$ia_cron$;

-- /conectar-ia es la pantalla para autorizar a la IA: ningún negocio puede usar esa dirección
alter table public.businesses drop constraint if exists businesses_slug_check;
alter table public.businesses add constraint businesses_slug_check
  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
         and char_length(slug) between 2 and 40
         and slug not in ('admin', 'api', 'app', 'assets', 'conectar-ia'));
-- 39-conectar-ia, conexiones: fin

-- 47-seguridad-busquedas: inicio
-- Seguridad de búsquedas públicas. Spec: .kiro/specs/47-seguridad-busquedas/

-- 1) Límite de búsquedas por celular: 40 fallos en 10 minutos por conexión (R1.1 a R1.3).
-- No guarda el celular ni la IP: solo una huella de la conexión, que se borra en menos de dos horas.
create table if not exists public.phone_lookup_misses (
  id bigint generated always as identity primary key,
  conexion text not null,
  origen text not null,
  created_at timestamptz not null default now()
);
create index if not exists phone_lookup_misses_conexion_idx on public.phone_lookup_misses (conexion, origen, created_at);
create index if not exists phone_lookup_misses_created_idx on public.phone_lookup_misses (created_at);
alter table public.phone_lookup_misses enable row level security;
revoke all on table public.phone_lookup_misses from public, anon, authenticated;

-- false: revisa el límite. true: anota una búsqueda que no encontró nada.
create or replace function public.phone_lookup_guard(p_origen text, p_registrar boolean)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_ip text;
  v_red inet;
  v_conexion text;
begin
  -- Un GET corre en solo lectura: no podría anotar el fallo y el límite no contaría. La app siempre usa POST.
  if current_setting('transaction_read_only') = 'on' then raise exception 'method_not_allowed'; end if;

  -- cf-connecting-ip lo pone Cloudflare: el visitante no lo puede falsificar
  v_ip := btrim(coalesce(nullif(v_headers ->> 'cf-connecting-ip', ''), split_part(v_headers ->> 'x-forwarded-for', ',', 1)));
  if coalesce(v_ip, '') = '' then return; end if;
  begin
    v_red := v_ip::inet;
  exception when others then
    return;
  end;
  -- En IPv6 una misma persona tiene toda una red /64
  if family(v_red) = 6 then v_red := network(set_masklen(v_red, 64)); end if;
  v_conexion := encode(sha256(convert_to('busquedas:' || v_red::text, 'UTF8')), 'hex');

  -- Una búsqueda a la vez por conexión, para que muchas simultáneas no pasen el límite
  perform pg_advisory_xact_lock(hashtextextended('busquedas:' || v_conexion, 0));
  if p_registrar then
    insert into public.phone_lookup_misses (conexion, origen) values (v_conexion, p_origen);
  elsif (select count(*) from public.phone_lookup_misses m
         where m.conexion = v_conexion and m.origen = p_origen and m.created_at > now() - interval '10 minutes') >= 40 then
    raise exception 'rate_limited';
  end if;
end;
$$;
revoke all on function public.phone_lookup_guard(text, boolean) from public, anon, authenticated;

do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('phone-lookup-misses-1-hora', '7 * * * *',
      $sql$delete from public.phone_lookup_misses where created_at < now() - interval '1 hour'$sql$);
  else
    raise warning 'pg_cron no está disponible: las huellas de búsquedas no se borrarán solas';
  end if;
end;
$cron$;

create or replace function public.get_my_tickets(p_business uuid, p_phone text)
returns table (
  id uuid,
  booking_date date,
  time_slot text,
  services jsonb,
  total_price integer,
  total_duration integer,
  location_id uuid,
  location_name text,
  location_address text,
  location_maps_url text,
  folio text,
  waiver_accepted boolean,
  professional_id uuid,
  professional_name text,
  status text,
  departure_id uuid,
  adults integer,
  children integer,
  party_size integer
)
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_digits text;
begin
  v_digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(v_digits) < 10 or length(v_digits) > 15 then
    raise exception 'invalid_phone';
  end if;
  perform public.phone_lookup_guard('citas', false);

  return query
    select b.id, b.booking_date, b.time_slot, b.services, b.total_price, b.total_duration,
           b.location_id, l.name, l.address, l.maps_url, b.folio, (b.waiver_accepted_at is not null),
           b.professional_id, pr.name, b.status, b.departure_id, b.adults, b.children, b.party_size
    from public.bookings b
    left join public.locations l on l.id = b.location_id
    left join public.professionals pr on pr.id = b.professional_id
    where b.business_id = p_business
      and right(regexp_replace(b.customer_phone, '\D', '', 'g'), 10) = right(v_digits, 10)
      and b.booking_date >= (now() at time zone 'America/Mexico_City')::date
    order by b.booking_date, b.time_slot;
  -- Quien tiene sellos sí es cliente: no cuenta como fallo (R1.2)
  if not found and coalesce(public.loyalty_stamps(p_business, right(v_digits, 10)), 0) = 0 then
    perform public.phone_lookup_guard('citas', true);
  end if;
end;
$$;

create or replace function public.get_my_loyalty(p_business uuid, p_phone text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_enabled boolean;
  v_plan text;
  v_goal integer;
  v_reward text;
  v_key text;
  v_stamps integer;
begin
  select lp.enabled, lp.goal, lp.reward into v_enabled, v_goal, v_reward
  from public.loyalty_programs lp where lp.business_id = p_business;
  select b.plan into v_plan from public.businesses b where b.id = p_business;
  if not coalesce(v_enabled, false) or v_plan is distinct from 'completa' then return null; end if;
  v_key := public.loyalty_phone_key(p_phone);
  if v_key is null then raise exception 'invalid_phone'; end if;
  perform public.phone_lookup_guard('sellos', false);
  v_stamps := coalesce(public.loyalty_stamps(p_business, v_key), 0);
  -- Quien tiene una cita próxima sí es cliente, aunque todavía no junte sellos (R1.2)
  if v_stamps = 0 and not exists (
    select 1 from public.bookings b
    where b.business_id = p_business
      and right(regexp_replace(b.customer_phone, '\D', '', 'g'), 10) = v_key
      and b.booking_date >= (now() at time zone 'America/Mexico_City')::date
  ) then
    perform public.phone_lookup_guard('sellos', true);
  end if;
  return jsonb_build_object('goal', v_goal, 'reward', v_reward,
                            'stamps', least(v_stamps, v_goal));
end;
$$;

-- La app ya no usa estas dos (usa get_my_tickets y get_booked_slots): se cierran (R1.5)
revoke all on function public.get_my_bookings(uuid, text) from public, anon, authenticated;
revoke all on function public.get_taken_slots(uuid, date) from public, anon, authenticated;

-- 2) Horarios ocupados: solo de hoy en adelante (R2.1)
create or replace function public.get_booked_slots(p_business uuid, p_from date default current_date)
returns table (booking_date date, time_slot text, total_duration integer, location_id uuid, professional_id uuid, service_ids uuid[])
language sql
stable
security definer
set search_path = public
as $$
  select b.booking_date, b.time_slot, b.total_duration, b.location_id, b.professional_id,
    array(
      select (e ->> 'id')::uuid
      from jsonb_array_elements(case when jsonb_typeof(b.services) = 'array' then b.services else '[]'::jsonb end) e
      where e ->> 'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
  from public.bookings b
  where b.business_id = p_business
    and b.booking_date >= greatest(p_from, (now() at time zone 'America/Mexico_City')::date)
    and b.booking_date <= p_from + 120
  order by b.booking_date, b.time_slot;
$$;

-- 3) Fotos incrustadas: tienen que empezar como un JPEG, PNG o WebP de verdad (R3.1)
alter table public.professionals drop constraint if exists professionals_photo_url_check;
alter table public.professionals add constraint professionals_photo_url_check
  check (char_length(photo_url) <= 150000
         and (photo_url = ''
              or photo_url ~* '^https?://[^ ]+$'
              or photo_url ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/=]+$'
              or photo_url ~ '^data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$'
              or photo_url ~ '^data:image/webp;base64,UklGR[A-Za-z0-9+/=]+$'
              or photo_url ~ '^[A-Za-z0-9_./-]+$'));
alter table public.services drop constraint if exists services_photo_url_check;
alter table public.services add constraint services_photo_url_check
  check (char_length(photo_url) <= 150000
         and (photo_url = ''
              or photo_url ~* '^https?://[^ ]+$'
              or photo_url ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/=]+$'
              or photo_url ~ '^data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$'
              or photo_url ~ '^data:image/webp;base64,UklGR[A-Za-z0-9+/=]+$'
              or photo_url ~ '^[A-Za-z0-9_./-]+$'));
-- 47-seguridad-busquedas: fin
