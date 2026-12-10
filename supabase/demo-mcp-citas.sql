-- Citas de ejemplo para la demo del MCP (barbería demo, slug demo-barberia).
--
-- Qué hace: borra las citas de ejemplo anteriores (folios IA01 a IA41) y las vuelve a crear con fechas
-- alrededor de HOY: unas 8 semanas de historial y unos 9 días de citas próximas. Así la demo del MCP
-- siempre tiene algo que contestar a "¿qué citas tengo mañana?" o "¿cuánto vendí este mes?".
--
-- Las fechas se cuentan desde el jueves más cercano a hoy (hasta 3 días antes o después) para respetar
-- los días de descanso: el negocio cierra en domingo, Marco descansa en lunes y Dani en miércoles.
-- Lo ideal es correrlo el día de la demo o uno antes.
--
-- Las citas de hace más de una semana quedan con la reseña de Google ya pedida (ver el final).
-- No manda avisos de Telegram (app.skip_notify). Solo toca citas de demo-barberia con folio IA%;
-- las citas de prueba con otros folios se quedan. Nombres y teléfonos (55000001xx) son inventados.
--
-- Cómo usarlo: Supabase › SQL Editor › pegar todo › Run (pide confirmar porque lleva DELETE).
-- Para solo borrarlas: correr nada más el DELETE de abajo.

begin;
set local app.skip_notify = '1';

delete from public.bookings
where business_id = (select id from public.businesses where slug = 'demo-barberia')
  and folio like 'IA%';

with base as (
  select id as biz,
         hoy + ((7 - extract(isodow from hoy)::int) % 7 - 3) as jueves
  from public.businesses,
       (select (now() at time zone 'America/Mexico_City')::date as hoy) h
  where slug = 'demo-barberia'
)
insert into public.bookings
  (business_id, customer_name, customer_phone, services, total_price, total_duration,
   booking_date, time_slot, created_at, folio, professional_id, status)
select b.biz, v.nombre, v.tel, v.servicios::jsonb, v.total, v.duracion,
       b.jueves + v.dias, v.hora,
       least(now(), ((b.jueves + v.dias - v.antes) + time '10:00') at time zone 'America/Mexico_City'),
       v.folio, v.profesional::uuid, v.estado
