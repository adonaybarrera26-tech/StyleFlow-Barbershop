# Tareas: tarjeta de lealtad (sellos)

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

- [ ] 1. Tablas, permisos y funciones en la base
  - Pruebas:
    - `tests/lealtad-base.test.ts` (lee `schema.sql`):
      - tablas, `check`, RLS y políticas, con la regla del día en la política `delete`;
      - `revoke all` antes de cada `grant`, y los `grant` exactos (sin `enabled` ni `starts_at` en el `update`);
      - solo `loyalty_counts` escribe `greatest(0`;
      - el bloque se puede correr varias veces (`if not exists`, `drop … if exists`, `create or replace`);
      - `search_path` fijo en cada función; candado en `redeem_loyalty`;
      - `get_loyalty_balances` y `redeem_loyalty` usan la misma cuenta (`loyalty_counts`);
      - el canje sin nombres;
      - funciones internas sin permiso para nadie;
      - el bloque no trae ningún `slug` de cliente.
    - `supabase/pruebas/24-tarjeta-lealtad.sql`: R1.1 (Básica), R1.2, R1.4, R1.5, R3.3 a R3.8, R3.10, R4.2 y R5.1 a R5.6, con sesiones simuladas, casos positivos y negativos, y un negocio `demo-*` creado y borrado dentro del bloque.
  - Código: bloque `24-tarjeta-lealtad` y migración en Supabase.
    - Conteo y huella de `bookings` antes y después: iguales.
    - `select` de `loyalty_programs` después: vacía (nadie activado).
  - Asesores de seguridad sin alertas nuevas.
  - _Requisitos: R1.1, R1.2, R1.4, R1.5, R3.3, R3.4, R3.5, R3.6, R3.7, R3.8, R3.10, R4.2, R5.1, R5.2, R5.3, R5.4, R5.5, R5.6_

- [ ] 2. Lógica de la tarjeta
  - Pruebas en `tests/lealtad.test.ts`:
    - `loyaltyProgress`: 0, 1, 7, 9, 10 y 13 de 10; meta 50 en 5 renglones;
    - `loyaltyLine`: los textos exactos de R2.1 a R2.3, "Te faltan" y "Te falta", "clases" y "citas";
    - `buildLoyaltyWhatsApp` con el primer nombre;
    - `isRedemptionUndoable`: hoy sí, ayer no, y de noche en Ciudad de México;
    - `loyaltyErrorMessage`;
    - `customersWithStamps`: por los 10 dígitos; 0 si el celular no viene en los saldos; sin sellos si los saldos son `null` (R3.9).
  - Código: `services/loyalty.ts` y tipos.
  - _Requisitos: R2.1, R2.2, R2.3, R3.1, R3.2, R3.5, R3.9_

- [ ] 3. Datos
  - Pruebas en `tests/lealtad.test.ts`:
    - sin Supabase, todas las funciones de la tarjeta regresan `null` o `[]`;
    - `saveLoyaltySettings` solo manda `goal` y `reward`;
    - `cleanupOldBookings` no borra nada (R5.7).
  - Código: funciones en `dataService.ts` y el comentario de `cleanupOldBookings`.
  - _Requisitos: R1.1, R1.2, R5.7_

- [ ] 4. Pantallas
  - Pruebas en `tests/lealtad-pantallas.test.ts` (leen los `.tsx`):
    - Home (solo con agenda), "Mis reservas", Clientes y Configuración solo pintan la tarjeta con programa activo;
    - en "Mis reservas", un error de `getMyLoyalty` no esconde las citas, y la tarjeta sale también sin citas próximas;
    - en el panel, la tarjeta se carga en un efecto aparte, fuera del `try` de `loadData`, con `.catch` y sin el Maestro (R3.9);
    - `R3.7 — …`: `loadData`, `confirmDeleteBooking` y `onLoyaltyChanged` llaman a `reloadLoyalty`;
    - `R3.10 — …`: sin fechas no se confirma, y el botón se desactiva mientras guarda;
    - Configuración muestra la tarjeta solo con `hasAgenda`;
    - "Entregar premio" pide confirmación con `getLoyaltyDates` y la nota de R3.3;
    - "Deshacer" solo para Dueño y Gerencia;
    - el Excel lleva "Sellos" solo con tarjeta;
    - Configuración con meta y premio solo para Dueño y Gerencia.
  - Código: `Home.tsx`, `MyBookingsPage.tsx`, `AdminCustomers.tsx` y `AdminDashboard.tsx`.
  - _Requisitos: R1.1, R2.1, R2.4, R2.5, R3.1, R3.2, R3.3, R3.5, R3.6, R3.7, R3.9, R3.10, R4.1_

- [ ] 5. README
  - Sección nueva "Extras por negocio": qué es la tarjeta de lealtad, el SQL para activarla, desactivarla y volver a activarla (todos con `returning`), y la advertencia de que cuenta desde el día de activación.
  - _Requisitos: R1.3_

- [ ] 6. Cierre
  - `npm run checar` en verde (o CI, si en la sesión no se pueden instalar paquetes).
  - PR con la plantilla, el resultado del SQL y los asesores, y la revisión en frío.
  - En la vista previa, solo con negocios demo, con este SQL (siempre con `where` por `slug`). Las citas de prueba van directo con SQL porque `create_booking` no acepta fechas pasadas.
    ```sql
    -- 1. Activar en demo-pole (meta 3, cuenta desde hace 7 días) y en demo-pole-basica (para R1.1)
    insert into public.loyalty_programs (business_id, enabled, goal, reward, starts_at)
    select id, true, 3, '1 clase gratis', now() - interval '7 days'
    from public.businesses where slug in ('demo-pole', 'demo-pole-basica')
    returning business_id;
    -- 2. 3 citas pasadas de prueba en demo-pole, sin avisos de Telegram (como supabase/demo-mcp-citas.sql)
    begin;
    set local app.skip_notify = '1';
    insert into public.bookings (business_id, customer_name, customer_phone, booking_date, time_slot)
    select b.id, 'Prueba Lealtad', '5500002424', (now() at time zone 'America/Mexico_City')::date - d, '10:00'
    from public.businesses b, generate_series(1, 3) d where b.slug = 'demo-pole'
    returning id;
    commit;
    ```
    - Qué se revisa:
      - en `demo-pole`: la portada, "Mis reservas" con `5500002424` (3 de 3), Clientes ("Premio listo"), entregar y deshacer el premio, y Configuración;
      - en `demo-pole-basica` y en `demo-barberia`: nada de la tarjeta.
    - Limpieza al terminar:
    ```sql
    delete from public.loyalty_redemptions where phone_key = '5500002424'
      and business_id = (select id from public.businesses where slug = 'demo-pole');
    delete from public.bookings where customer_phone = '5500002424' and customer_name = 'Prueba Lealtad'
      and business_id = (select id from public.businesses where slug = 'demo-pole');
    delete from public.loyalty_programs
      where business_id in (select id from public.businesses where slug in ('demo-pole', 'demo-pole-basica'));
    ```
    El `delete` de canjes lo corre Balam Logic con el conector, que no pasa por la política del día.
  - En `cami-interlomas` no se cambia nada antes del merge.
  - Después de que el usuario una el PR: activar `cami-interlomas` con el paso del README y anotar en el PR la fila que regresa (R1.3).
