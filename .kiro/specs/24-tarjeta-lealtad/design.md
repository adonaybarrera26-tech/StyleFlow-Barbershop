# Diseño: tarjeta de lealtad (sellos)

Spec: `requirements.md` de esta carpeta.

## Resumen

La tarjeta no guarda sellos: los **cuenta** con las citas que ya existen. Así no hay nada que marcar ni que se desfase. Solo se guardan dos cosas:

- la tarjeta del negocio: si está activa, la meta, el premio y desde qué día cuenta;
- los canjes: el celular, los sellos gastados, quién y cuándo.

Sellos de la tarjeta = citas que ya pasaron con ese celular desde el día de activación − suma de sellos gastados, con un mínimo de 0.

La cuenta vive **solo en la base**, en una función interna. La usan:
- el panel, para mostrar los sellos;
- el canje, para comprobarlos;
- "Mis reservas", para la alumna.

Así los tres dan el mismo número (R3.7). El panel no cuenta con las citas que carga, porque esas usan la hora del navegador y pueden venir incompletas.

## Base de datos

Bloque `-- 24-tarjeta-lealtad: inicio` / `fin` al final de `supabase/schema.sql`, aplicado como migración `tarjeta_lealtad_24`. Se puede correr varias veces, como el resto de `schema.sql`: `create table if not exists`, `drop policy if exists`, `drop trigger if exists` y `create or replace function`. Se aplica durante la construcción. Como ningún negocio queda activado, no cambia nada para nadie (R1.1). La activación de Cami va aparte, después del merge (abajo).

### Tablas

- **`loyalty_programs`**: una por negocio.
  - `business_id` (llave, `on delete cascade`).
  - `enabled boolean not null default false`.
  - `goal smallint not null default 10 check (goal between 3 and 50)`.
  - `reward text not null default '1 clase gratis' check (char_length(reward) between 3 and 80 and reward = btrim(reward))`. El panel recorta los espacios antes de guardar.
  - `starts_at timestamptz not null default now()`: cuándo se activó (R1.4). Para las citas se usa su día en Ciudad de México; para los canjes, la hora exacta.
  - `updated_at timestamptz not null default now()`. La pone el disparador `loyalty_programs_touch` (`before update`, `updated_at = now()`), no el panel.
- **`loyalty_redemptions`**: un canje.
  - `id`, `business_id` (`on delete cascade`).
  - `phone_key text not null check (phone_key ~ '^[0-9]{10}$')`.
  - `stamps_used smallint not null check (stamps_used between 3 and 50)`.
  - `created_at timestamptz not null default now()`, `created_by uuid default auth.uid()`.
  - Índice en `(business_id, phone_key)`.

### Permisos

Primero `revoke all … from public, anon, authenticated` en las dos tablas y en todas las funciones nuevas, como en `schema.sql` (secciones de `get_my_tickets`). Luego solo lo que sigue.

- **`loyalty_programs`**
  - RLS:
    - `select` para `is_business_admin(business_id)`;
    - `update` (con `using` y `with check`) para `my_admin_role(business_id) in ('owner','manager')`;
    - sin `insert` ni `delete` para nadie del panel (R1.2).
  - Permisos: `grant select` y `grant update (goal, reward)` a `authenticated`. Como `enabled` y `starts_at` no están en el `grant`, nadie del panel los cambia (R1.2).
- **`loyalty_redemptions`**
  - RLS:
    - `select` para `my_admin_role(business_id) in ('owner','manager','reception')`;
    - `delete` para `owner` y `manager`, y solo `using (… and (created_at at time zone 'America/Mexico_City')::date = (now() at time zone 'America/Mexico_City')::date)` (R3.5, R5.6);
    - sin `insert` directo: se canjea con `redeem_loyalty`.
  - Permisos: `grant select, delete` a `authenticated`.
  - La regla del día va en la política y no en un disparador. Así, borrar un negocio completo (lo hace Balam Logic, en cascada) no choca con ella (R5.6).

### Funciones (`security definer`, `set search_path = public`)

**Internas** (sin `grant` a nadie):

