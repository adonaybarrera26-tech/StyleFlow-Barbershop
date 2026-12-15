# Diseño: tarjeta de lealtad (sellos)

Spec: `requirements.md` de esta carpeta.

## Resumen

La tarjeta no guarda sellos: los **cuenta** con las citas que ya existen. Así no hay nada que marcar ni que se desfase. Solo se guardan dos cosas:

- la tarjeta del negocio: si está activa, la meta, el premio y desde qué día cuenta;
- los canjes: el celular, los sellos gastados, quién y cuándo.

Sellos de la tarjeta = visitas que ya pasaron con ese celular desde el día de activación − suma de sellos gastados, con un mínimo de 0. Una **visita** es una fecha y hora distinta con citas de ese celular (R1.8), sin contar las de una fecha cancelada de una clase fija (R1.7). Un celular sin visitas tiene 0 sellos, nunca `null`, tenga o no canjes (R1.9).

La cuenta vive **solo en la base**, en una función interna. La usan:
- el panel, para mostrar los sellos;
- el canje, para comprobarlos;
- "Mis reservas", para la alumna.

Así los tres dan el mismo número (R3.7). El panel no cuenta con las citas que carga, porque esas usan la hora del navegador y pueden venir incompletas.

## Base de datos

Bloque `-- 24-tarjeta-lealtad: inicio` / `fin` al final de `supabase/schema.sql`, **después del bloque de #22**, aplicado como migración `tarjeta_lealtad_24`. Necesita las tablas `class_times` y `class_cancellations` de #22, así que se aplica solo cuando #22 ya esté en la base. Se puede correr varias veces, como el resto de `schema.sql`: `create table if not exists`, `drop policy if exists`, `drop trigger if exists` y `create or replace function`. Se aplica durante la construcción. Como ningún negocio queda activado, no cambia nada para nadie (R1.1). La activación de Cami va aparte, después del merge (abajo).

### Tablas

- **`loyalty_programs`**: una por negocio.
  - `business_id` (llave, `on delete cascade`).
  - `enabled boolean not null default false`.
  - `goal smallint not null default 10 check (goal between 3 and 50)`.
  - `reward text not null default '1 clase gratis' check (char_length(reward) between 3 and 80 and reward = btrim(reward) and reward !~ '[[:cntrl:]]' and strpos(reward, chr(8232)) = 0 and strpos(reward, chr(8233)) = 0)`. `[[:cntrl:]]` rechaza los saltos de línea (`\n`, `\r`), los tabuladores y los demás caracteres de control. Los separadores de línea de Unicode U+2028 y U+2029 no son caracteres de control para `[[:cntrl:]]`, así que se rechazan aparte y por nombre con `chr(8232)` y `chr(8233)` (R5.4). El panel recorta los espacios antes de guardar y usa un campo de una sola línea.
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
    - `update` (con `using` y `with check`) para `my_admin_role(business_id) in ('owner','manager')`, `enabled` y plan Completa: `exists (select 1 from public.businesses b where b.id = business_id and b.plan = 'completa')`. En plan Básica o con la tarjeta apagada el `update` no encuentra la fila y cambia 0 filas, sin guardar nada (R1.6, R4.1);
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

