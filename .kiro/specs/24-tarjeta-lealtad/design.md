# Diseño: tarjeta de lealtad (sellos)

Spec: `requirements.md` de esta carpeta.

## Resumen

La tarjeta no guarda sellos: los **cuenta** con las citas que ya existen. Así no hay nada que marcar ni que se desfase. Solo se guardan dos cosas:

- la tarjeta del negocio: si está activa, la meta y el premio;
- los canjes: el celular, los sellos gastados, quién y cuándo.

Sellos de la tarjeta = citas que ya pasaron con ese celular − suma de sellos gastados en canjes.

En el panel, Clientes ya tiene las citas que ya pasaron de cada cliente (`summarizeCustomers().pastCount`, con todas las citas del negocio que el panel ya carga), así que solo resta los canjes. El servidor vuelve a contar al canjear.

## Base de datos

Bloque `-- 24-tarjeta-lealtad: inicio` / `fin` al final de `supabase/schema.sql`, aplicado como migración `tarjeta_lealtad_24`.

### Tablas

- **`loyalty_programs`**: una por negocio.
  - `business_id` (llave, `on delete cascade`).
  - `enabled boolean not null default false`.
  - `goal smallint not null default 10 check (goal between 3 and 50)`.
  - `reward text not null default '1 clase gratis' check (char_length(btrim(reward)) between 3 and 80)`.
  - `updated_at`.
- **`loyalty_redemptions`**: un canje.
  - `id`, `business_id` (`on delete cascade`).
  - `phone_key text not null check (phone_key ~ '^[0-9]{10}$')`.
  - `stamps_used smallint not null check (stamps_used between 3 and 50)`.
  - `created_at timestamptz default now()`, `created_by uuid default auth.uid()`.
  - Índice en `(business_id, phone_key)`.

### Permisos

- **`loyalty_programs`**
  - RLS: `select` para `is_business_admin(business_id)`; `update` para `my_admin_role(business_id) in ('owner','manager')`.
  - Sin `insert` ni `delete` para nadie del panel (R1.2).
  - Después de `revoke all … from anon, authenticated`: `grant select` y `grant update (goal, reward, updated_at)` a `authenticated`. Como `enabled` no está en el `grant`, nadie del panel la cambia (R1.2).
- **`loyalty_redemptions`**
  - RLS:
    - `select` para `my_admin_role in ('owner','manager','reception')`;
    - `delete` para `owner` y `manager`;
    - sin `insert` directo: se canjea con la función `redeem_loyalty`.
  - Permisos: `revoke all`, y luego `grant select, delete` a `authenticated`.
  - Disparador `loyalty_redemptions_before_delete`: rechaza (`not_today`) si `created_at` no es de hoy en hora de Ciudad de México (R3.5, R5.6).

### Funciones (`security definer`, `search_path = public`)

- `loyalty_stamps(p_business, p_phone_key)` → `int`. Cuenta `bookings` del negocio con `right(digits(customer_phone), 10) = p_phone_key` y `booking_date < hoy` en Ciudad de México, y le resta `sum(stamps_used)`. Mínimo 0. Interna: `revoke all … from public, anon, authenticated`.
- `redeem_loyalty(p_business, p_phone)` → `uuid`.
  1. Exige `my_admin_role in ('owner','manager','reception')` (si no: `not_allowed`) y el programa activo (si no: `loyalty_off`).
  2. Limpia el celular a 10 dígitos (si no: `invalid_phone`).
  3. Toma `pg_advisory_xact_lock(hashtext('loyalty:' || p_business || ':' || key))`.
  4. Si `loyalty_stamps < goal`: `not_enough_stamps`.
  5. Inserta el canje con `stamps_used = goal` (R3.3, R3.4, R4.2, R5.5).

  `grant execute` a `authenticated`.
- `get_loyalty_program(p_business)` → `jsonb` `{goal, reward}`, o `null` si no está activa (R2.3, R2.4, R5.3). `grant execute` a `anon` y `authenticated`.
- `get_my_loyalty(p_business, p_phone)` → `jsonb` `{goal, reward, stamps}`, o `null` si no está activa. Limpia el celular igual que `get_my_bookings` (R2.1, R2.2, R5.3). `grant execute` a `anon` y `authenticated`. Da la misma información que ya da `get_my_bookings` con ese celular, pero menos (solo un número).

### Activación para Cami (R1.3)

```sql
insert into public.loyalty_programs (business_id, enabled, goal, reward)
select id, true, 10, '1 clase gratis'
from public.businesses
where slug = 'cami-interlomas'
on conflict (business_id) do nothing;
```

Para activarla en otro negocio después, es la misma línea con su `slug`, y se anota en el README (sección de extras).

## Navegador

### Lógica pura (`services/loyalty.ts`)

- `loyaltyStamps(pastCount, redemptions)` → sellos (mínimo 0).
- `loyaltyProgress(stamps, goal)` → `{ marked, left, ready }`. `marked` va de 0 a la meta; `ready` cuando los sellos llegan a la meta.
- `loyaltyLine(progress, reward, noun)` → los textos de R2.1, R2.2 y R2.3, con singular/plural y `w()`.
- `buildLoyaltyWhatsApp(name, businessName, reward)` (R3.2).
- `isRedemptionUndoable(createdAt, now)` → si el canje es de hoy en Ciudad de México (R3.5).
- `loyaltyErrorMessage(code)` → mensajes en español para `not_enough_stamps` ("Todavía no completa su tarjeta."), `not_today`, `loyalty_off`, `invalid_phone` y `not_allowed`.

### Datos (`types.ts`, `services/dataService.ts`)