- `loyalty_phone_key(p_phone text)` → `text`: los últimos 10 dígitos, con la misma limpieza que `get_my_tickets`. Regresa `null` si hay menos de 10.
- `loyalty_counts(p_business uuid)` → tabla `(phone_key, earned, used, stamps)`. Es **la única cuenta**:
  - `earned` cuenta las `bookings` del negocio con `booking_date >= (starts_at at time zone 'America/Mexico_City')::date` y `booking_date < hoy` en Ciudad de México, agrupadas por `loyalty_phone_key(customer_phone)`. Una fila de `bookings` es 1 sello, aunque tenga varios servicios, y entran todas las sucursales.
  - `used` es la suma de `stamps_used` de los canjes con `created_at >= starts_at`. Así, al volver a activar, aunque sea el mismo día de un canje, la tarjeta empieza de cero (R1.5).
  - `stamps` es la columna `greatest(0, earned − used)`. Ninguna otra función vuelve a escribir esa cuenta: todas leen `stamps` de aquí (R3.7, R3.8).
- `loyalty_stamps(p_business, p_phone_key)` → `int`: el `stamps` de ese celular, leído de `loyalty_counts`.

**Para el panel** (`grant execute` a `authenticated`). Las tres exigen `my_admin_role in ('owner','manager','reception')` (si no: `not_allowed`) y el programa activo:

- `get_loyalty_balances(p_business)` → `jsonb`, con la lista `[{phoneKey, stamps}]`, donde `stamps` es el mismo `greatest(0, earned − used)` de `loyalty_counts`. Si el programa no está activo regresa `[]` (R3.1, R3.7, R3.8).
- `get_loyalty_dates(p_business, p_phone)` → `jsonb`, con `[{date, time}]` de las citas más recientes que cuentan para ese celular, tantas como la meta (R3.3). Solo fechas y horas: sin nombres ni servicios.
- `redeem_loyalty(p_business, p_phone)` → `uuid`.
  1. Si el programa no está activo: `loyalty_off`.
  2. Limpia el celular (si no son 10 dígitos: `invalid_phone`).
  3. Toma `pg_advisory_xact_lock(hashtext('loyalty:' || p_business || ':' || key))`.
  4. Si `loyalty_stamps < goal`: `not_enough_stamps`.
  5. Inserta el canje con `stamps_used = goal` (R3.3, R3.4, R4.2, R5.5).

**Públicas** (`grant execute` a `anon` y `authenticated`):

- `get_loyalty_program(p_business)` → `jsonb` `{goal, reward}`. Regresa `null` si la tarjeta no está activa o el plan es Básica (R1.1, R2.3, R2.4, R5.3).
- `get_my_loyalty(p_business, p_phone)` → `jsonb` `{goal, reward, stamps}`, con `stamps = least(loyalty_stamps, goal)`. Regresa `null` en los mismos casos (R2.1, R2.2, R5.3). Con un celular inválido: `invalid_phone`, igual que `get_my_tickets`.

### Activación (R1.3), fuera de `schema.sql`

`schema.sql` no guarda datos de clientes. La activación es un paso del README, en una sección nueva "Extras por negocio", que se corre con el conector de Supabase:

```sql
insert into public.loyalty_programs (business_id, enabled, goal, reward, starts_at)
select id, true, 10, '1 clase gratis', now()
from public.businesses
where slug = '<slug>'
returning business_id;
```

`returning` sirve para comprobarla: si no regresa una fila, el slug estaba mal.

Para desactivarla:

```sql
update public.loyalty_programs set enabled = false
where business_id = (select id from public.businesses where slug = '<slug>')
returning business_id;
```

Para volver a activarla, la tarjeta empieza de cero ese día:

```sql
update public.loyalty_programs
set enabled = true, starts_at = now()
where business_id = (select id from public.businesses where slug = '<slug>')
returning business_id, starts_at;
```

Para Cami se corre **después de que el usuario una el PR**, con `slug = 'cami-interlomas'` (ya comprobado en la base). La fila que regresa se anota en el PR.

## Navegador

### Lógica pura (`services/loyalty.ts`)

- `loyaltyProgress(stamps, goal)` → `{ marked, left, ready, rows }`:
  - `marked` va de 0 a la meta;
  - `ready` cuando los sellos llegan a la meta;
  - `rows` agrupa los círculos en renglones de 10, así una meta de 50 son 5 renglones.
