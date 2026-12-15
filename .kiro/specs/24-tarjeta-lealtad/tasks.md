# Tareas: tarjeta de lealtad (sellos)

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

**Orden de construcción: #23, luego #22 (clases fijas), luego #24.** #24 usa las tablas `class_times` y `class_cancellations` de #22 (R1.7), así que se empieza cuando #22 ya esté unida y aplicada en la base, en una rama nueva desde main. #22 y #24 tocan los mismos archivos: las dos agregan su bloque al final de `supabase/schema.sql` (el de #24 va **después** del de #22) y las dos cambian `pages/admin/AdminDashboard.tsx` y `services/dataService.ts`. Por eso #24 no se construye en paralelo con #22: si la rama ya existía, se rehace desde main con #22 unida antes de seguir.

- [ ] 1. Tablas, permisos y funciones en la base
  - Pruebas:
    - `tests/lealtad-base.test.ts` (lee `schema.sql`):
      - tablas, `check`, RLS y políticas, con la regla del día en la política `delete`;
      - `revoke all` antes de cada `grant`, y los `grant` exactos (sin `enabled` ni `starts_at` en el `update`);
      - solo `loyalty_counts` escribe `greatest(0`;
      - el bloque se puede correr varias veces (`if not exists`, `drop … if exists`, `create or replace`);
      - `search_path` fijo en cada función; candado en `redeem_loyalty`;
      - `get_loyalty_balances` y `redeem_loyalty` usan la misma cuenta (`loyalty_counts`), y `loyalty_counts` y `get_loyalty_dates` leen la misma lista (`loyalty_visits`);
      - `loyalty_visits` tiene `distinct` (R1.8) y el `not exists` con `class_times` y `class_cancellations` (R1.7);
      - la política `update` de `loyalty_programs` y las tres funciones del panel revisan `enabled` y `plan = 'completa'` (R1.6);
      - `loyalty_phone_key` usa la regla de 10 a 15 dígitos de `get_my_tickets`;
      - el bloque `24-tarjeta-lealtad` está después del bloque de #22 en `schema.sql`;
      - el canje sin nombres;
      - funciones internas sin permiso para nadie;
      - el bloque no trae ningún `slug` de cliente.
    - `supabase/pruebas/24-tarjeta-lealtad.sql`: R1.1 (Básica), R1.2, R1.4 a R1.8, R3.3 a R3.8, R3.10, R3.11, R4.2 y R5.1 a R5.6, con sesiones simuladas, casos positivos y negativos, y un negocio `demo-*` creado y borrado dentro del bloque. Casos nuevos:
      - R1.6: con `demo-pole-basica` (plan Básica) y la tarjeta activada dentro del bloque, y una sesión de Dueño de prueba: `redeem_loyalty` y `get_loyalty_dates` dan `loyalty_off`, `get_loyalty_balances` da `[]` sin error, y el `update` de meta y premio cambia 0 filas; lo mismo con la tarjeta apagada en el negocio de prueba;
      - R1.7: una cita en una fecha cancelada (ya pasada, insertada como dice `design.md`) de una clase fija no da sello ni sale en las fechas; en otra fecha u otra hora sí; sigue sin contar después de cambiar el día de la clase fija;
      - R1.8: tres citas del mismo celular a la misma fecha y hora (mismo servicio, otro servicio y otra sucursal) dan 1 sello y una sola fecha;
      - R3.11: con 13 sellos, `get_loyalty_balances` da 13; después del canje, 3;
      - R5.6: deshacer un canje de ayer borra 0 filas y el canje sigue.
    - **R5.5 se prueba en secuencia, no al mismo tiempo:** el SQL corre en una sola conexión, así que los dos canjes van uno tras otro y solo prueban que el servidor cuenta él mismo. El candado se comprueba leyendo el código (`pg_advisory_xact_lock` antes de contar). El PR lo debe decir así.
  - Código: bloque `24-tarjeta-lealtad` y migración en Supabase.
    - Conteo y huella de `bookings` antes y después: iguales.
    - `select` de `loyalty_programs` después: vacía (nadie activado).
  - Asesores de seguridad sin alertas nuevas.
  - _Requisitos: R1.1, R1.2, R1.4, R1.5, R1.6, R1.7, R1.8, R3.3, R3.4, R3.5, R3.6, R3.7, R3.8, R3.10, R3.11, R4.2, R5.1, R5.2, R5.3, R5.4, R5.5, R5.6_

- [ ] 2. Lógica de la tarjeta
  - Pruebas en `tests/lealtad.test.ts`:
    - `loyaltyProgress`: 0, 1, 7, 9, 10 y 13 de 10; meta 50 en 5 renglones;
    - `loyaltyLine`: los textos exactos de R2.1 a R2.3, "Te faltan" y "Te falta", "clases" y "citas"; un premio "1 cita gratis" no cambia en un estudio;
    - `loyaltyHomeLine`: el texto exacto de R2.4, en un estudio y en un negocio de citas;
    - `loyaltyPanelLabel`: 7 → "7 de 10"; 10 y 13 → "10 de 10" con `ready` (R3.11);
    - `buildLoyaltyWhatsApp` con el primer nombre;
    - `isRedemptionUndoable`: hoy sí, ayer no, y de noche en Ciudad de México;
    - `loyaltyErrorMessage`, con los textos exactos de `undo_not_today` (R5.6) y del guardado de Configuración (R4.3);
    - `customersWithStamps`: por los 10 dígitos; 0 si el celular no viene en los saldos; sin sellos si los saldos son `null` (R3.9).
  - Código: `services/loyalty.ts` y tipos.
  - _Requisitos: R2.1, R2.2, R2.3, R2.4, R3.1, R3.2, R3.5, R3.9, R3.11, R4.3, R5.6_