- `loyalty_phone_key(p_phone text)` → `text`: los últimos 10 dígitos, con la misma limpieza y la misma regla que `get_my_tickets` y `create_booking` (R5.4): quita lo que no es dígito y, si quedan menos de 10 o más de 15 (también con `p_phone` vacío o `null`), regresa `null`. Una cita con un celular así no da sello, y canjear o consultar con él da `invalid_phone` (R5.9). Como la llave son los últimos 10, "+52 1 55 0000 2424" y "5500002424" dan la misma llave.
- `loyalty_visits(p_business uuid, p_phone_key text, p_all boolean)` → tabla `(phone_key, booking_date, time_slot, titles)`, una fila por visita. Es **la única lista de lo que cuenta**; la usan `loyalty_counts` y `get_loyalty_dates`. Sus tres parámetros van **sin valor por omisión**, para que nadie la llame sin decir qué quiere:
  - las `bookings` del negocio con `booking_date >= (starts_at at time zone 'America/Mexico_City')::date` y `booking_date < (now() at time zone 'America/Mexico_City')::date` (hoy en Ciudad de México; **nunca** `current_date`, que usa la zona de la base, UTC), y `loyalty_phone_key(customer_phone)` no nulo. Entran todas las sucursales y una cita con varios servicios es una sola fila de `bookings`;
  - el celular se filtra antes de agrupar: `and (p_all or public.loyalty_phone_key(b.customer_phone) = p_phone_key)`. Con `p_all = false` cuenta **solo ese celular**, y con `p_phone_key` en `null` no da ninguna fila (`= null` nunca es verdadero), en vez de dar todo el negocio. "Todo el negocio" solo se pide a propósito con `p_all = true`, y eso lo hace **solo** `get_loyalty_balances` (R5.9). Así una consulta de un solo celular (`get_my_loyalty`, `redeem_loyalty`, `get_loyalty_dates`) no agrupa ni cuenta las citas de todo el negocio, aunque le llegue una llave `null`;
  - sin las de una fecha cancelada de una clase fija (R1.7):
    ```sql
    and not exists (
      select 1
      from public.class_times ct
      join public.class_cancellations cc
        on cc.class_time_id = ct.id and cc.class_date = b.booking_date
      where ct.business_id = b.business_id
        and b.services @> jsonb_build_array(jsonb_build_object('id', ct.service_id))
        and ct.time_slot = b.time_slot)
    ```
    La cita es del servicio de la clase fija (`services` guarda el `id` de cada servicio, y una clase fija va sola en su cita por `class_alone` de #22), a su hora y en la fecha cancelada. El día de la semana ya va en `cc.class_date = b.booking_date`, porque #22 solo acepta fechas canceladas en el día de la clase (#22 R4.2). No se compara `ct.weekday` a propósito: así las fechas canceladas que ya pasaron se siguen reconociendo aunque después se cambie el día de la clase fija (#22 R2.5 solo borra las próximas). Si se quita la clase fija o se cambia su hora, sus fechas canceladas pasadas ya no se reconocen (riesgo aceptado en `requirements.md`);
  - `group by phone_key, booking_date, time_slot`: varias citas del mismo celular en la misma fecha y hora son una visita, en cualquier servicio o sucursal (R1.8). `titles` junta los nombres de los servicios de **esas citas que cuentan** (las que pasaron el filtro de R1.7), sin repetir y en orden: `string_agg(distinct s.title, ', ' order by s.title)`, con `s.title` de `left join lateral (select e ->> 'title' as title from jsonb_array_elements(b.services) e) s on true` (con `left join`, para que una cita con `services` vacío no se pierda de la cuenta; `string_agg` ignora el `null`). `services` guarda una copia del servicio con su `title`, como usan los avisos de Telegram de `schema.sql`. Una cita sin servicios guardados da `titles` en `null` y su fecha sale sin nombre (R3.3).
- `loyalty_counts(p_business uuid, p_phone_key text, p_all boolean)` → tabla `(phone_key, earned, used, stamps)`. Es **la única cuenta**, y pasa `p_phone_key` y `p_all` a `loyalty_visits` y al filtro de canjes, también sin valor por omisión:
  - `earned` es `count(*)` de `loyalty_visits` agrupado por `phone_key`. Una visita es 1 sello.
  - `used` es la suma de `stamps_used` de los canjes con `created_at >= starts_at`, agrupada por `phone_key`. Así, al volver a activar, aunque sea el mismo día de un canje, la tarjeta empieza de cero (R1.5).
  - Junta los celulares de las dos listas con `full join … using (phone_key)`, así sale también el celular que tiene canjes y ya no tiene visitas (le borraron todas sus citas). Un celular que solo está en una lista trae `null` en la otra, y por eso la cuenta usa `coalesce(earned, 0)` y `coalesce(used, 0)` (R1.9):
    ```sql
    with v as (select phone_key, count(*) as earned
               from public.loyalty_visits(p_business, p_phone_key, p_all) group by phone_key),
         u as (select r.phone_key, sum(r.stamps_used) as used
               from public.loyalty_redemptions r
               where r.business_id = p_business and r.created_at >= v_starts_at
                 and (p_all or r.phone_key = p_phone_key)
               group by r.phone_key)
    select phone_key, coalesce(v.earned, 0), coalesce(u.used, 0),
           greatest(0, coalesce(v.earned, 0) - coalesce(u.used, 0))
    from v full join u using (phone_key)
    ```
    `v_starts_at` es el `starts_at` de la tarjeta del negocio. Sin el `coalesce`, `earned − null` da `null` y `greatest(0, null)` da 0 por error en un celular con citas y sin canjes; y un celular con canje y sin citas no saldría.
  - `stamps` es esa última columna. Ninguna otra función vuelve a escribir esa cuenta: todas leen `stamps` de aquí (R3.7, R3.8).
- `loyalty_stamps(p_business, p_phone_key)` → `int`: primero, si `p_phone_key is null`, lanza `invalid_phone` (R5.9). Luego `coalesce((select stamps from loyalty_counts(p_business, p_phone_key, false)), 0)`. Un celular que nunca vino no tiene fila en `loyalty_counts`, y sin el `coalesce` daría `null` (R1.9).

**Para el panel** (`grant execute` a `authenticated`). Las tres empiezan igual, en este orden:

1. **Acceso (R5.8).** `v_role := public.my_admin_role(p_business);` y luego `if v_role is null or v_role not in ('owner','manager','reception') then raise exception 'not_allowed'; end if;`. El `v_role is null` es obligatorio: para un admin de otro negocio o un usuario con sesión que no es admin, `my_admin_role` da `null`, y `if not (null in (...))` no entra al `if` (`not null` es `null`, no verdadero), así que sin esa parte dejaría pasar a cualquiera con sesión. El Maestro (`teacher`) no está en la lista y también da `not_allowed`. (En las políticas RLS no hace falta: ahí un `null` cuenta como "no".)
2. **Tarjeta (R1.6).** Lee `enabled` de `loyalty_programs` y `plan` de `businesses`. Un negocio sin fila en `loyalty_programs` (casi todos) deja `v_enabled` en `null`, así que la condición se escribe `if not coalesce(v_enabled, false) or v_plan is distinct from 'completa' then …`: sin fila = apagada. Escrita como `if not v_enabled`, con `null` no entraría al `if` y seguiría como si estuviera activa. Si está apagada, cada una responde como dice abajo.
3. **Celular (R5.9),** solo en las dos que lo reciben: `key := loyalty_phone_key(p_phone)`; si es `null`: `invalid_phone`, antes de contar nada.

- `get_loyalty_balances(p_business)` → `jsonb`, con la lista `[{phoneKey, stamps}]` de `loyalty_counts(p_business, null, true)` (es la **única** llamada con `p_all = true`), donde `stamps` es el mismo `greatest(0, earned − used)` de `loyalty_counts`, sin tope (el panel lo topa al mostrarlo: R3.11). Con la tarjeta apagada o plan Básica regresa `[]`, no un error (R1.6, R3.1, R3.7, R3.8). La lista se arma con `coalesce(jsonb_agg(...), '[]'::jsonb)`: con la tarjeta activa y sin ninguna visita (el día que se activa) regresa `[]`, nunca `null`, porque `jsonb_agg` sin filas da `null` y el panel lo tomaría como "no se pudo leer" (R3.9).
- `get_loyalty_dates(p_business, p_phone)` → `jsonb`, con `[{date, time, services}]` de las visitas más recientes de ese celular en `loyalty_visits(p_business, key, false)`, tantas como la meta (R3.3). `services` es el `titles` de la visita: el nombre de la clase o servicio, o varios separados por coma si a esa fecha y hora hay varias citas (R1.8), o `null` si la cita no guardó servicios. Como salen de `loyalty_visits`, no traen las de una fecha cancelada (R1.7) y cada fecha y hora sale una vez (R1.8). Por eso la confirmación no necesita la marca "Clase cancelada este día" de #22. Fechas, horas y nombres de servicios: sin nombres de clientes ni celulares (R5.3). Orden: acceso (`not_allowed`), tarjeta (`loyalty_off`) y celular (`invalid_phone`). También se arma con `coalesce(jsonb_agg(...), '[]'::jsonb)`, así un celular válido sin visitas da `[]`, no `null`.
- `redeem_loyalty(p_business, p_phone)` → `uuid`.
  1. Acceso (`not_allowed`) y, después, si la tarjeta está apagada, no tiene fila o el plan es Básica: `loyalty_off`.
  2. Limpia el celular con `loyalty_phone_key` (si regresa `null`: `invalid_phone`, sin guardar nada).
  3. Toma `pg_advisory_xact_lock(hashtext('loyalty:' || p_business || ':' || key))`.
  4. Lee `v_stamps := loyalty_stamps(p_business, key)` y, si `coalesce(v_stamps, 0) < v_goal`: `not_enough_stamps`. `loyalty_stamps` ya regresa 0 y no `null`, pero el `coalesce` va también aquí: con `null`, `null < v_goal` no es verdadero y el canje se guardaría sin sellos (R1.9, R3.4).
  5. Inserta el canje con `stamps_used = v_goal` (R3.4, R3.13, R4.2, R5.5).

**Públicas** (`grant execute` a `anon` y `authenticated`):

- `get_loyalty_program(p_business)` → `jsonb` `{goal, reward}`. Regresa `null` si la tarjeta no está activa, si el negocio no tiene fila en `loyalty_programs` (con el mismo `coalesce(v_enabled, false)`) o si el plan es Básica (R1.1, R1.6, R2.3, R2.4, R5.3).
- `get_my_loyalty(p_business, p_phone)` → `jsonb` `{goal, reward, stamps}`, con `stamps = least(coalesce(loyalty_stamps(p_business, key), 0), goal)`. Así un celular nuevo da 0 y la alumna ve el texto de R2.3, no "¡Ya tienes tu premio!" (`least(null, goal)` daría la meta: R1.9). Cuenta **solo ese celular**: llama a `loyalty_stamps` con su `key`, que filtra en `loyalty_visits` antes de agrupar, y no cuenta las citas de todo el negocio en cada consulta. Regresa `null` en los mismos casos, también sin fila (R1.6, R2.1, R2.2, R5.3). Orden: primero la tarjeta (`null` si está apagada) y después el celular: con uno inválido, vacío o `null`, `invalid_phone`, igual que `get_my_tickets`, sin contar nada (R5.9).

### Activación (paso de operación, antes R1.3), fuera de `schema.sql`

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
- `loyaltyLine(progress, goal, reward, noun)` → los textos exactos de R2.1, R2.2 y R2.3, solo en español: "Te faltan" o "Te falta". El texto base se escribe con "citas" ("llevas 7 de 10 citas", "cada 10 citas te regalamos") y pasa por `withNoun(texto, noun)` de `services/words.ts`, que solo cambia "cita" por "clase"; así en un estudio sale "clases". El premio se pega **después** de cambiar la palabra, así que no pasa por `withNoun`: un premio "1 cita gratis" sigue diciendo "cita" en un estudio.
- `loyaltyHomeLine(goal, reward, noun)` → el texto exacto de R2.4, con la misma regla: base con "citas" y el premio sin cambiar.
- `loyaltyPanelLabel(stamps, goal)` → `{ text, ready }`: "7 de 10"; con la meta o más, "10 de 10" y `ready` en verdadero, sin pasar de la meta (R3.11). Lo usan la lista y la columna "Sellos" del Excel.
- `buildLoyaltyWhatsApp(name, businessName, reward)` → el mensaje de R3.2, con el primer nombre como en `services/customers.ts`.
- `loyaltyDateLine({ date, time, services })` → un renglón de la confirmación de R3.3, con los ayudantes de `services/format.ts`: `formatDateShort(new Date(date + 'T12:00:00'))`, `formatTime(time)` y el nombre: "08/12/2026 10:00 a.m. · Pole nivel 1"; con varias citas, "08/12/2026 10:00 a.m. · Pole nivel 1, Aéreo"; con `services` en `null`, "08/12/2026 10:00 a.m.". El nombre es del negocio y no pasa por `w()`.
- `isRedemptionUndoable(createdAt, now)` → si el canje es de hoy en Ciudad de México (R3.5). Compara el `todayKey` de `mexicoNow(new Date(createdAt))` (`createdAt` llega como texto de la base, y `mexicoNow` recibe un `Date`) con el de `mexicoNow(now)` (`mexicoNow` es el ayudante de `services/classes.ts` de #22), nunca con la fecha del navegador.
- `loyaltyErrorMessage(code)` → mensajes en español, con el texto exacto:
  - `not_enough_stamps`: "Todavía no completa su tarjeta." (R3.4);
  - `loyalty_off`: "La tarjeta de lealtad no está activa en este negocio." (R1.6);
  - `invalid_phone`: "El celular de este cliente no es válido: debe tener de 10 a 15 dígitos." (R5.4, R5.9);
  - `not_allowed`: "Tu acceso no permite entregar premios." (R3.6, R5.1);
  - cualquier otro código o falla de red: "No se pudo entregar el premio. Intenta de nuevo.";
  - `undo_not_today` (cuando "Deshacer" no borra ninguna fila): "Solo se puede deshacer un premio entregado hoy." (R5.6);
  - si no se puede guardar Configuración: "No se pudo guardar la tarjeta de lealtad. Intenta de nuevo." (R4.3).
- `customersWithStamps(customers, balances)` → cada cliente con sus sellos, buscados por la misma llave que la base: los últimos 10 dígitos del celular limpio (R5.4), así un cliente guardado con "+52 1 55 0000 2424" encuentra el saldo de `5500002424`. Guarda los sellos sin tope (13 se queda en 13), y la pantalla los pinta con `loyaltyPanelLabel`. Lo usan la lista, el filtro "Con premio listo" y el Excel. Con `balances = null` (no se pudieron leer) regresa los clientes sin sellos, y la pantalla no pinta nada de la tarjeta (R3.9).

### Datos (`types.ts`, `services/dataService.ts`)

- Tipos `LoyaltyProgram`, `LoyaltyBalance` y `LoyaltyRedemption`.
- Funciones:
  - `getLoyaltyProgram(businessId)` y `getMyLoyalty(businessId, phone)`;
  - `getLoyaltySettings(businessId)` y `saveLoyaltySettings(businessId, { goal, reward })`;
  - `getLoyaltyBalances(businessId)` y `getLoyaltyDates(businessId, phone)`;
  - `getTodayRedemptions(businessId)`, `redeemLoyalty(businessId, phone)` y `undoRedemption(businessId, id)`.
- `getTodayRedemptions` toma "hoy" en hora de Ciudad de México, no la del navegador ni la de UTC: pide los canjes del negocio de las últimas 48 horas (`created_at=gte.<ahora − 48 h>`, para no depender de la diferencia de horario) y se queda solo con los que `isRedemptionUndoable(createdAt, now)` da como de hoy. Así un canje de las 11:30 p.m. en Ciudad de México (ya del día siguiente en UTC) sale como de hoy y uno de ayer a las 11:30 p.m. no, igual que la política `delete` (R3.5, R5.6).
- `undoRedemption` borra con el `mutate` que ya existe en `services/dataService.ts` (la app no usa supabase-js): `mutate(`/rest/v1/loyalty_redemptions?id=eq.${id}&business_id=eq.${businessId}`, 'DELETE')`, que pide `Prefer: return=representation` y lanza `not_saved` si no borró ninguna fila. Con RLS, un canje de otro día no da error: borra 0 filas. `undoRedemption` atrapa `not_saved` y lanza `undo_not_today`, y el panel muestra su texto (R5.6). No se agrega ningún paquete.
- `saveLoyaltySettings` hace el `update` con `mutate(`/rest/v1/loyalty_programs?business_id=eq.${businessId}`, 'PATCH', { goal, reward })`. Si no cambia ninguna fila (`not_saved`: plan Básica o tarjeta apagada, R1.6) o falla, lanza un error y Configuración muestra el texto de R4.3.
- Sin Supabase (modo demo con localStorage), todas regresan "sin tarjeta": `null` o `[]` (R1.1).
- `cleanupOldBookings` se queda sin borrar nada. Su comentario cambia a: "No borrar citas pasadas: son los sellos de la tarjeta de lealtad (R5.7)."

### Pantallas

- **`pages/Home.tsx`:** la tarjeta corta de R2.4, solo si `hasAgenda` y `getLoyaltyProgram` regresa algo. `getLoyaltyProgram` se llama en todos los negocios con agenda, aunque no tengan la tarjeta, así que la llamada lleva `.catch(() => setLoyalty(null))`: si falla (sin internet, error del servidor), la portada no pinta nada de la tarjeta ni un error y se ve como hoy (R1.1, R2.4).
- **`pages/user/MyBookingsPage.tsx`:** después de buscar, llama a `getMyLoyalty` y pinta los círculos y el texto (R2.1 a R2.3). La tarjeta va **fuera** del bloque `bookings.length > 0`, así sale también con "No encontramos clases próximas". Si esa llamada falla, se ignora y las citas se muestran igual (R2.5). Para que no se vea la tarjeta de otro celular (R2.6):
  - el `onChange` del celular, que hoy ya limpia `searchedPhone`, también hace `setLoyalty(null)`;
  - `handleSearch` hace `setLoyalty(null)` al empezar, antes de pedir nada;
  - cada búsqueda toma un número de un contador (`const n = ++searchRef.current`, con `useRef`), y solo pinta la respuesta de `getMyLoyalty` si `n === searchRef.current` cuando llega. La respuesta de una búsqueda vieja que llega tarde se descarta, también si es un error.
- **`pages/admin/AdminCustomers.tsx`:**
  - recibe el programa, los saldos y los canjes de hoy;
  - muestra "7 de 10" con `customersWithStamps`;
  - agrega el filtro "Con premio listo" y la columna "Sellos" del Excel, los dos con `loyaltyPanelLabel` (R3.11). Si el filtro no encuentra a nadie, dice "Nadie tiene su premio listo todavía." (R3.12);
  - "Premio listo", con WhatsApp y "Entregar premio";
  - "Entregar premio" solo se pinta cuando `loyaltyPanelLabel(...).ready` es verdadero (con menos de la meta no sale), igual que la marca "Premio listo" y el botón de WhatsApp con `buildLoyaltyWhatsApp` (R3.2);
  - "Entregar premio" abre la confirmación con el título `w('Las citas que cuentan para este premio:')`, las fechas de `getLoyaltyDates`, una por renglón con su hora y el nombre de su clase o servicio (`services`; si viene `null`, solo fecha y hora), y la nota de R3.3 tal cual, sin `w()`: "Si no vino a alguna, bórrala en Citas con «Cancelar cita» y no le mandes el aviso de cancelación. Si a esa fecha y hora tiene varias citas, bórralas todas.". La nota no pasa por `w()` porque nombra la pestaña "Citas" y el botón «Cancelar cita», que en el panel se llaman igual en todos los negocios; con `w()` diría «Cancelar clase», que no existe. Si las fechas no se pueden leer, muestra `w('No pudimos leer sus citas. Intenta de nuevo.')` (en un estudio, "No pudimos leer sus clases. Intenta de nuevo.") y no deja confirmar. Mientras guarda, el botón queda desactivado. Al confirmar llama a `redeemLoyalty` (R3.13); si falla, muestra `loyaltyErrorMessage(código)`;
  - "Deshacer" el canje de hoy, solo para Dueño y Gerencia (R3.1 a R3.5);
  - recibe `onLoyaltyChanged` y lo llama después de entregar y de deshacer.
- **`pages/admin/AdminDashboard.tsx`:**
  - **una sola `reloadLoyalty()`**, que carga el programa, los saldos y los canjes de hoy, con `.catch` que deja todo en "sin tarjeta" (`null`). Si falla, Citas y Clientes se ven como hoy (R3.9). Solo pide datos para `owner`, `manager` y `reception`, con `hasAgenda`; con otro `role` (también `null`, mientras carga) deja todo en "sin tarjeta" y no llama a la base (R3.6, R3.9);
  - cada llamada a `reloadLoyalty` toma un número de un contador (`const n = ++loyaltyReq.current`, con `useRef`), y solo guarda su resultado (o su "sin tarjeta" del `.catch`) si `n === loyaltyReq.current` cuando llega. Como el efecto, "Actualizar", la actualización automática y `onLoyaltyChanged` pueden lanzar varias recargas seguidas, una respuesta vieja que llega tarde se descarta y no tapa la más reciente (R3.14). Con un `role` que ya no pide datos, también sube el contador antes de dejar todo en "sin tarjeta", así una respuesta pedida con el rol anterior no se pinta;
  - `loadData` **no** llama a `reloadLoyalty`. Hoy `loadData` se llama desde `checkAccess` y desde el intervalo de 5 minutos, y las dos veces es la `loadData` del primer render, que ve `role = null` (el efecto del intervalo solo depende de `[autoRefresh]`). Si `loadData` llamara a `reloadLoyalty`, la actualización automática nunca recargaría los sellos, o el Maestro los pediría;
  - en su lugar, la tarjeta se recarga en **su propio efecto**, fuera del `try` de `loadData`:
    ```ts
    useEffect(() => { reloadLoyalty(); }, [bookings, role, hasAgenda]);
    ```
    Como depende de `role`, siempre corre con el rol actual: cuando cambia el rol, se vuelve a correr con el nuevo. `reloadLoyalty` se define en el cuerpo del componente, así que la que llama el efecto es la de ese render. Como `loadData` siempre hace `setBookings` con una lista nueva, el efecto corre:
    - al entrar, cuando llega el `role` de `getMyAdminInfo` y cuando llegan las citas;
    - con "Actualizar" y con la actualización automática de cada 5 minutos;
    - después de `confirmDeleteBooking`, que llama a `loadData(true)`, así que al borrar la cita a la que no llegó desaparece "Premio listo" (R3.10).
    También corre cuando cambia el estado de una cita (confirmar, recordar, pedir reseña), porque esas cambian `bookings`. Es una lectura de más, sin efecto en pantalla;
  - `AdminCustomers` llama a `reloadLoyalty` por `onLoyaltyChanged`, al entregar y al deshacer (R3.7). Esa llamada sí ve el `role` actual, porque `AdminCustomers` recibe la función nueva en cada render;
  - no hay nada que reaccione justo al cambio de día. Las citas de ayer se vuelven sellos con la siguiente recarga: la actualización automática (hasta 5 minutos después, si está activada), "Actualizar" o volver a entrar al panel;
  - en Configuración, la sección "Tarjeta de lealtad" con meta y premio, solo si `hasAgenda`, `enabled` y para Dueño y Gerencia (R1.1, R4.1). Si guardar falla, muestra el texto de R4.3 y deja en los campos lo que se escribió;
  - el Maestro no ve Clientes, como hoy (R3.6).

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1 | Pantallas solo con programa activo; las públicas regresan `null` sin programa o en plan Básica; `.catch` de `getLoyaltyProgram` en `Home.tsx` que no pinta nada | `tests/lealtad-pantallas.test.ts` (lee los `.tsx`; `Home.tsx`: la llamada a `getLoyaltyProgram` tiene `.catch` que deja la tarjeta en `null`); SQL (Básica → `null`); vista previa con `demo-pole-basica` y `demo-barberia` |
| R1.2 | `grant update (goal, reward)` sin `enabled` ni `starts_at`; sin `insert` ni `delete` | `tests/lealtad-base.test.ts`; SQL (Dueño intenta cambiar `enabled` y `starts_at`: rechazado) |
| R1.3 | Retirado: es un paso de operación (README y `tasks.md`, tarea 6) | — |
| R1.4 | El día de `starts_at` en `loyalty_visits`; "hoy" con `now() at time zone 'America/Mexico_City'` | SQL, con la tarjeta del negocio de prueba creada con `starts_at` en el pasado (hace 30 días): una cita del día anterior a `starts_at` no cuenta; una del mismo día de `starts_at` sí. `tests/lealtad-base.test.ts`: `loyalty_visits` tiene `now() at time zone 'America/Mexico_City'` y el bloque no tiene `current_date` |
| R1.5 | `used` desde `starts_at` | SQL con horas fijas en el pasado, porque dentro del bloque `now()` no cambia y un canje y una reactivación con `now()` tendrían el mismo instante (`created_at >= starts_at` sería verdadero y la prueba no pasaría). Con `D` = hoy en Ciudad de México − 10 días: 10 citas pasadas antes de `D` (10 sellos); como `postgres`, se inserta el canje directo con `created_at = (D + time '10:00') at time zone 'America/Mexico_City'` y `stamps_used = 10`; se desactiva y se vuelve a activar con `starts_at = (D + time '11:00') at time zone 'America/Mexico_City'`, el mismo día y después del canje → 0 sellos (el canje no se resta ni las 10 citas cuentan). Luego una cita en `D` a las 09:00, antes de la hora de la reactivación → 1 sello (se acepta en R1.5: las citas se cortan por día). Luego 2 citas en `D + 1` y `D + 2` → 3 sellos: las clases nuevas cuentan desde 0, sin hueco |
| R1.6 | Las tres funciones del panel revisan tarjeta activa y plan Completa; política `update` con `enabled` y plan Completa | SQL, dentro del bloque que se revierte: se activa la tarjeta en `demo-pole-basica` (plan Básica) y, con una sesión simulada de Dueño de ese negocio, `redeem_loyalty` → `loyalty_off`, `get_loyalty_dates` → `loyalty_off`, `get_loyalty_balances` → `[]` sin error, y el `update` de meta y premio cambia 0 filas. Lo mismo con la tarjeta apagada en el negocio de prueba. **Sin fila:** en un segundo negocio de prueba `demo-*` (plan Completa, creado dentro del bloque con un acceso de Dueño de prueba y **sin** fila en `loyalty_programs`), `get_loyalty_program` y `get_my_loyalty` dan `null`, `get_loyalty_balances` da `[]` y `get_loyalty_dates` y `redeem_loyalty` dan `loyalty_off` sin guardar nada. `tests/lealtad-base.test.ts`: la política `update` y las tres funciones mencionan `plan` y `'completa'`, y las tres del panel y las dos públicas leen `enabled` con `coalesce(v_enabled, false)`. `tests/lealtad.test.ts`: `loyaltyErrorMessage` da los textos exactos de `loyalty_off`, `invalid_phone`, `not_allowed` y del código desconocido (`design.md`, Lógica pura) |
| R1.7 | `loyalty_visits` sin las fechas canceladas | SQL: en el negocio de prueba (giro estudio), una clase fija con una fecha cancelada que ya pasó. El disparador de #22 (`class_cancellations_guard`) no deja cancelar fechas pasadas, y no se usa `session_replication_role` (apagaría todos los disparadores): se inserta la cancelación en una fecha **futura** válida (el siguiente día de la clase fija), pasando por el disparador, y luego, como `postgres`, se cambia con `update` su `class_date` a una fecha pasada del **mismo día de la semana** (#22 no tiene disparador de `update` en `class_cancellations`). Las citas de prueba de esa fecha se insertan directo después de `set local app.skip_notify = '1'`, para que no manden avisos; una cita de ese servicio a esa hora esa fecha no da sello ni sale en `get_loyalty_dates`; la misma cita en otra fecha sí; otra cita esa fecha a otra hora sí; después de cambiar el día de la clase fija, la cita de la fecha cancelada sigue sin contar |
| R1.8 | `group by phone_key, booking_date, time_slot` en `loyalty_visits` | SQL: 3 citas del mismo celular en la misma fecha y hora (mismo servicio, otro servicio y otra sucursal) dan 1 sello y una sola fecha en `get_loyalty_dates`; a otra hora, 2 |
| R1.9 | `full join` con `coalesce(earned, 0)` y `coalesce(used, 0)` en `loyalty_counts`; `coalesce(…, 0)` en `loyalty_stamps`, en `get_my_loyalty` y en la comparación de `redeem_loyalty` | SQL: un celular sin citas → `get_my_loyalty` da `stamps = 0` (no la meta) y `redeem_loyalty` da `not_enough_stamps` sin guardar nada; un celular con 4 citas y sin canjes → 4 en `get_loyalty_balances` y en `get_my_loyalty` (no 0); un celular con un canje y todas sus citas borradas → sale en `get_loyalty_balances` con 0, `get_my_loyalty` da 0 y el canje da `not_enough_stamps`. `tests/lealtad-base.test.ts`: `loyalty_counts` tiene `full join` y los dos `coalesce`, y `redeem_loyalty` compara con `coalesce(` |
| R2.1, R2.2, R2.3 | `loyaltyProgress` y `loyaltyLine` | `tests/lealtad.test.ts`: textos exactos con 0, 1, 7, 9, 10 y 13 de 10; "citas" y "clases"; un premio "1 cita gratis" no cambia en un estudio; meta 50 en 5 renglones. `tests/lealtad-pantallas.test.ts`: la tarjeta está fuera del bloque `bookings.length > 0` |
| R2.4 | `loyaltyHomeLine` y la tarjeta en `Home.tsx` | `tests/lealtad.test.ts`: el texto exacto de R2.4 en un estudio ("cada 10 clases") y en uno de citas ("cada 10 citas"); `tests/lealtad-pantallas.test.ts`: `Home.tsx` usa `loyaltyHomeLine` |
| R2.5 | El error de `getMyLoyalty` no toca las citas | `tests/lealtad-pantallas.test.ts` |
| R2.6 | `setLoyalty(null)` en el `onChange` del celular y al empezar `handleSearch`; contador `searchRef` que descarta respuestas viejas | `tests/lealtad-pantallas.test.ts` (`R2.6 — …`, junto con R2.5): en `MyBookingsPage.tsx`, el `onChange` del celular y el inicio de `handleSearch` llaman a `setLoyalty(null)`; hay un `useRef` contador que sube en cada búsqueda, y `setLoyalty` con la respuesta de `getMyLoyalty` solo corre si el número sigue siendo el último |
| R3.1, R3.2 | `customersWithStamps`, filtro, Excel y `buildLoyaltyWhatsApp`; "Premio listo", WhatsApp y "Entregar premio" solo con `ready` | `tests/lealtad.test.ts`: `buildLoyaltyWhatsApp` da el texto exacto de R3.2 con el primer nombre. `tests/lealtad-pantallas.test.ts`: `AdminCustomers.tsx` tiene el filtro "Con premio listo" y filtra con el `ready` de `loyaltyPanelLabel` (R3.1); la marca "Premio listo", el botón de WhatsApp con `buildLoyaltyWhatsApp` y el botón "Entregar premio" están dentro de la condición de `ready`, así que con menos de la meta no sale "Entregar premio" (R3.2) |
| R3.3 | `get_loyalty_dates` (con `services` de `titles`) y la confirmación con `loyaltyDateLine`, con título por `w()` y nota sin `w()` | SQL (fechas de las últimas citas que cuentan, cada una con el nombre de su servicio; 2 citas de servicios distintos a la misma fecha y hora salen en una fecha con los dos nombres separados por coma; sin nombres de clientes ni celulares) y `tests/lealtad.test.ts`: `loyaltyDateLine` con un servicio, con dos y con `services` en `null`; y `tests/lealtad-pantallas.test.ts`: `AdminCustomers.tsx` tiene `w('Las citas que cuentan para este premio:')`, `w('No pudimos leer sus citas. Intenta de nuevo.')` y la nota exacta de R3.3 sin `w()`; `tests/lealtad.test.ts`: `withNoun` de los dos textos en un estudio da "Las clases que cuentan para este premio:" y "No pudimos leer sus clases. Intenta de nuevo." |
| R3.4, R3.13, R4.2, R5.5 | `redeem_loyalty` | `tests/lealtad.test.ts`: `loyaltyErrorMessage('not_enough_stamps')` da exactamente "Todavía no completa su tarjeta.". SQL: con 9 de 10 se rechaza con `not_enough_stamps`; con 10, gasta 10; con la meta cambiada a 8, el canje viejo sigue en 10; dos canjes **seguidos** (uno tras otro, en la misma transacción) con 10 sellos, el segundo se rechaza. Esto prueba que el servidor cuenta él mismo, pero no el candado: dos canjes al mismo tiempo necesitan dos conexiones, y el SQL de prueba corre en una sola. El candado se revisa leyendo el código (`tests/lealtad-base.test.ts`: `pg_advisory_xact_lock` antes de contar en `redeem_loyalty`), y el PR lo dice |
| R3.5, R5.6 | Política `delete` con la regla del día; `isRedemptionUndoable`; `undoRedemption` con 0 filas lanza `undo_not_today`; `getTodayRedemptions` con "hoy" en Ciudad de México | SQL (hoy sí; ayer borra 0 filas y el canje sigue; borrar un negocio `demo-*` de prueba con canjes viejos funciona) y `tests/lealtad.test.ts` (`loyaltyErrorMessage('undo_not_today')` da el texto exacto; `undoRedemption` llama a `mutate(` con `'DELETE'` y convierte `not_saved` en `undo_not_today`; `getTodayRedemptions` filtra con `isRedemptionUndoable`; `isRedemptionUndoable` con un canje de las 11:30 p.m. en Ciudad de México, que ya es el día siguiente en UTC, da hoy, y uno de ayer a las 11:30 p.m. no) |
| R3.6 | Clientes sigue escondida para el Maestro; sin permisos en canjes y saldos | `tests/lealtad-pantallas.test.ts` y SQL con sesión de Maestro |
| R3.7 | `get_loyalty_balances` y `redeem_loyalty` leen `stamps` de `loyalty_counts`; efecto con `[bookings, role, hasAgenda]` y `onLoyaltyChanged` | `tests/lealtad-base.test.ts` (solo `loyalty_counts` escribe `greatest(0`); SQL (saldo y canje coinciden); `tests/lealtad-pantallas.test.ts` (`R3.7 — …`: hay un `useEffect` que llama a `reloadLoyalty` y cuya lista de dependencias tiene `bookings` y `role`; el cuerpo de `loadData` **no** llama a `reloadLoyalty`; `confirmDeleteBooking` llama a `loadData`; `onLoyaltyChanged` llega a `reloadLoyalty`; `reloadLoyalty` tiene `.catch`) |
| R3.8 | `greatest(0, …)` en `loyalty_counts`; con 0, `loyaltyPanelLabel` da "0 de 10" y `loyaltyLine` da el texto de R2.3 | SQL, revisando `get_loyalty_balances` y `get_my_loyalty`: canje de 10, se borran 2 citas → 0 en las dos; 2 citas nuevas → 0; 1 más → 1. `tests/lealtad.test.ts`: con 0 sellos, `loyaltyPanelLabel` da "0 de 10" y `loyaltyLine` da exactamente el texto de R2.3, sin número |
| R3.9 | Efecto aparte con `.catch`, sin el Maestro; `customersWithStamps(…, null)` | `tests/lealtad-pantallas.test.ts`: la carga de la tarjeta está fuera del `try` de `loadData`, tiene `.catch` y no pide datos para `teacher` ni con `role` en `null`; `tests/lealtad.test.ts`: con `null` no hay sellos |
| R3.10 | Borrar la cita a la que no llegó; fechas obligatorias para confirmar | SQL: con 10 de 10, se borra 1 cita y el canje da `not_enough_stamps`; con 2 citas del mismo celular a la misma fecha y hora (1 sello, R1.8), borrar una deja el sello y borrar las dos lo quita. `tests/lealtad-pantallas.test.ts`: sin fechas no se confirma |
| R3.11 | `loyaltyPanelLabel` y sellos sin tope en `get_loyalty_balances` | `tests/lealtad.test.ts`: 7 → "7 de 10"; 10 y 13 → "10 de 10" con `ready`. SQL: con 13 sellos, `get_loyalty_balances` da 13, se canjea y da 3. `tests/lealtad-pantallas.test.ts`: la lista y el Excel usan `loyaltyPanelLabel` |
| R3.12 | Texto del filtro vacío | `tests/lealtad-pantallas.test.ts`: `AdminCustomers.tsx` tiene "Nadie tiene su premio listo todavía." |
| R3.14 | Contador `loyaltyReq` en `reloadLoyalty` que descarta respuestas viejas | `tests/lealtad-pantallas.test.ts` (`R3.14 — …`): en `AdminDashboard.tsx`, `reloadLoyalty` sube un `useRef` contador al empezar, y el `then` y el `.catch` solo guardan si su número sigue siendo el último |
| R4.1 | Configuración y `check` | `tests/lealtad-pantallas.test.ts` y SQL (meta 2, meta 51, premio de 2 caracteres y premio con salto de línea: rechazados) |
| R4.3 | `saveLoyaltySettings` lanza con error o 0 filas; Configuración muestra el texto | `tests/lealtad.test.ts`: `loyaltyErrorMessage` da el texto exacto; `tests/lealtad-pantallas.test.ts`: el `catch` del guardado usa ese texto y no limpia los campos |
| R5.1 | Políticas y permisos | SQL con sesiones simuladas (Dueño, Gerencia, Recepción, Maestro, admin de otro negocio, usuario con sesión que no es admin y `anon`), con casos positivos y negativos; `tests/lealtad-base.test.ts` |
| R5.2 | Columnas de `loyalty_redemptions` | `tests/lealtad-base.test.ts` |
| R5.3 | Lo que regresan las funciones públicas | SQL: las llaves exactas del `jsonb`; con 13 sellos, `get_my_loyalty` da 10 |
| R5.4 | `check`, con `reward !~ '[[:cntrl:]]'` y `strpos` de `chr(8232)` y `chr(8233)`; `loyalty_phone_key` con la regla de 10 a 15 dígitos | SQL: meta 2 y 51, premio de 2 y de 81 caracteres, premio con `E'1 clase\ngratis'`, con `E'1 clase\rgratis'`, con un tabulador, con `'1 clase' \|\| chr(8232) \|\| 'gratis'` y con `'1 clase' \|\| chr(8233) \|\| 'gratis'`, y un `insert` directo de canje con un `phone_key` de 9 dígitos: todos rechazados por el `check`; `"1 clase gratis"` sí. **Una sola regla del celular:** con la meta en 3, 2 citas pasadas con `'+52 1 55 0000 2424'` y 1 con `'5500002424'` dan una sola fila en `get_loyalty_balances`, con 3 sellos; `redeem_loyalty` con `'525500002424'` (12 dígitos) guarda el canje con `phone_key = '5500002424'`. `tests/lealtad-base.test.ts`: el `check` de `reward` tiene `[[:cntrl:]]`, `chr(8232)` y `chr(8233)`. `tests/lealtad.test.ts`: `loyaltyErrorMessage('invalid_phone')` da "El celular de este cliente no es válido: debe tener de 10 a 15 dígitos." |
| R5.7 | `cleanupOldBookings` no borra | `tests/lealtad.test.ts` (su cuerpo no llama a `mutate` ni a `DELETE`) |
| R5.8 | Las tres funciones del panel empiezan con `v_role is null or v_role not in ('owner','manager','reception')` → `not_allowed` | SQL: con una sesión de admin de **otro** negocio y con una sesión de un usuario que no es admin de ningún negocio (un `email` que no está en `admins`), `get_loyalty_balances`, `get_loyalty_dates` y `redeem_loyalty` dan `not_allowed`; ninguna regresa celulares ni sellos y `loyalty_redemptions` no cambia (conteo igual antes y después). Lo mismo con la sesión de Maestro. `tests/lealtad-base.test.ts`: las tres tienen `v_role is null or v_role not in (` y ninguna tiene `if not (public.my_admin_role` ni `if not public.my_admin_role` |
| R5.9 | `loyalty_phone_key` regresa `null` y las funciones dan `invalid_phone`; `p_all` sin valor por omisión en `loyalty_visits` y `loyalty_counts`; `loyalty_stamps` rechaza una llave `null` | SQL, con la tarjeta activa y un celular con sellos en el negocio: `get_my_loyalty`, `get_loyalty_dates` y `redeem_loyalty` con `'550000242'` (9 dígitos), `'5500002424123456'` (16 dígitos), `'hola'`, `''` y `null` dan `invalid_phone`; no regresan nada y `loyalty_redemptions` no cambia. `loyalty_stamps(negocio, null)` (como `postgres`) da `invalid_phone`, y `loyalty_counts(negocio, null, false)` no da ninguna fila. `tests/lealtad-base.test.ts`: `loyalty_visits` y `loyalty_counts` tienen el parámetro `p_all boolean` sin `default`, filtran con `(p_all or`, no tienen `p_phone_key is null or`, y solo `get_loyalty_balances` las llama con `true`; `loyalty_stamps` lanza `invalid_phone` con `p_phone_key is null` |

El SQL de prueba va en `supabase/pruebas/24-tarjeta-lealtad.sql`, con el mismo formato que el de #21. Necesita la base con #22 aplicada:
- un caso por elemento, con el requisito en el nombre;
- cada caso atrapa solo el error esperado;
- al final dice "RESULTADO: N casos bien de N", y todo se revierte.

Las sesiones se simulan con `request.jwt.claims` y `set local role authenticated`, con accesos de prueba creados dentro del bloque. Las citas de prueba se crean dentro del bloque en un negocio de prueba `demo-*` nuevo (giro estudio, plan Completa, con dos sucursales y una clase fija), que también se crea y se borra dentro del bloque. Para el caso "sin fila" de R1.6 se crea igual un segundo negocio de prueba `demo-*` (plan Completa, con un acceso de Dueño de prueba y sin fila en `loyalty_programs`). Para R5.8 se crea además un usuario de prueba con sesión cuyo `email` no está en `admins`. Para R1.6 se usa además `demo-pole-basica`, que ya existe en plan Básica: se le activa la tarjeta y se le crea un acceso de Dueño de prueba dentro del bloque, y todo se revierte al final. Ningún negocio real se toca.

**Dónde y cómo corre.** La base de prueba es **la misma de producción** (no hay otra), así que:
- todo el archivo corre como `postgres` (editor de SQL o conector de Supabase), dentro de **un solo bloque `do` que al final lanza un error a propósito**, como el de #21. Ese error deshace todo: las citas, los canjes, las tarjetas, las cancelaciones y los avisos (`send_telegram` solo encola en `net.http_request_queue`, y la cola se deshace con el resto);
- solo toca negocios `demo-*`: los dos de prueba que crea el bloque y `demo-pole-basica`;
- antes de insertar citas de prueba va `set local app.skip_notify = '1'` (`perform set_config('app.skip_notify', '1', true)` dentro del bloque), para que los disparadores de `bookings` no manden avisos, como `supabase/demo-mcp-citas.sql`;
- las citas de prueba se insertan directo en `bookings`, porque `create_booking` no acepta fechas pasadas;
- los pasos "como `postgres`" (insertar un canje con `created_at` fijo, mover el `class_date` de una cancelación, cambiar `starts_at` o `enabled`) van fuera de las sesiones simuladas: antes se hace `reset role` y se limpia `request.jwt.claims`;
- la tarjeta del negocio de prueba se crea con `starts_at` **en el pasado** (hace 30 días), para que las citas pasadas de R1.4, R1.5 y los demás casos puedan contar. Dentro del bloque `now()` es siempre el mismo instante, así que ningún caso depende de que dos `now()` sean distintos (R1.5 usa horas fijas).

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Regalarse premios sin sellos | Alguien del panel, con una llamada directa | `redeem_loyalty` cuenta en el servidor; no hay `insert` directo | R3.4, R5.5 |
| Dos canjes a la vez | Dos personas en recepción | Candado por negocio y celular | R5.5 |
| Juntar sellos apartando clases sin ir | Una alumna o alguien sin cuenta | **Riesgo aceptado.** El premio se entrega en persona; la confirmación enseña las fechas que cuentan; Recepción borra las citas a las que no llegaron. El límite de citas por celular sigue igual | R3.3 |
| Juntar varios sellos de golpe apartando varios lugares en la misma clase, o la misma hora en dos sucursales | Una alumna, con la página o una llamada directa a `create_booking` | Una visita por fecha y hora, en la cuenta de la base | R1.8 |
| Ganar sellos con clases que no se dieron (un festivo cancelado) | Nadie a propósito: las citas se quedan apartadas por #22 | `loyalty_visits` quita las citas de las fechas canceladas | R1.7 |
| Canjear o cambiar la meta en un negocio que no tiene la tarjeta contratada (Básica, apagada o sin fila) | Dueño o Recepción, con una llamada directa | Las funciones del panel y la política `update` revisan tarjeta activa y plan Completa; sin fila cuenta como apagada (`coalesce(v_enabled, false)`) | R1.6 |
| Leer todos los celulares con sus sellos o canjear en un negocio ajeno, porque `my_admin_role` da `null` y `if not (null in (...))` no entra al `if` | Un admin de otro negocio o cualquiera con sesión | `v_role is null or v_role not in (...)` al empezar las tres funciones del panel | R5.8 |
| Que una función de un solo celular cuente o regrese todo el negocio porque le llegó una llave `null` | Cualquiera, con un celular inválido en una llamada directa | `invalid_phone` antes de contar; `p_all` aparte y sin valor por omisión; `loyalty_stamps` rechaza `null` | R5.9 |
| Premios de golpe por citas viejas | Activar en un negocio con historia | Solo cuenta desde `starts_at` | R1.4 |
| El panel dice "Premio listo" y el servidor no | Diferencia de hora o citas incompletas | Una sola cuenta en la base | R3.7 |
| Activar la tarjeta o mover su inicio sin contratarla | Dueño, con una llamada directa | `enabled` y `starts_at` sin permiso de cambio | R1.2 |
| Saber si un celular ajeno va al negocio, cuántas clases lleva y, consultando cada día, qué días fue y cuándo recibió su premio | Cualquiera que conozca ese celular | **Riesgo aceptado.** Solo da un número de 0 a la meta, sin fechas, nombres ni citas. Hoy "Mis reservas" solo revela las citas próximas, así que esto es más. Como `get_my_tickets`, no tiene límite de consultas | R5.3 |
| El panel se queda sin agenda si falla la tarjeta | Una falla de red o del servidor | Carga aparte con `.catch`; el Maestro no la pide | R3.9 |
| Borrar canjes viejos para regalar premios | Dueño o Gerencia | Solo se deshace el canje de hoy, por política | R5.6 |
| Perder los sellos por un borrado automático | Un cambio futuro en `cleanupOldBookings` | Requisito y prueba de que no borra | R5.7 |
| Saturar la base consultando muchos celulares | Cualquiera, con llamadas directas a `get_my_loyalty` (es pública) | **Riesgo aceptado, acotado.** Cada consulta cuenta solo las citas de ese celular: `loyalty_visits` filtra por celular antes de agrupar, así que no recorre ni agrupa la cuenta de todo el negocio (hoy el que más tiene, 45 citas). No hay límite de consultas, igual que `get_my_tickets` (Fuera de alcance) | R5.3 |
| Meter renglones o caracteres raros en el mensaje de WhatsApp o en la tarjeta con el premio | Dueño o Gerencia, con una llamada directa | `check` de `reward` con `!~ '[[:cntrl:]]'` | R5.4 |
| Ver la tarjeta de otro celular en "Mis reservas" | Una respuesta lenta de una búsqueda anterior | Se limpia la tarjeta al cambiar el celular y al buscar, y se descartan las respuestas viejas | R2.6 |
| Un celular nuevo ve "¡Ya tienes tu premio!" o se canjea sin sellos | `null` en la cuenta de un celular sin citas | `coalesce` a 0 en `loyalty_counts`, `loyalty_stamps`, `get_my_loyalty` y `redeem_loyalty` | R1.9 |
| Datos personales de más | Error de diseño | El canje guarda solo los 10 dígitos; las fechas solo las ve el equipo | R5.2, R5.3 |

## Fuera de alcance

- **Borrar los canjes de una persona:** no hay pantalla. Los canjes se guardan mientras el negocio exista y se borran en cascada si se borra el negocio. Si una persona pide que se borre su información, el Dueño se lo pide a Balam Logic, que lo corre a mano con el conector, siempre acotado por negocio y celular:
  ```sql
  delete from public.loyalty_redemptions
  where business_id = (select id from public.businesses where slug = '<slug>')
    and phone_key = '<últimos 10 dígitos>'
  returning id;
  ```
  Sus citas las borra el negocio en Citas, como hoy.

- **Marcar asistencia:** no hay botón de "llegó". Cuenta toda cita que ya pasó (riesgo aceptado arriba).
- **Qué cuenta:** cuentan todas las citas, no solo algunas clases o servicios. Las únicas que no cuentan son las de una fecha cancelada de una clase fija (R1.7), y varias a la misma fecha y hora cuentan una vez (R1.8).
- **Vencimiento:** los sellos no vencen.
- **Avisos automáticos:** no se le avisa sola a la alumna cuando completa su tarjeta. El equipo usa el botón de WhatsApp.
- **Puntos o dinero:** no hay puntos por peso gastado.
- **Panel para Balam Logic:** no hay pantalla para activar la tarjeta; se activa con el paso del README.
- **Inglés:** la tarjeta solo está en español.
- **Límite de consultas** para las funciones públicas: hoy tampoco lo tiene `get_my_tickets`. Si hace falta, irá en otro issue para las dos. Mientras, `get_my_loyalty` solo cuenta las citas del celular que se consulta (riesgo en la tabla de arriba).
- **`getBookings` sin paginar** (`services/dataService.ts`): pide todas las citas del negocio en una sola consulta, y PostgREST regresa como máximo 1000 filas. Con más de 1000 citas, Citas y Clientes se quedarían cortos (clientes que no salen en la lista y, por eso, sin sus sellos a la vista). Los sellos no dependen de esto, porque se cuentan en la base. Hoy el negocio con más citas tiene 45. Va en un issue aparte, porque afecta a todo el panel y no solo a la tarjeta.