- `loyaltyLine(progress, goal, reward, noun)` → los textos exactos de R2.1, R2.2 y R2.3, solo en español: "Te faltan" o "Te falta", y el sustantivo con `w()`.
- `buildLoyaltyWhatsApp(name, businessName, reward)` → el mensaje de R3.2, con el primer nombre como en `services/customers.ts`.
- `isRedemptionUndoable(createdAt, now)` → si el canje es de hoy en Ciudad de México (R3.5).
- `loyaltyErrorMessage(code)` → mensajes en español:
  - `not_enough_stamps`: "Todavía no completa su tarjeta.";
  - `loyalty_off`, `invalid_phone` y `not_allowed`;
  - si "Deshacer" no borra ninguna fila: "Solo se puede deshacer un premio entregado hoy.".
- `customersWithStamps(customers, balances)` → cada cliente con sus sellos, buscados por los 10 dígitos del celular. Lo usan la lista, el filtro "Con premio listo" y el Excel. Con `balances = null` (no se pudieron leer) regresa los clientes sin sellos, y la pantalla no pinta nada de la tarjeta (R3.9).

### Datos (`types.ts`, `services/dataService.ts`)

- Tipos `LoyaltyProgram`, `LoyaltyBalance` y `LoyaltyRedemption`.
- Funciones:
  - `getLoyaltyProgram(businessId)` y `getMyLoyalty(businessId, phone)`;
  - `getLoyaltySettings(businessId)` y `saveLoyaltySettings(businessId, { goal, reward })`;
  - `getLoyaltyBalances(businessId)` y `getLoyaltyDates(businessId, phone)`;
  - `getTodayRedemptions(businessId)`, `redeemLoyalty(businessId, phone)` y `undoRedemption(businessId, id)`.
- Sin Supabase (modo demo con localStorage), todas regresan "sin tarjeta": `null` o `[]` (R1.1).
- `cleanupOldBookings` se queda sin borrar nada. Su comentario cambia a: "No borrar citas pasadas: son los sellos de la tarjeta de lealtad (R5.7)."

### Pantallas

- **`pages/Home.tsx`:** la tarjeta corta de R2.4, solo si `hasAgenda` y `getLoyaltyProgram` regresa algo.
- **`pages/user/MyBookingsPage.tsx`:** después de buscar, llama a `getMyLoyalty` y pinta los círculos y el texto (R2.1 a R2.3). La tarjeta va **fuera** del bloque `bookings.length > 0`, así sale también con "No encontramos clases próximas". Si esa llamada falla, se ignora y las citas se muestran igual (R2.5).
- **`pages/admin/AdminCustomers.tsx`:**
  - recibe el programa, los saldos y los canjes de hoy;
  - muestra "7 de 10" con `customersWithStamps`;
  - agrega el filtro "Con premio listo" y la columna "Sellos" del Excel;
  - "Premio listo", con WhatsApp y "Entregar premio";
  - "Entregar premio" abre la confirmación con las fechas de `getLoyaltyDates` y la nota de R3.3. Si las fechas no se pueden leer, muestra "No pudimos leer sus clases. Intenta de nuevo." y no deja confirmar. Mientras guarda, el botón queda desactivado;
  - "Deshacer" el canje de hoy, solo para Dueño y Gerencia (R3.1 a R3.5);
  - recibe `onLoyaltyChanged` y lo llama después de entregar y de deshacer.
