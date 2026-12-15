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
      - `loyalty_visits` agrupa con `group by phone_key, booking_date, time_slot` (R1.8), junta `titles` con `left join lateral` (R3.3) y tiene el `not exists` con `class_times` y `class_cancellations` (R1.7);
      - `loyalty_visits` toma "hoy" con `now() at time zone 'America/Mexico_City'`, y ninguna función del bloque usa `current_date` (R1.4);
      - `loyalty_visits` y `loyalty_counts` reciben `p_phone_key` y `p_all boolean` sin `default`, filtran con `(p_all or` antes de agrupar y no tienen `p_phone_key is null or`; solo `get_loyalty_balances` las llama con `true`; `get_my_loyalty`, `redeem_loyalty` y `get_loyalty_dates` las llaman con el celular y `false`; `loyalty_stamps` lanza `invalid_phone` si `p_phone_key is null` (R5.3, R5.9);
      - las tres funciones del panel empiezan con `v_role is null or v_role not in ('owner','manager','reception')` y ninguna tiene `if not (public.my_admin_role` ni `if not public.my_admin_role` (R5.8);
      - las tres funciones del panel y las dos públicas leen `enabled` con `coalesce(v_enabled, false)` (R1.6);
      - `loyalty_counts` junta visitas y canjes con `full join` y usa `coalesce(earned, 0)` y `coalesce(used, 0)`; `loyalty_stamps` y `get_my_loyalty` usan `coalesce(…, 0)`; `redeem_loyalty` compara con `coalesce(v_stamps, 0) < v_goal` (R1.9);
      - el `check` de `reward` tiene `[[:cntrl:]]`, `chr(8232)` y `chr(8233)` (R5.4);
      - la política `update` de `loyalty_programs` y las tres funciones del panel revisan `enabled` y `plan = 'completa'` (R1.6);
      - `loyalty_phone_key` usa la regla de 10 a 15 dígitos de `get_my_tickets`;
      - el bloque `24-tarjeta-lealtad` está después del bloque de #22 en `schema.sql`;
      - el canje sin nombres;
      - funciones internas sin permiso para nadie;
      - el bloque no trae ningún `slug` de cliente.
    - `supabase/pruebas/24-tarjeta-lealtad.sql`: R1.1 (Básica), R1.2, R1.4 a R1.9, R3.3 a R3.8, R3.10, R3.11, R3.13, R4.2, R5.1 a R5.6, R5.8 y R5.9, con sesiones simuladas, casos positivos y negativos, y dos negocios `demo-*` creados y borrados dentro del bloque (el de prueba, con tarjeta, y uno sin fila en `loyalty_programs`).
      - **Cómo corre:** la base de prueba es la de producción. Todo va como `postgres` dentro de un solo bloque `do` que al final lanza un error a propósito y deshace todo (como el de #21), y solo toca negocios `demo-*` (el de prueba y `demo-pole-basica`). Antes de insertar citas: `set local app.skip_notify = '1'`. Los pasos como `postgres` van con `reset role` y sin `request.jwt.claims`. La tarjeta del negocio de prueba se crea con `starts_at` hace 30 días (ver `design.md`, "Dónde y cómo corre").
    - Casos nuevos:
      - R1.6: con `demo-pole-basica` (plan Básica) y la tarjeta activada dentro del bloque, y una sesión de Dueño de prueba: `redeem_loyalty` y `get_loyalty_dates` dan `loyalty_off`, `get_loyalty_balances` da `[]` sin error, y el `update` de meta y premio cambia 0 filas; lo mismo con la tarjeta apagada en el negocio de prueba;
      - R1.6 sin fila: en el segundo negocio de prueba (plan Completa, sin fila en `loyalty_programs`) con su Dueño de prueba: `get_loyalty_program` y `get_my_loyalty` dan `null`, `get_loyalty_balances` da `[]`, y `get_loyalty_dates` y `redeem_loyalty` dan `loyalty_off` sin guardar nada;
      - R5.8: con una sesión de admin de otro negocio, con una de un usuario con sesión que no es admin (su `email` no está en `admins`) y con la de Maestro, `get_loyalty_balances`, `get_loyalty_dates` y `redeem_loyalty` dan `not_allowed`, no regresan celulares ni sellos, y el conteo de `loyalty_redemptions` no cambia;
      - R5.9: con la tarjeta activa y un celular con sellos, `get_my_loyalty`, `get_loyalty_dates` y `redeem_loyalty` con `'550000242'` (9 dígitos), `'5500002424123456'` (16 dígitos), `'hola'`, `''` y `null` dan `invalid_phone`, sin regresar nada y sin cambiar el conteo de `loyalty_redemptions`; como `postgres`, `loyalty_stamps(negocio, null)` da `invalid_phone` y `loyalty_counts(negocio, null, false)` no da filas;
      - R5.4, una sola regla del celular: con la meta en 3, 2 citas pasadas con `'+52 1 55 0000 2424'` y 1 con `'5500002424'` dan una sola fila en `get_loyalty_balances` con 3 sellos; `redeem_loyalty` con `'525500002424'` (12 dígitos) funciona y guarda `phone_key = '5500002424'`;
      - R1.4: una cita del día anterior a `starts_at` no cuenta; una del mismo día sí;
      - R1.5: con horas fijas en el pasado (`D` = hoy − 10 días en Ciudad de México): canje insertado como `postgres` a las 10:00 de `D`, reactivación con `starts_at` a las 11:00 de `D` → 0 sellos; una cita en `D` a las 09:00 (antes de la reactivación) → 1, como acepta R1.5; 2 citas en `D + 1` y `D + 2` → 3. No se usa `now()` para el canje ni para la reactivación, porque dentro del bloque los dos darían el mismo instante;
      - R1.7: la cancelación se inserta en la siguiente fecha futura de la clase fija (pasa por el disparador de #22) y luego, como `postgres`, se cambia su `class_date` a una fecha pasada del mismo día de la semana, sin `session_replication_role`. Una cita de ese servicio a esa hora esa fecha no da sello ni sale en las fechas; en otra fecha u otra hora sí; sigue sin contar después de cambiar el día de la clase fija;
      - R1.9: celular sin citas → `get_my_loyalty` da `stamps = 0` y el canje da `not_enough_stamps` sin guardar nada; celular con 4 citas y sin canjes → 4 en `get_loyalty_balances` y en `get_my_loyalty`; celular con un canje y todas sus citas borradas → 0 en los dos y el canje da `not_enough_stamps`;
      - R3.10: con 2 citas del mismo celular a la misma fecha y hora, borrar una deja el sello y borrar las dos lo quita;
      - R5.4: premio con salto de línea (`\n`, `\r`), tabulador, `chr(8232)` (U+2028) o `chr(8233)` (U+2029), rechazado por el `check`;
      - R3.3: `get_loyalty_dates` trae `services` con el nombre del servicio de cada fecha; 2 citas de servicios distintos a la misma fecha y hora salen en una sola fecha con los dos nombres separados por coma; una cita con `services` vacío cuenta y sale con `services` en `null`; ninguna fila trae nombres de clientes ni celulares;
      - R1.8: tres citas del mismo celular a la misma fecha y hora (mismo servicio, otro servicio y otra sucursal) dan 1 sello y una sola fecha;
      - R3.11: con 13 sellos, `get_loyalty_balances` da 13; después del canje, 3;
      - R3.1, lista vacía: con la tarjeta activa y sin ninguna visita, `get_loyalty_balances` da `[]` (no `null`), y `get_loyalty_dates` de un celular válido sin visitas da `[]`;
      - R5.6: deshacer un canje de ayer borra 0 filas y el canje sigue.
    - **R5.5 se prueba en secuencia, no al mismo tiempo:** el SQL corre en una sola conexión, así que los dos canjes van uno tras otro y solo prueban que el servidor cuenta él mismo. El candado se comprueba leyendo el código (`pg_advisory_xact_lock` antes de contar). El PR lo debe decir así.
  - Código: bloque `24-tarjeta-lealtad` y migración en Supabase.
    - Conteo y huella de `bookings` antes y después: iguales.
    - `select` de `loyalty_programs` después: vacía (nadie activado).
  - Asesores de seguridad sin alertas nuevas.
  - _Requisitos: R1.1, R1.2, R1.4, R1.5, R1.6, R1.7, R1.8, R1.9, R3.3, R3.4, R3.5, R3.6, R3.7, R3.8, R3.10, R3.11, R3.13, R4.2, R5.1, R5.2, R5.3, R5.4, R5.5, R5.6, R5.8, R5.9_

- [ ] 2. Lógica de la tarjeta
  - Pruebas en `tests/lealtad.test.ts`:
    - `loyaltyProgress`: 0, 1, 7, 9, 10 y 13 de 10; meta 50 en 5 renglones;
    - `loyaltyLine`: los textos exactos de R2.1 a R2.3, "Te faltan" y "Te falta", "clases" y "citas"; un premio "1 cita gratis" no cambia en un estudio;
    - `loyaltyHomeLine`: el texto exacto de R2.4, en un estudio y en un negocio de citas;
    - `loyaltyPanelLabel`: 7 → "7 de 10"; 10 y 13 → "10 de 10" con `ready` (R3.11);
    - `buildLoyaltyWhatsApp`: el texto exacto de R3.2 con el primer nombre;
    - `loyaltyPanelLabel(0, 10)` da "0 de 10" y `loyaltyLine` con 0 sellos da exactamente el texto de R2.3, sin número (R3.8);
    - `loyaltyDateLine`: con un servicio, con dos separados por coma y con `services` en `null` (R3.3);
    - `isRedemptionUndoable`: hoy sí, ayer no, y de noche en Ciudad de México (un canje de las 11:30 p.m., que en UTC ya es el día siguiente, es de hoy; uno de ayer a las 11:30 p.m., no);
    - `loyaltyErrorMessage`, con los textos exactos de `not_enough_stamps` ("Todavía no completa su tarjeta.", R3.4), `loyalty_off`, `invalid_phone` ("El celular de este cliente no es válido: debe tener de 10 a 15 dígitos."), `not_allowed`, un código desconocido, `undo_not_today` (R5.6) y el guardado de Configuración (R4.3);
    - `withNoun` en un estudio de "Las citas que cuentan para este premio:" y "No pudimos leer sus citas. Intenta de nuevo." da "Las clases que cuentan para este premio:" y "No pudimos leer sus clases. Intenta de nuevo." (R3.3);
    - `customersWithStamps`: por los últimos 10 dígitos del celular limpio (un cliente con "+52 1 55 0000 2424" encuentra el saldo de `5500002424`, R5.4); 0 si el celular no viene en los saldos; sin sellos si los saldos son `null` (R3.9).
  - Código: `services/loyalty.ts` y tipos.
  - _Requisitos: R1.6, R2.1, R2.2, R2.3, R2.4, R3.1, R3.2, R3.3, R3.4, R3.5, R3.8, R3.9, R3.11, R4.3, R5.4, R5.6, R5.9_

- [ ] 3. Datos
  - Pruebas en `tests/lealtad.test.ts`:
    - sin Supabase, todas las funciones de la tarjeta regresan `null` o `[]`;
    - `saveLoyaltySettings` solo manda `goal` y `reward`, usa `mutate(` con `'PATCH'` y lanza un error si no cambia ninguna fila (`not_saved`) (R4.3);
    - `undoRedemption` usa `mutate(` con `'DELETE'` y convierte `not_saved` en `undo_not_today` (R5.6);
    - `getLoyaltyBalances` trata un `null` del servidor como `[]` (R3.1);
    - `getTodayRedemptions` pide las últimas 48 horas y se queda con las que `isRedemptionUndoable` da como de hoy en Ciudad de México (R3.5);
    - `cleanupOldBookings` no borra nada (R5.7).
  - Código: funciones en `dataService.ts` y el comentario de `cleanupOldBookings`.
  - _Requisitos: R1.1, R1.2, R3.5, R4.3, R5.6, R5.7_

- [ ] 4. Pantallas
  - Pruebas en `tests/lealtad-pantallas.test.ts` (leen los `.tsx`):
    - Home (solo con agenda), "Mis reservas", Clientes y Configuración solo pintan la tarjeta con programa activo;
    - en "Mis reservas", un error de `getMyLoyalty` no esconde las citas, y la tarjeta sale también sin citas próximas;
    - `R2.6 — …` (junto con la de R2.5): en `MyBookingsPage.tsx`, el `onChange` del celular y el inicio de `handleSearch` llaman a `setLoyalty(null)`; un `useRef` contador sube en cada búsqueda y `setLoyalty` con la respuesta de `getMyLoyalty` solo corre si el número sigue siendo el último;
    - `Home.tsx`: la llamada a `getLoyaltyProgram` tiene `.catch` que deja la tarjeta en `null` y no pinta error (R1.1, R2.4);
    - en el panel, la tarjeta se carga en un efecto aparte, fuera del `try` de `loadData`, con `.catch`, y no pide datos para el Maestro ni con `role` en `null` (R3.9);
    - `R3.7 — …`: hay un `useEffect` que llama a `reloadLoyalty` y cuya lista de dependencias tiene `bookings` y `role` (no basta con encontrar el texto `reloadLoyalty`); el cuerpo de `loadData` no llama a `reloadLoyalty` (porque el intervalo y `checkAccess` usan la `loadData` del primer render, con `role` en `null`); `confirmDeleteBooking` llama a `loadData`; `onLoyaltyChanged` llega a `reloadLoyalty`;
    - `R3.10 — …`: sin fechas no se confirma, y el botón se desactiva mientras guarda;
    - `R3.14 — …`: en `AdminDashboard.tsx`, `reloadLoyalty` sube un `useRef` contador al empezar, y su `then` y su `.catch` solo guardan si su número sigue siendo el último;
    - Configuración muestra la tarjeta solo con `hasAgenda`;
    - `R3.1 — …`: `AdminCustomers.tsx` tiene el filtro "Con premio listo" y filtra con el `ready` de `loyaltyPanelLabel`;
    - `R3.2 — …`: la marca "Premio listo", el botón de WhatsApp con `buildLoyaltyWhatsApp` y el botón "Entregar premio" están dentro de la condición de `ready`, así que con menos de la meta no sale "Entregar premio";
    - "Entregar premio" pide confirmación con `getLoyaltyDates` (cada fecha con `loyaltyDateLine`, así que lleva el nombre de la clase o servicio), el título `w('Las citas que cuentan para este premio:')`, el error `w('No pudimos leer sus citas. Intenta de nuevo.')` y la nota exacta de R3.3 sin `w()` (con "Si a esa fecha y hora tiene varias citas, bórralas todas."); al confirmar llama a `redeemLoyalty` (R3.13) y, si falla, muestra `loyaltyErrorMessage`;
    - "Deshacer" solo para Dueño y Gerencia;
    - el Excel lleva "Sellos" solo con tarjeta, y la lista y el Excel usan `loyaltyPanelLabel` (R3.11);
    - `R3.12 — …`: `AdminCustomers.tsx` tiene "Nadie tiene su premio listo todavía.";
    - `R4.3 — …`: el `catch` del guardado de la tarjeta usa el texto de R4.3 y no limpia los campos;
    - `Home.tsx` usa `loyaltyHomeLine` (R2.4);
    - Configuración con meta y premio solo para Dueño y Gerencia.
  - Código: `Home.tsx`, `MyBookingsPage.tsx`, `AdminCustomers.tsx` y `AdminDashboard.tsx`.
  - _Requisitos: R1.1, R2.1, R2.4, R2.5, R2.6, R3.1, R3.2, R3.3, R3.5, R3.6, R3.7, R3.9, R3.10, R3.11, R3.12, R3.13, R3.14, R4.1, R4.3_

- [ ] 5. README
  - Sección nueva "Extras por negocio": qué es la tarjeta de lealtad, el SQL para activarla, desactivarla y volver a activarla (todos con `returning`), y la advertencia de que cuenta desde el día de activación.
  - Paso de operación (era R1.3, retirado de los requisitos).

- [ ] 6. Cierre
  - `npm run checar` en verde (o CI, si en la sesión no se pueden instalar paquetes).
  - PR con la plantilla, el resultado del SQL y los asesores, y la revisión en frío. El PR dice que la prueba de R5.5 es en secuencia y que el candado se revisó leyendo el código, y que la regla de R1.8 (un sello por fecha y hora) es una decisión por defecto que el usuario tiene que confirmar. También anota que la paginación de `getBookings` (tope de 1000 filas de PostgREST) queda para un issue aparte (`design.md`, Fuera de alcance).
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
  - **Paso de operación (era R1.3).** Después de que el usuario una el PR, Balam Logic activa `cami-interlomas` con el paso del README: meta de 10 sellos, premio "1 clase gratis" y cuenta desde ese día. Se anota en el PR la fila que regresa. Después, Violeta puede cambiar la meta y el premio en Configuración (R4.1).