- Tipos `LoyaltyProgram` y `LoyaltyRedemption`.
- `getLoyaltyProgram(businessId)`, `getMyLoyalty(businessId, phone)`, `getLoyaltySettings(businessId)` (para el panel), `saveLoyaltySettings`, `getLoyaltyRedemptions(businessId)`, `redeemLoyalty(businessId, phone)` y `undoRedemption(id)`.
- Sin Supabase (modo demo con localStorage), todas regresan "sin tarjeta" (R1.1).

### Pantallas

- **`pages/Home.tsx`:** la tarjeta corta de R2.4, si `getLoyaltyProgram` regresa algo.
- **`pages/user/MyBookingsPage.tsx`:** después de buscar, llama a `getMyLoyalty` y pinta los círculos y el texto (R2.1 a R2.3).
- **`pages/admin/AdminCustomers.tsx`:**
  - recibe el programa y los canjes;
  - muestra "7 de 10" con `loyaltyStamps`;
  - agrega el filtro "Con premio listo";
  - muestra "Premio listo", con "Entregar premio" (con confirmación) y WhatsApp;
  - "Deshacer" el canje de hoy, solo para Dueño y Gerencia (R3.1 a R3.5).
- **`pages/admin/AdminDashboard.tsx`:**
  - carga el programa y los canjes si hay tarjeta;
  - en Configuración, la sección "Tarjeta de lealtad" con meta y premio, solo si `enabled` y para Dueño y Gerencia (R4.1);
  - el Maestro no ve Clientes, como hoy (R3.6).

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1 | Las pantallas solo pintan si hay programa activo | `tests/lealtad-pantallas.test.ts` (lee los `.tsx`) y vista previa con `demo-barberia` |
| R1.2 | `grant update (goal, reward, updated_at)`, sin `enabled`; sin `insert` ni `delete` | `tests/lealtad-base.test.ts` y SQL |
| R1.3 | `insert … on conflict do nothing` | SQL (cami queda activa con 10 y "1 clase gratis"; ninguna otra) |
| R2.1, R2.2, R2.3 | `loyaltyProgress` y `loyaltyLine` | `tests/lealtad.test.ts` |
| R2.4 | Tarjeta en `Home.tsx` | `tests/lealtad-pantallas.test.ts` |
| R3.1, R3.2 | `loyaltyStamps`, filtro y `buildLoyaltyWhatsApp` | `tests/lealtad.test.ts` y `tests/lealtad-pantallas.test.ts` |
| R3.3, R3.4, R4.2, R5.5 | `redeem_loyalty` | SQL: con 9 de 10 se rechaza; con 10, gasta 10; con la meta cambiada a 8, el canje viejo sigue en 10; dos canjes seguidos con 10 sellos, el segundo se rechaza |
| R3.5, R5.6 | `delete` con RLS y disparador `not_today`; `isRedemptionUndoable` | SQL y `tests/lealtad.test.ts` |
| R3.6 | Clientes sigue escondida para el Maestro; RLS de canjes sin el Maestro | `tests/lealtad-pantallas.test.ts` y SQL con sesión de Maestro |
| R4.1 | Configuración y `check` | `tests/lealtad-pantallas.test.ts` y SQL (meta 2, meta 51, premio de 2 caracteres: rechazados) |
| R5.1 | Políticas y permisos | SQL con sesiones simuladas (Dueño, Recepción, Maestro, admin de otro negocio y `anon`), con casos positivos y negativos; `tests/lealtad-base.test.ts` |
| R5.2 | Columnas de `loyalty_redemptions` | `tests/lealtad-base.test.ts` |
| R5.3 | Lo que regresan las 2 funciones públicas | SQL (las llaves exactas del `jsonb`) |
| R5.4 | `check` | SQL |

El SQL de prueba va en `supabase/pruebas/24-tarjeta-lealtad.sql`, con el mismo formato que el de #21:
- un caso por elemento, con el requisito en el nombre;
- cada caso atrapa solo el error esperado;
- al final, "RESULTADO: N casos bien de N", y todo se revierte.

Las sesiones se simulan con `request.jwt.claims` y `set local role authenticated`, con accesos de prueba creados dentro del bloque. Las citas de prueba se crean dentro del bloque en un negocio `demo-*`, al que se le activa la tarjeta solo dentro del bloque.

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Regalarse premios sin sellos | Alguien del panel con una llamada directa | `redeem_loyalty` cuenta en el servidor; no hay `insert` directo | R3.4, R5.5 |
| Dos canjes a la vez | Dos personas en recepción | Candado por negocio y celular | R5.5 |
| Activar la tarjeta sin contratarla | Dueño, con una llamada directa | `enabled` sin permiso de cambio | R1.2 |
| Ver datos de otras alumnas | Cualquiera con un celular ajeno | Las funciones públicas solo dan un número; `get_my_bookings` ya da más con el mismo celular | R5.3 |
| Borrar canjes viejos para regalar premios | Dueño o Gerencia | Solo se deshace el canje del mismo día | R5.6 |
| Datos personales de más | Error de diseño | El canje guarda solo los 10 dígitos | R5.2 |

## Fuera de alcance

- **Asistencia:** no se marca si la alumna llegó. Cada cita que ya pasó cuenta, aunque no haya llegado. Si Recepción borra o cancela una cita, deja de contar.
- **Qué cuenta:** cuentan todas las citas, no solo algunas clases o servicios.
- **Vencimiento:** los sellos no vencen.
- **Avisos automáticos:** no se le avisa sola a la alumna cuando completa su tarjeta. El equipo usa el botón de WhatsApp.
- **Puntos o dinero:** no hay puntos por peso gastado.
- **Panel para Balam Logic:** no hay pantalla para activar la tarjeta; se activa con una línea de SQL.