from base b,
(values
  ('IA01', 'Fernando Ruiz', '5500000105', -56, '15:00', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}, {"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 250, 50, '7efa9594-6a14-41f4-b5ec-707cc063324c', 'confirmed', 4),
  ('IA02', 'Iván Guerrero', '5500000111', -55, '14:30', '[{"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 100, 20, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'confirmed', 1),
  ('IA03', 'Diego Castillo', '5500000104', -55, '17:00', '[{"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 100, 20, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 3),
  ('IA04', 'Carlos Mendoza', '5500000101', -54, '12:00', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}, {"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 250, 50, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 4),
  ('IA05', 'Andrés Morales', '5500000110', -52, '10:30', '[{"id": "4ad66d58-1c40-4180-aa03-115154eb9a20", "price": 250, "title": "Limpieza facial", "description": "", "durationMinutes": 45}]', 250, 45, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 2),
  ('IA06', 'Jorge Ramírez', '5500000102', -51, '10:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '7efa9594-6a14-41f4-b5ec-707cc063324c', 'confirmed', 2),
  ('IA07', 'Ricardo Vega', '5500000106', -51, '17:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'confirmed', 1),
  ('IA08', 'Alejandro Núñez', '5500000107', -50, '15:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}, {"id": "4ad66d58-1c40-4180-aa03-115154eb9a20", "price": 250, "title": "Limpieza facial", "description": "", "durationMinutes": 45}]', 400, 75, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'confirmed', 1),
  ('IA09', 'Emilio Rojas', '5500000108', -48, '13:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 2),
  ('IA10', 'Miguel Ángel Torres', '5500000103', -47, '13:00', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'confirmed', 5),
  ('IA11', 'Diego Castillo', '5500000104', -47, '18:00', '[{"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 100, 20, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 4),
  ('IA12', 'Iván Guerrero', '5500000111', -43, '13:30', '[{"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 100, 20, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'confirmed', 1),
  ('IA13', 'Carlos Mendoza', '5500000101', -42, '11:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}, {"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 250, 50, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 3),
  ('IA14', 'Diego Castillo', '5500000104', -37, '12:00', '[{"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 100, 20, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 4),
  ('IA15', 'Sebastián Flores', '5500000109', -35, '14:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}, {"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 250, 50, '7efa9594-6a14-41f4-b5ec-707cc063324c', 'confirmed', 3),
  ('IA16', 'Miguel Ángel Torres', '5500000103', -34, '19:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'confirmed', 5),
  ('IA17', 'Jorge Ramírez', '5500000102', -31, '14:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '7efa9594-6a14-41f4-b5ec-707cc063324c', 'confirmed', 4),
  ('IA18', 'Alejandro Núñez', '5500000107', -30, '15:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'confirmed', 4),
  ('IA19', 'Diego Castillo', '5500000104', -29, '18:30', '[{"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 100, 20, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 5),
  ('IA20', 'Carlos Mendoza', '5500000101', -26, '11:00', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 4),
  ('IA21', 'Emilio Rojas', '5500000108', -21, '13:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 2),
  ('IA22', 'Miguel Ángel Torres', '5500000103', -20, '19:00', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'confirmed', 5),
  ('IA23', 'Diego Castillo', '5500000104', -19, '15:00', '[{"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 100, 20, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 3),
  ('IA24', 'Sebastián Flores', '5500000109', -19, '15:00', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}, {"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 250, 50, '7efa9594-6a14-41f4-b5ec-707cc063324c', 'confirmed', 1),
  ('IA25', 'Carlos Mendoza', '5500000101', -13, '16:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 1),
  ('IA26', 'Jorge Ramírez', '5500000102', -12, '14:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '7efa9594-6a14-41f4-b5ec-707cc063324c', 'confirmed', 5),
  ('IA27', 'Alejandro Núñez', '5500000107', -9, '19:00', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'confirmed', 4),
  ('IA28', 'Diego Castillo', '5500000104', -7, '17:00', '[{"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 100, 20, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 1),
  ('IA29', 'Miguel Ángel Torres', '5500000103', -6, '15:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'confirmed', 2),
  ('IA30', 'Sebastián Flores', '5500000109', -3, '13:00', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}, {"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 250, 50, '7efa9594-6a14-41f4-b5ec-707cc063324c', 'confirmed', 4),
  ('IA31', 'Carlos Mendoza', '5500000101', -1, '19:00', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}, {"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 250, 50, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 1),
  ('IA32', 'Rodrigo Sánchez', '5500000113', 1, '15:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 1),
  ('IA33', 'Pablo Herrera', '5500000114', 1, '16:00', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '7efa9594-6a14-41f4-b5ec-707cc063324c', 'pending', 3),
  ('IA34', 'Héctor Navarro', '5500000116', 2, '14:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'pending', 2),
  ('IA35', 'Tomás Aguilar', '5500000115', 2, '15:30', '[{"id": "4ad66d58-1c40-4180-aa03-115154eb9a20", "price": 250, "title": "Limpieza facial", "description": "", "durationMinutes": 45}]', 250, 45, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'pending', 4),
  ('IA36', 'Óscar Delgado', '5500000112', 4, '13:30', '[{"id": "383dcd33-fb14-470c-a95e-31458b40f525", "price": 800, "title": "Paquete novio", "description": "", "durationMinutes": 120}]', 800, 120, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 4),
  ('IA37', 'Diego Castillo', '5500000104', 4, '17:30', '[{"id": "7847afb3-1ee4-416b-b22f-738dae98ec97", "price": 100, "title": "Arreglo de barba", "description": "Perfilado con navaja y toalla caliente", "durationMinutes": 20}]', 100, 20, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'confirmed', 4),
  ('IA38', 'Miguel Ángel Torres', '5500000103', 7, '13:00', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'confirmed', 7),
  ('IA39', 'Jorge Ramírez', '5500000102', 8, '11:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '7efa9594-6a14-41f4-b5ec-707cc063324c', 'confirmed', 8),
  ('IA40', 'Alejandro Núñez', '5500000107', 8, '18:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}, {"id": "4ad66d58-1c40-4180-aa03-115154eb9a20", "price": 250, "title": "Limpieza facial", "description": "", "durationMinutes": 45}]', 400, 75, '92140f97-f8c5-42ff-98ef-36fe78670ebc', 'confirmed', 8),
  ('IA41', 'Emilio Rojas', '5500000108', 9, '12:30', '[{"id": "23bca803-3435-441d-9826-36deafcabf55", "price": 150, "title": "Corte de cabello", "description": "Clásico o moderno, con máquina y tijera", "durationMinutes": 30}]', 150, 30, '4fd0ffa2-2b26-40af-a864-0b79487ae4f9', 'pending', 9)
) as v(folio, nombre, tel, dias, hora, servicios, total, duracion, profesional, estado, antes);

-- Reseñas en Google: a las citas de hace más de una semana ya se les pidió la reseña (al día siguiente, a mediodía).
-- Así "Pedir reseña" (panel y resenas_por_pedir) deja por pedir solo las recientes y muestra
-- "Ya se la pediste ... en otra visita" a los clientes que repiten.
update public.bookings
set review_requested_at = ((booking_date + 1) + time '12:00') at time zone 'America/Mexico_City'
where business_id = (select id from public.businesses where slug = 'demo-barberia')
  and folio like 'IA%'
  and booking_date < (now() at time zone 'America/Mexico_City')::date - 7;

commit;