- **`pages/admin/AdminDashboard.tsx`:**
  - la tarjeta se carga en **su propio efecto**, fuera del `try` de `loadData`, que depende de `role` y `hasAgenda`. Solo corre para `owner`, `manager` y `reception`, con plan Completa. `loadData` no sirve para esto: se llama dentro de `checkAccess` con el `role` del primer render, que en Supabase es `null`;
  - el efecto carga el programa, los saldos y los canjes de hoy, con `.catch` que deja todo en "sin tarjeta" (`null`). Si falla, Citas y Clientes se ven como hoy (R3.9);
  - **una sola `reloadLoyalty()`**, fuera del `try` de `loadData` y con su `.catch`. La llaman:
    - el efecto;
    - el final de `loadData`, también en modo silencioso, así que entra con "Actualizar", con la actualización de cada 5 minutos y con el cambio de día;
    - `confirmDeleteBooking`, para que al borrar la cita a la que no llegó desaparezca "Premio listo";
    - `AdminCustomers`, por `onLoyaltyChanged`, al entregar y al deshacer (R3.7).
  - en Configuración, la sección "Tarjeta de lealtad" con meta y premio, solo si `hasAgenda`, `enabled` y para Dueño y Gerencia (R1.1, R4.1);
  - el Maestro no ve Clientes, como hoy (R3.6).

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1 | Pantallas solo con programa activo; las públicas regresan `null` sin programa o en plan Básica | `tests/lealtad-pantallas.test.ts` (lee los `.tsx`); SQL (Básica → `null`); vista previa con `demo-barberia` |
| R1.2 | `grant update (goal, reward)` sin `enabled` ni `starts_at`; sin `insert` ni `delete` | `tests/lealtad-base.test.ts`; SQL (Dueño intenta cambiar `enabled` y `starts_at`: rechazado) |
| R1.3 | Paso del README, con `returning` | Después del merge, la fila anotada en el PR |
| R1.4 | El día de `starts_at` en `loyalty_counts` | SQL (una cita de antes de la activación no cuenta) |
| R1.5 | `used` desde `starts_at` | SQL: canje de hoy, se desactiva y se vuelve a activar el mismo día → 0 sellos y las clases nuevas cuentan desde 0, sin hueco |
| R2.1, R2.2, R2.3 | `loyaltyProgress` y `loyaltyLine` | `tests/lealtad.test.ts`: textos exactos con 0, 1, 7, 9, 10 y 13 de 10; "citas" y "clases"; meta 50 en 5 renglones. `tests/lealtad-pantallas.test.ts`: la tarjeta está fuera del bloque `bookings.length > 0` |
| R2.4 | Tarjeta en `Home.tsx` | `tests/lealtad-pantallas.test.ts` |
| R2.5 | El error de `getMyLoyalty` no toca las citas | `tests/lealtad-pantallas.test.ts` |
| R3.1, R3.2 | `customersWithStamps`, filtro, Excel y `buildLoyaltyWhatsApp` | `tests/lealtad.test.ts` y `tests/lealtad-pantallas.test.ts` |
| R3.3 | `get_loyalty_dates` y la confirmación | SQL (fechas de las últimas citas que cuentan, sin nombres) y `tests/lealtad-pantallas.test.ts` |
| R3.3, R3.4, R4.2, R5.5 | `redeem_loyalty` | SQL: con 9 de 10 se rechaza; con 10, gasta 10; con la meta cambiada a 8, el canje viejo sigue en 10; dos canjes seguidos con 10 sellos, el segundo se rechaza |
| R3.5, R5.6 | Política `delete` con la regla del día; `isRedemptionUndoable` | SQL (hoy sí, ayer no; borrar un negocio `demo-*` de prueba con canjes viejos funciona) y `tests/lealtad.test.ts` |
| R3.6 | Clientes sigue escondida para el Maestro; sin permisos en canjes y saldos | `tests/lealtad-pantallas.test.ts` y SQL con sesión de Maestro |
| R3.7 | `get_loyalty_balances` y `redeem_loyalty` leen `stamps` de `loyalty_counts`; `reloadLoyalty` después de cada cambio | `tests/lealtad-base.test.ts` (solo `loyalty_counts` escribe `greatest(0`); SQL (saldo y canje coinciden); `tests/lealtad-pantallas.test.ts` (`R3.7 — …`: `loadData`, `confirmDeleteBooking` y `onLoyaltyChanged` llaman a `reloadLoyalty`, que está fuera del `try` y tiene `.catch`) |
| R3.8 | `greatest(0, …)` en `loyalty_counts` | SQL, revisando `get_loyalty_balances` y `get_my_loyalty`: canje de 10, se borran 2 citas → 0 en las dos; 2 citas nuevas → 0; 1 más → 1 |
| R3.9 | Efecto aparte con `.catch`, sin el Maestro; `customersWithStamps(…, null)` | `tests/lealtad-pantallas.test.ts`: la carga de la tarjeta está fuera del `try` de `loadData`, tiene `.catch` y no corre para `teacher`; `tests/lealtad.test.ts`: con `null` no hay sellos |
| R3.10 | Borrar la cita a la que no llegó; fechas obligatorias para confirmar | SQL: con 10 de 10, se borra 1 cita y el canje da `not_enough_stamps`; `tests/lealtad-pantallas.test.ts`: sin fechas no se confirma |
| R4.1 | Configuración y `check` | `tests/lealtad-pantallas.test.ts` y SQL (meta 2, meta 51 y premio de 2 caracteres: rechazados) |
| R5.1 | Políticas y permisos | SQL con sesiones simuladas (Dueño, Gerencia, Recepción, Maestro, admin de otro negocio y `anon`), con casos positivos y negativos; `tests/lealtad-base.test.ts` |
| R5.2 | Columnas de `loyalty_redemptions` | `tests/lealtad-base.test.ts` |
| R5.3 | Lo que regresan las funciones públicas | SQL: las llaves exactas del `jsonb`; con 13 sellos, `get_my_loyalty` da 10 |
| R5.4 | `check` | SQL |
| R5.7 | `cleanupOldBookings` no borra | `tests/lealtad.test.ts` (su cuerpo no llama a `mutate` ni a `DELETE`) |