- [ ] 3. Datos
  - Pruebas en `tests/lealtad.test.ts`:
    - sin Supabase, todas las funciones de la tarjeta regresan `null` o `[]`;
    - `saveLoyaltySettings` solo manda `goal` y `reward`, pide `.select(` y lanza un error si regresa 0 filas (R4.3);
    - `undoRedemption` pide `.select(` en el `delete` y lanza `undo_not_today` si regresa 0 filas (R5.6);
    - `cleanupOldBookings` no borra nada (R5.7).
  - Código: funciones en `dataService.ts` y el comentario de `cleanupOldBookings`.
  - _Requisitos: R1.1, R1.2, R4.3, R5.6, R5.7_

- [ ] 4. Pantallas
  - Pruebas en `tests/lealtad-pantallas.test.ts` (leen los `.tsx`):
    - Home (solo con agenda), "Mis reservas", Clientes y Configuración solo pintan la tarjeta con programa activo;
    - en "Mis reservas", un error de `getMyLoyalty` no esconde las citas, y la tarjeta sale también sin citas próximas;
    - en el panel, la tarjeta se carga en un efecto aparte, fuera del `try` de `loadData`, con `.catch`, y no pide datos para el Maestro ni con `role` en `null` (R3.9);
    - `R3.7 — …`: hay un `useEffect` que llama a `reloadLoyalty` y cuya lista de dependencias tiene `bookings` y `role` (no basta con encontrar el texto `reloadLoyalty`); el cuerpo de `loadData` no llama a `reloadLoyalty` (porque el intervalo y `checkAccess` usan la `loadData` del primer render, con `role` en `null`); `confirmDeleteBooking` llama a `loadData`; `onLoyaltyChanged` llega a `reloadLoyalty`;
    - `R3.10 — …`: sin fechas no se confirma, y el botón se desactiva mientras guarda;
    - Configuración muestra la tarjeta solo con `hasAgenda`;
    - "Entregar premio" pide confirmación con `getLoyaltyDates` y la nota de R3.3;
    - "Deshacer" solo para Dueño y Gerencia;
    - el Excel lleva "Sellos" solo con tarjeta, y la lista y el Excel usan `loyaltyPanelLabel` (R3.11);
    - `R3.12 — …`: `AdminCustomers.tsx` tiene "Nadie tiene su premio listo todavía.";
    - `R4.3 — …`: el `catch` del guardado de la tarjeta usa el texto de R4.3 y no limpia los campos;
    - `Home.tsx` usa `loyaltyHomeLine` (R2.4);
    - Configuración con meta y premio solo para Dueño y Gerencia.
  - Código: `Home.tsx`, `MyBookingsPage.tsx`, `AdminCustomers.tsx` y `AdminDashboard.tsx`.
  - _Requisitos: R1.1, R2.1, R2.4, R2.5, R3.1, R3.2, R3.3, R3.5, R3.6, R3.7, R3.9, R3.10, R3.11, R3.12, R4.1, R4.3_

- [ ] 5. README
  - Sección nueva "Extras por negocio": qué es la tarjeta de lealtad, el SQL para activarla, desactivarla y volver a activarla (todos con `returning`), y la advertencia de que cuenta desde el día de activación.
  - _Requisitos: R1.3_

- [ ] 6. Cierre
  - `npm run checar` en verde (o CI, si en la sesión no se pueden instalar paquetes).
  - PR con la plantilla, el resultado del SQL y los asesores, y la revisión en frío. El PR dice que la prueba de R5.5 es en secuencia y que el candado se revisó leyendo el código, y que la regla de R1.8 (un sello por fecha y hora) es una decisión por defecto que el usuario tiene que confirmar.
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
      - en `demo-pole-basica` y en `demo-barberia`: nada de la tarjeta (R1.1). Lo que `demo-pole-basica` hace en el servidor con la tarjeta activada (R1.6) ya lo prueba el SQL de la tarea 1, con una sesión de Dueño simulada;
      - en `demo-pole`, la actualización automática con el rol actual (R3.7) y los sellos de más (R3.11): con el panel abierto como Recepción, se entrega el premio (queda "0 de 3"); se agrega con SQL una cita pasada más, del mismo celular y nombre, hace 4 días (el mismo `insert` del paso 2 con `generate_series(4, 4)`); sin tocar "Actualizar", en menos de 5 minutos Clientes dice "1 de 3". Con Dueño, al deshacer el premio dice "3 de 3" con "Premio listo" (son 4 sellos). La limpieza de abajo también borra esa cita.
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