El SQL de prueba va en `supabase/pruebas/24-tarjeta-lealtad.sql`, con el mismo formato que el de #21:
- un caso por elemento, con el requisito en el nombre;
- cada caso atrapa solo el error esperado;
- al final dice "RESULTADO: N casos bien de N", y todo se revierte.

Las sesiones se simulan con `request.jwt.claims` y `set local role authenticated`, con accesos de prueba creados dentro del bloque. Las citas de prueba se crean dentro del bloque en un negocio de prueba `demo-*` nuevo, que también se crea y se borra dentro del bloque. Ningún negocio real se toca.

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Regalarse premios sin sellos | Alguien del panel, con una llamada directa | `redeem_loyalty` cuenta en el servidor; no hay `insert` directo | R3.4, R5.5 |
| Dos canjes a la vez | Dos personas en recepción | Candado por negocio y celular | R5.5 |
| Juntar sellos apartando clases sin ir | Una alumna o alguien sin cuenta | **Riesgo aceptado.** El premio se entrega en persona; la confirmación enseña las fechas que cuentan; Recepción borra las citas a las que no llegaron. El límite de citas por celular sigue igual | R3.3 |
| Premios de golpe por citas viejas | Activar en un negocio con historia | Solo cuenta desde `starts_at` | R1.4 |
| El panel dice "Premio listo" y el servidor no | Diferencia de hora o citas incompletas | Una sola cuenta en la base | R3.7 |
| Activar la tarjeta o mover su inicio sin contratarla | Dueño, con una llamada directa | `enabled` y `starts_at` sin permiso de cambio | R1.2 |
| Saber si un celular ajeno va al negocio, cuántas clases lleva y, consultando cada día, qué días fue y cuándo recibió su premio | Cualquiera que conozca ese celular | **Riesgo aceptado.** Solo da un número de 0 a la meta, sin fechas, nombres ni citas. Hoy "Mis reservas" solo revela las citas próximas, así que esto es más. Como `get_my_tickets`, no tiene límite de consultas | R5.3 |
| El panel se queda sin agenda si falla la tarjeta | Una falla de red o del servidor | Carga aparte con `.catch`; el Maestro no la pide | R3.9 |
| Borrar canjes viejos para regalar premios | Dueño o Gerencia | Solo se deshace el canje de hoy, por política | R5.6 |
| Perder los sellos por un borrado automático | Un cambio futuro en `cleanupOldBookings` | Requisito y prueba de que no borra | R5.7 |
| Datos personales de más | Error de diseño | El canje guarda solo los 10 dígitos; las fechas solo las ve el equipo | R5.2, R5.3 |

## Fuera de alcance

- **Marcar asistencia:** no hay botón de "llegó". Cuenta toda cita que ya pasó (riesgo aceptado arriba).
- **Qué cuenta:** cuentan todas las citas, no solo algunas clases o servicios.
- **Vencimiento:** los sellos no vencen.
- **Avisos automáticos:** no se le avisa sola a la alumna cuando completa su tarjeta. El equipo usa el botón de WhatsApp.
- **Puntos o dinero:** no hay puntos por peso gastado.
- **Panel para Balam Logic:** no hay pantalla para activar la tarjeta; se activa con el paso del README.
- **Inglés:** la tarjeta solo está en español.
- **Límite de consultas** para las funciones públicas: hoy tampoco lo tiene `get_my_tickets`. Si hace falta, irá en otro issue para las dos.
