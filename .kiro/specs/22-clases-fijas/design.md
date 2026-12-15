# Diseño: clases con horario fijo semanal

Spec: `requirements.md` de esta carpeta. Se construye después de unir #21 (usa `hourOptions`, `HourSelect` y la regla de formato de hora) y #23 (crea `services/classes.ts`, `services/roles.ts` e `isClassBusiness`), en una rama nueva desde main.

## Resumen

Dos tablas nuevas guardan las clases fijas (servicio + día + hora + maestro) y sus fechas canceladas. Una clase con al menos una clase fija deja de usar la cuadrícula de horas libres: la página solo ofrece sus clases fijas, y `create_booking` y el reagendado solo las aceptan.

Lo que se decide en el navegador está en funciones puras de `services/classes.ts`, el módulo que crea #23. Ese módulo no importa nada (solo tipos con `import type`), para que `node:test` con `tsx` lo pueda cargar: `access.ts` y `dataService.ts` llegan a `constants.ts`, que lee `import.meta.env` y truena en las pruebas. La base aplica las reglas de permisos, formato, cruces, límites, el paso de citas al cambiar de maestro y los avisos; eso se prueba con un SQL que se revierte.

Las funciones que ya existen (`create_booking`, `reschedule_booking_core`, `reschedule_my_booking`) se parchan en vivo, como en las secciones 20 y 21 de `schema.sql`: se lee su definición actual con `pg_get_functiondef`, se insertan pasos en anclas que se revisan, y se ejecuta con `create or replace`, sin `drop`. Antes se guarda la definición actual para poder volver atrás. Después de cada parche, el bloque lee otra vez la función y aborta si le falta algo de lo que ya hacía (R6.8).

Todo es solo para negocios de clases: en la base, `businesses.category = 'estudio'`; en el navegador, `isClassBusiness(category)` de `services/classes.ts` (#23). Es la misma regla, y #23 trae la prueba que avisa si deja de coincidir.

## Base de datos

Bloque nuevo al final de `supabase/schema.sql`, entre `-- 22-clases-fijas: inicio` y `-- 22-clases-fijas: fin`, aplicado como migración `clases_fijas_22`. Antes de aplicarlo se guarda `supabase/respaldos/22-antes.sql`, con el `pg_get_functiondef` de las cuatro funciones que se parchan: `create_booking`, `reschedule_booking_core`, `reschedule_my_booking` y `remove_business_admin`.

**Orden en la base compartida con producción:**
1. Tablas, disparadores y políticas. Todavía no cambia nada para nadie, porque no hay clases fijas.
2. Parches de las funciones, en una sola migración.
3. Comprobación en la base: `supabase/pruebas/22-clases-fijas.sql`. Incluye una cita normal de un negocio sin clases fijas, que debe guardarse igual que antes.

Todo esto se aplica **antes de abrir el PR**. La app nueva sale hasta el merge, así que cuando la página pida las clases fijas, las tablas ya existen.

Si algo sale mal, se vuelve atrás corriendo `22-antes.sql`, que regresa las cuatro funciones a su texto anterior. Las tablas nuevas pueden quedarse vacías sin afectar a nadie.

### Tablas

- **`class_times`**
  - `id`, `business_id` (`on delete cascade`) y `service_id` (`on delete cascade`).
  - `professional_id uuid not null`, con `on delete no action` (R6.9). Se revisa al final de la operación, así que borrar un negocio completo (que en cascada borra fichas y clases fijas) funciona.
  - `weekday smallint check (weekday between 0 and 6)`.
  - `time_slot text check (time_slot ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')`.
  - `created_at`.
  - `unique (service_id, weekday, time_slot)`.
  - No tiene `active`: quitar una clase fija es borrar la fila.
- **`class_cancellations`**
  - `id`, `business_id` y `class_time_id` (`on delete cascade`).
  - `class_date date`, `created_at`.
  - `unique (class_time_id, class_date)`.
- Índices en `class_times (business_id, weekday)`, `class_times (professional_id, weekday)` y `class_cancellations (business_id, class_date)`.

### Disparadores

Todos son `security definer`, con `search_path = public` y sin permiso de ejecución para nadie (`revoke all … from public, anon, authenticated`).

**`class_times_guard`**, antes de crear, o al cambiar `service_id`, `professional_id`, `weekday` o `time_slot`. Toma `pg_advisory_xact_lock(hashtext('class_times:' || business_id))` y rechaza en este orden:

| Caso | Código |
|---|---|
| Servicio o maestro de otro negocio; negocio que no es de clases (`category <> 'estudio'`) o plan Básica | `invalid_class` |
| La clase no tiene "Lugares por clase" (`services.capacity` vacío) | `class_needs_capacity` |
| En un `update`, cambian a la vez `professional_id` y (`weekday` o `time_slot`) | `one_change_at_a_time` |
| Ya hay otra fila con el mismo servicio, día y hora (se revisa antes del `unique`, para dar un código propio) | `class_duplicate` |
| Negocio con 2 o más sucursales activas y clase sin sucursal | `class_needs_location` |
| Maestro inactivo, o que no atiende en la sucursal efectiva de la clase (abajo) | `teacher_not_available` |
| Hora + `services.duration_minutes` > 1440 | `class_after_midnight` |
| Se cruza con otra clase fija del mismo maestro ese día | `'class_overlap: ' \|\| <Maestro> \|\| ' ya tiene ' \|\| <clase> \|\| ' ' \|\| es_at(<hora>) \|\| ' ese día.'`, así sale "a las 7:00 a.m." o "a la 1:00 p.m." (R1.6). El texto va dentro del mensaje, porque el panel hoy solo recibe `message` (`services/supabase.ts`) |
| Más de 300 filas en el negocio (al crear) | `too_many_classes` |
| Cambio de maestro con el tope de avisos lleno (R6.10). Si no, anota el aviso en el tope en este mismo paso | `class_changes_limit` |

`class_needs_location` va antes de `teacher_not_available`, para que una clase sin sucursal en un negocio con varias dé su propio mensaje y no "Elige un maestro activo de esa sucursal.".

**Sucursal efectiva de la clase (R1.3, R1.4).** Es `services.location_id`. Si está vacía y el negocio tiene una sola sucursal activa, es esa. Si el negocio no tiene sucursales activas, no hay sucursal (todo el negocio). Si está vacía y el negocio tiene 2 o más sucursales activas, **no existe**. El maestro atiende ahí si `p.location_id is null or p.location_id is not distinct from <sucursal efectiva>`, la misma regla que usa `create_booking` para elegir profesional, así una clase fija que se acepta al guardarse también se puede apartar.

La misma regla se calcula en tres lugares, porque el número de sucursales activas cambia después de capturar (un negocio con una sucursal agrega la segunda, y una clase sin sucursal se quedaría en las dos):
- al guardar, en `class_times_guard` (`class_needs_location`);
- al apartar y reagendar, en el paso 3 de `create_booking` (`not_a_class_time` si no existe o si es otra que la pedida);
- en el navegador, con `classLocationOf` (`services/classes.ts`): la página no ofrece la clase y el panel la marca "Necesita sucursal".

**`services_keep_class_capacity`**, antes de cambiar `services.capacity`: toma el mismo candado `class_times:<negocio>` y, si queda vacío y el servicio tiene clases fijas, rechaza con `class_keeps_capacity` (R1.2). Con el candado, vaciar los lugares y agregar la primera clase fija no pueden pasar al mismo tiempo.

**`class_times_after_change`**, después de cambiar una fila:

- Si cambió `professional_id` (el día y la hora no cambian: R1.8), pasa al nuevo maestro las citas de esa clase fija: `bookings` del mismo `business_id` que traen ese servicio, con `extract(dow from booking_date) = weekday`, `time_slot` igual, y fecha futura, o de hoy con `time_slot` mayor a la hora actual, en hora de Ciudad de México. Después llama a `send_telegram(business, class_teacher_change_notice(clase, weekday, time_slot, n), array[nuevo], true)`. El aviso ya quedó anotado en el tope por `class_times_guard` (R2.1, R6.10).
  - `bookings` no tiene columna `service_id`: el servicio va en el jsonb `services`. Se busca con `b.services @> jsonb_build_array(jsonb_build_object('id', <service_id>))`, igual que el ciclo "Cupo por clase" de `create_booking`.
  - Las citas viejas que juntan la clase con otro servicio (de antes de las clases fijas; ya no se pueden crear por `class_alone`) también entran: la cita tiene un solo maestro, así que pasa completa y cuenta en N. Esas mismas citas cuentan para el cupo (R5.2), salen en las listas de R2 y llevan la marca de R4.4. En el navegador se usa la misma regla: la cita trae ese servicio entre los suyos (`serviceIds`).
- Si cambió `weekday`, borra las fechas canceladas próximas de esa fila (R2.5): `class_date` mayor a hoy, o igual a hoy con `old.time_slot` mayor a la hora actual, en hora de Ciudad de México (la misma regla de "próxima" que R2.1). Las pasadas, y la de hoy cuya hora ya llegó, se quedan. Este borrado corre con `pg_trigger_depth() > 1`, así que `class_cancellations_before_delete` no le aplica R4.8 ni el tope, y `class_cancellations_after_delete` no manda aviso; por eso el filtro de "próxima" va aquí, en el propio `delete`.
- Si solo cambió `time_slot` (el mismo día), no toca las fechas canceladas: siguen canceladas con la hora nueva (R2.8). El panel lo avisa antes de guardar.
- Antes de construir, se comprueba qué disparadores existentes de `bookings` corren con ese `update` (avisos de reagendado y otros), para que no manden avisos de más. El resultado se anota en el PR.

**`class_cancellations_guard`**, antes de crear. Primero lee la fila de `class_times` con `for update`, y después toma el candado `class_times:<negocio>`. Es el mismo orden que un cambio de maestro (primero la fila, luego el candado), así no se bloquean entre sí. Rechaza:

| Caso | Código |
|---|---|
| La clase fija es de otro negocio | `invalid_class` |
| Ya hay una cancelación de esa clase fija en esa fecha (se revisa antes del `unique`, para dar un código propio y no gastar el tope) | `class_already_cancelled` (R4.7) |
| Fecha antes de hoy en Ciudad de México; hoy con `time_slot` que ya llegó; o `extract(dow from class_date) <> weekday` | `invalid_cancel_date` |
| Más de 500 fechas próximas en el negocio | `too_many_cancellations` |
| Tope de avisos lleno (R6.10). Si no, anota el aviso en el tope en este mismo paso | `class_changes_limit` |

El `for update` choca con el `for share` de `create_booking`. Pero `create_booking` revisa la cancelación **en dos pasos** (ver abajo): primero bloquea la fila de `class_times` con `for share`, y luego, en otra consulta, revisa la cancelación. Si lo hiciera en una sola consulta, en READ COMMITTED el `not exists` sobre `class_cancellations` se evaluaría con la foto del inicio de la consulta: al soltarse el candado de la fila, Postgres solo vuelve a leer la fila bloqueada (`class_times`), no la otra tabla, y la cita entraría en una fecha recién cancelada. En dos pasos, la segunda consulta toma una foto nueva después de la espera. Así una cita que entra al mismo tiempo, o queda antes y se cuenta en el aviso, o espera y ve la fecha cancelada.

**`class_cancellations_after_insert`** cuenta las citas de esa clase fija esa fecha y llama a `send_telegram(business, class_cancel_notice(...), array[maestro], false)`, que llega a los chats de todo el negocio y a los del maestro.

**`class_cancellations_after_delete`** manda el aviso de R4.5 solo si se cumplen todas:
- `pg_trigger_depth() = 1`, o sea, el borrado lo hizo una persona y no un `on delete cascade` ni `class_times_after_change`;
- la fila de `class_times` sigue existiendo y `extract(dow from class_date) = weekday`;
- la fecha no ha pasado.

**`class_cancellations_before_delete`**, antes de borrar, solo con `pg_trigger_depth() = 1` (no bloquea cascadas ni el borrado de R2.5): toma la fila y el candado en el mismo orden y rechaza, en este orden:
- fecha antes de hoy en Ciudad de México, o hoy con `time_slot` que ya llegó: `invalid_restore_date` (R4.8). Va antes del tope, así no lo gasta;
- tope lleno: `class_changes_limit`. Si no, anota el aviso.

**Tope de avisos (R6.10).** Tabla `class_notices (id, business_id, created_at)`, sin datos de clientes, con RLS y sin políticas ni permisos para nadie: solo la usan las funciones.
- La revisión y la anotación van **juntas en el disparador *before***, con el candado `class_times:<negocio>`: `class_times_guard` (cambio de maestro), `class_cancellations_guard` y `class_cancellations_before_delete`.
- Así, en una petición con muchas filas, cada fila ya ve las anteriores, y la fila 31 rechaza toda la petición.
- Los disparadores *after* solo mandan el aviso.
- Cada anotación borra las filas de ese negocio de más de un día.
- `class_notices_left(business)` da `30 − avisos de los últimos 10 minutos` y no tiene permiso para nadie (`revoke all … from public, anon, authenticated`, sin `grant`): solo la llaman los disparadores. Los asesores marcarán esta tabla como "RLS sin políticas" (INFO), igual que las 4 que ya hay; se anota en el PR.

**Textos.** Son funciones SQL (`set search_path = public`, con `revoke all … from public, anon, authenticated` y sin `grant`: solo las llaman los disparadores), sin nombres ni celulares (R6.6):
- `es_time(slot)` → "7:00 a.m.";
- `es_at(slot)` → "a las 7:00 a.m.", o "a la 1:30 p.m." si la hora es la 1;
- `es_weekday_plural(dow)` → "los lunes", "los sábados", "los domingos";
- `es_date(fecha)` → "lunes 22 de diciembre";
- `class_teacher_change_notice(clase, dow, slot, n)` (R2.1), `class_cancel_notice(clase, fecha, slot, n)` (R4.3) y `class_restore_notice(clase, fecha, slot)` (R4.5).

`format_slot_es` no se usa, porque junta fecha y hora con mayúscula.

### Permisos

- `can_edit_class(business, service, professional)` (`security definer`, `stable`, `search_path` fijo; `revoke all … from public, anon, authenticated` y después `grant execute … to authenticated`, porque las políticas la llaman con la sesión de quien edita). Da verdadero si se cumple una de estas:
  - `my_admin_role(business) in ('owner','manager','reception')`;
  - o `my_admin_role(business) = 'teacher'`, con `professional = my_professional(business)` y el servicio con `professional_id = my_professional(business)`.
- RLS de `class_times`:
  - `select` a `anon` y `authenticated`, `using (true)`.
  - `insert`, `with check (can_edit_class(business_id, service_id, professional_id))`.
  - `update`, con `using` y `with check` sobre la fila de antes y la de después.
  - `delete`, con `using`.
- RLS de `class_cancellations`:
  - `select` a todos.
  - `insert` y `delete`, si `can_edit_class` da verdadero para la fila de `class_times` que le toca (con `exists`), y la cancelación es del mismo negocio.
- Antes de los `grant`, `revoke all on class_times, class_cancellations from anon, authenticated`. Después:
  - `select` a `anon` y `authenticated`;
  - `insert` y `delete` a `authenticated`;
  - `update (weekday, time_slot, professional_id)` de `class_times` a `authenticated`.

### Parches a funciones que ya existen

Se usan anclas que se cuentan: si un ancla no está exactamente una vez, se aborta con "create_booking cambió: revisar el parche de la sección 22". El parche no se repite si ya se aplicó.

**`create_booking`** recibe un paso nuevo **antes** de las revisiones de profesional (`professional_required` e `invalid_professional`). Si algún servicio elegido tiene clases fijas:

1. Si hay más de un servicio: `class_alone`.
2. **Primer paso: bloquear la fila.** `select … from class_times where business_id = p_business and service_id = <servicio> and weekday = extract(dow from p_date) and time_slot = p_time_slot for share`, sin más condiciones. Si no hay fila: `not_a_class_time`. Con el `for share`, un cambio de maestro o una cancelación al mismo tiempo espera a esta cita, o esta cita espera a que terminen. Si esperó, Postgres le regresa la fila ya cambiada (con el maestro nuevo), o ninguna si se borró.
3. **Segundo paso, en otra consulta:** revisa que no haya cancelación de esa fila en `p_date`, que su maestro siga activo y atienda en la sucursal efectiva, y que `services.capacity` esté lleno. También calcula la sucursal efectiva con la regla de arriba (con `v_nloc`, que `create_booking` ya cuenta antes) y la compara con `v_location`, la sucursal de la cita: si no existe (2 o más sucursales activas y clase sin sucursal) o si `v_location is distinct from <sucursal efectiva>`, rechaza (R1.4). Si algo falla: `not_a_class_time`. Va en una consulta aparte porque cada consulta de PL/pgSQL toma una foto nueva en READ COMMITTED: si el paso 2 esperó una cancelación, esta consulta ya la ve (ver `class_cancellations_guard`).
4. Si `p_date` es hoy en Ciudad de México y la hora de `p_time_slot` ya llegó (minutos de la clase ≤ minutos de ahora): `past_time` (R5.12). Hoy `create_booking` solo rechaza fechas pasadas (`past_date`), `reschedule_booking_core` ya tiene `past_time` y `reschedule_my_booking` no; como los dos reagendados llaman a `create_booking`, este paso los cubre a los tres.
5. Pone `p_professional` con su maestro, ignorando el del pedido (R6.3), y marca `v_clase_fija`.
6. Con `v_clase_fija` se saltan la regla de la sección 20 (maestro de la clase) y las revisiones de horario general, horario del maestro, descanso y día libre (R5.6). Todas están antes del bloque `-- Límite de citas próximas por celular`.
7. **Cupo de la clase fija (R5.2).** Va **después** del bloque del celular y de los candados `bookings:` y `pro:`, igual que hoy el cupo. El ciclo `-- Cupo por clase` filtra por maestro (`case when v_pro.id is not null then b.professional_id = v_pro.id …`), y en una clase fija `v_pro` es su maestro, así que contaría solo las citas de ese maestro. Por eso el ciclo se envuelve en un salto, y en su lugar, con `v_clase_fija`, se cuentan las citas del negocio con ese servicio (`b.services @> jsonb_build_array(jsonb_build_object('id', <servicio>))`), esa fecha y ese `time_slot`, **sin filtrar por maestro**; si llegan a `services.capacity`: `slot_taken`. El candado `bookings:<negocio>:<fecha>:<sucursal>` **no basta**: es por sucursal, y el conteo de la clase no filtra por sucursal: si la clase cambió de sucursal, o si el número de sucursales activas cambió mientras entraban dos citas, dos citas de sucursales distintas no se esperarían entre sí y se podrían quedar con el último lugar. Por eso, antes de contar, se toma además `pg_advisory_xact_lock(hashtext('class:' || <servicio> || ':' || p_date || ':' || p_time_slot))`, siempre después de `bookings:` y de `pro:` (el mismo orden en toda cita, así no se bloquean entre sí). Con él, dos citas de la misma clase, fecha y hora se forman una tras otra aunque vengan de sucursales distintas. Las citas viejas que juntan la clase con otro servicio también cuentan.
8. **El cupo general no necesita salto.** Con `class_alone` la cita trae un solo servicio, y con `class_needs_capacity`, `services_keep_class_capacity` y el paso 3 ese servicio tiene lugares, así que `v_with_cap = v_found` y la condición `v_with_cap < v_found` ya lo deja fuera.

El paso nuevo va **antes** de las revisiones de profesional, porque la página manda `p_professional = null` en clases fijas y `professional_required` la rechazaría. El freno `rate_limited` va antes del paso y queda igual. El candado `phone:` y `too_many_bookings` van en el bloque `-- Límite de citas próximas por celular`, que no se salta ni se toca. Cada salto se escribe como `if not v_clase_fija then -- 22: salto` … `end if; -- 22: fin del salto`. **Ningún salto queda abierto a través del bloque del celular:** los de horarios se abren y se cierran antes de él, y el del ciclo "Cupo por clase" se abre y se cierra después.

Si la cita **no** es de clase fija y trae maestro, se agrega una revisión: se rechaza con `slot_taken` si se cruza con una clase fija de ese maestro esa fecha que no esté cancelada (R5.7).

Todo lo demás queda igual (R6.8):
- la copia de `'professionalId'` y `'whatsapp'`;
- el límite por celular, el deslinde, el candado y los avisos;
- no se da ningún `grant execute` nuevo.

**`reschedule_booking_core` y `reschedule_my_booking`** reciben el mismo paso para la cita nueva (R5.9):
- con clase fija, el maestro sale de `class_times` en vez de `coalesce(p_professional, old)`, leído en los mismos dos pasos que en `create_booking` (primero `for share` de la fila por negocio, servicio, día y hora; luego, en otra consulta, la cancelación, el maestro activo, los lugares y la sucursal efectiva); el maestro de la cita vieja puede estar oculto (R5.9);
- `past_time` de una clase fija de hoy que ya empezó sale del paso 4 de `create_booking`, al que llaman los dos (R5.12). En `reschedule_booking_core` su propio `past_time` ya lo rechaza antes;
- el aviso de Telegram va a `array[v_old.professional_id, v_nuevo]`, y la línea "🧑 Con …" usa el maestro de la cita nueva;
- **no** cambia lo que regresan: la página lee el maestro nuevo con `get_my_tickets`, que ya lo da (`professional_id` y `professional_name`), igual que hoy lee el folio después de reservar.

Reagendar y cambiar de maestro al mismo tiempo pueden pedir los mismos dos candados en orden contrario. Postgres cancela uno con "deadlock detected" y no guarda nada; `classErrorMessage` lo traduce a "Alguien cambió esta clase al mismo tiempo. Intenta de nuevo.".

**`remove_business_admin`** se parcha para no borrar la ficha si tiene clases fijas, igual que ya no la borra si tiene citas (R6.9). En `AdminAccess.tsx` la casilla sigue diciendo "Borrar también su ficha de Equipo (<Nombre>)." como hoy; solo cambia la línea chica de abajo. En negocios de clases dice "Si ya tuvo citas o tiene clases fijas, la ficha se queda para no perder su historial ni sus clases; puedes ocultarla en Equipo."; en los demás queda igual: "Si ya tuvo citas, la ficha se queda para no perder su historial; puedes ocultarla en Equipo.".

**Comprobación después de cada parche.** El bloque vuelve a leer la función con `pg_get_functiondef` y aborta si le falta algo de lo que ya hacía:
- en `create_booking`:
  - siguen `rate_limited`, `slot_taken`, `''whatsapp'', s.whatsapp`, `''professionalId'', s.professional_id`, la regla `invalid_professional` de la sección 20 y el paso nuevo;
  - el texto desde `-- Límite de citas próximas por celular` hasta `raise exception 'too_many_bookings'` está una sola vez y es idéntico al de la definición de antes;
  - hay tantos `-- 22: salto` como `-- 22: fin del salto`, y ningún salto queda abierto a través del bloque del celular: al llegar a su inicio están todos cerrados, y los que se abren después se cierran después de su fin;
  - el ciclo `-- Cupo por clase` está dentro de un salto, y el conteo de la clase fija va después de los candados `bookings:` y `class:`;
  - la consulta `for share` de `class_times` filtra por `business_id = p_business`;
- en reagendar: `array[v_old.professional_id`.

También compara `has_function_privilege` para `anon` y `authenticated` en `public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)` antes y después del parche, y aborta si cambió (R6.8). No es una regla absoluta porque, en un proyecto nuevo, `schema.sql` corre de principio a fin y la sección de reservas da el permiso (`grant execute … to anon, authenticated`); el `revoke` de la sección 13 (CAPTCHA) está **comentado** y se corre a mano al activar el CAPTCHA. En esta base ya se corrió: hoy los dos dan falso.

**Borrar una ficha de Equipo con clases fijas.** El `on delete no action` queda como red de seguridad: la única forma de borrar una ficha es `remove_business_admin`, que ya no la borra si tiene clases fijas.

## Navegador

### Lógica pura (`services/classes.ts`)

- `weekdayOf(dateKey)`: lee "AAAA-MM-DD" como fecha local, igual que `fromKey` de `AdminReschedule.tsx`, y no con `new Date(texto)`, que es UTC.
- `hasFixedTimes(serviceId, classTimes)`.
- `classLocationOf(service, activeLocationIds)` → `{ ok: true, locationId }` (con `locationId` nulo si es de todo el negocio) o `{ ok: false }` si la clase se queda sin sucursal: la regla de la sucursal efectiva, igual que en la base (R1.4).
- `classSlotsFor(serviceId, dateKey, classTimes, cancellations, activeProIds, todayKey, nowMinutes, classLocation, selectedLocationId)`: las horas de ese día con su maestro, sin canceladas ni de maestros ocultos, en orden (R5.1, R5.4, R6.9). Con `classLocation` en `{ ok: false }`, o con una sucursal efectiva distinta de `selectedLocationId`, no da ninguna hora (R1.4): `visibleServices` de `BookingPage.tsx` deja pasar los servicios sin sucursal a todas las sucursales. Si `dateKey` es `todayKey`, quita las de hora ≤ `nowMinutes` (R5.12): hoy la página quita las horas pasadas dentro del camino de la cuadrícula (`BookingPage.tsx`, después de juntar los horarios), que la clase fija ya no usa. `todayKey` y `nowMinutes` salen de `mexicoNow(new Date())`.
- `mexicoNow(date)` → `{ todayKey, nowMinutes }` en hora de Ciudad de México, con `Intl.DateTimeFormat` y `timeZone: 'America/Mexico_City'` (no importa nada). Hoy no hay ningún ayudante así en `services/`. Lo usan `classSlotsFor` y `cancelDateError`, para que la página, el panel y la base digan lo mismo aunque el celular de la alumna tenga otra zona.
- `classTimesFromForm(form)`: una fila por día elegido (R1.2). Sin días regresa `{ error: 'Elige al menos un día.' }` y no se llama a la base (R1.9).
- `classEndsAfterMidnight(time, duration)` (R1.7) y `fixedClassOverlap(nueva, classTimes, services, professionals)` (R1.6). Avisan antes de guardar; la base lo vuelve a revisar.
- `cancelDateError(dateKey, classTime, todayKey, nowMinutes)` (R4.2): con los minutos de ahora, para "hoy, pero la clase ya pasó".
- `bookingsOfClassTime(bookings, classTime, fromKey, dateKey?)` (R2.1, R2.2, R4.4) y `bookingsOutsideClassTimes(bookings, serviceId, classTimes, fromKey)` (R2.3).
- `isCancelledClassBooking(booking, classTimes, cancellations)`: la marca de R4.4.
- `teacherBusyWithClass(proId, dateKey, start, minutes, classTimes, services, cancellations)` (R5.7).
- `classErrorMessage(message)`: lee el código propio al inicio del mensaje de la base y da su texto en español. Cubre `class_duplicate`, `class_overlap: …`, `class_needs_capacity`, `class_keeps_capacity`, `class_needs_location`, `teacher_not_available`, `class_after_midnight`, `one_change_at_a_time`, `invalid_cancel_date`, `class_already_cancelled` ("Esa fecha ya estaba cancelada.", R4.7), `invalid_restore_date` ("Esa clase ya pasó: no se puede reactivar.", R4.8), `not_a_class_time`, `past_time` (los dos con "Esa hora ya no está disponible. Elige otra.", R5.10, R5.12), `class_alone`, `invalid_class` ("No se pudo guardar: la clase o el maestro no son de este negocio, o tu plan no incluye clases fijas. Recarga la página.", R6.5), `too_many_classes` ("Llegaste al límite de 300 clases fijas: quita alguna antes de agregar otra.", R6.7), `too_many_cancellations` ("Llegaste al límite de 500 fechas canceladas: reactiva alguna antes de cancelar otra.", R6.7), `class_changes_limit` y "deadlock detected". También los rechazos por permisos (R3.4), con "No tienes permiso para cambiar esta clase, o alguien ya la cambió. Recarga la página.":
  - en altas (`insert` de clase fija o de fecha cancelada), el error de RLS de PostgREST (`new row violates row-level security policy`, código 42501);
  - en cambios y bajas, `not_saved`, que lanza `mutate` de `services/dataService.ts` cuando el `PATCH` o el `DELETE` no tocó ninguna fila (la RLS la escondió, o alguien ya la quitó).
- `esTime`, `esAt`, `esWeekdayPlural` y `esDate`: los mismos textos que las funciones SQL, para los avisos que el panel arma antes de guardar (R1.6) y las horas de la página.
- `canAddService(selected, candidate, classTimes)` → `{ ok, message }`: la regla de R5.5 para `toggleService`.
- `bookingsOverlappingTeacherClass(bookings, classTime, services, fromKey)` (R2.6): se llama con la clase fija como quedaría al guardar, así sirve al crear, al cambiar el día o la hora y al cambiar el maestro.
- `teacherCanEditClass(myProId, classTime, service)`: verdadero si la clase fija y su servicio tienen su nombre, la misma regla que `can_edit_class` (R3.2). Con falso, "Mi horario" la muestra sin botones (R3.4).
- `fixedClassesNotice(kind, name, classTimes, bookings, todayKey)`, con `kind` "servicio" o "maestro": el texto de R2.7 con sus cuentas, o `null` si no tiene clases fijas.
- `isClassBusiness` ya está en este módulo (#23).
- `sortClassTimes`: de lunes a domingo, y por hora.
- En `services/roles.ts` (módulo sin imports de #23): `canSeeClassesTab(role, plan, classBusiness)` (R1.1).

### Datos (`types.ts` y `services/dataService.ts`)

- Tipos `ClassTime` y `ClassCancellation`.
- Funciones:
  - `getClassTimes` y `getClassCancellations(businessId, fromKey)`. La página pide las fechas canceladas desde hoy; el panel, desde hace 60 días, para que la marca de R4.4 salga también en las citas pasadas recientes (en sus listas de "próximas", R3.1 y R4.6, filtra con la regla de "próxima"). En modo demo regresan `[]`. La página y el panel **solo las piden si `isClassBusiness`**, así una falla no afecta a los negocios que no son de clases (R5.8). En un negocio de clases, si cualquiera de las dos falla, la página pone `setLoadError(true)`, igual que con las otras cargas de `initData`, y no regresa a la cuadrícula de horas (R5.13);
  - `saveClassTimes(filas)`: un solo `insert` con todas las filas, todo o nada (R1.2);
  - `updateClassTime`, `deleteClassTime`, `cancelClassDate` y `restoreClassDate`.
- Los errores se traducen con `classErrorMessage`.

### Pantallas

- **`pages/admin/AdminClasses.tsx`** (nuevo):
  - la lista por día;
  - el formulario, con `HourSelect` y casillas de días;
  - cambiar y quitar, con las listas y avisos de R2: la lista de R2.1 (las citas que pasaron, cada una con su botón de WhatsApp) después de cambiar el maestro; la de R2.6 al crear, al cambiar el día o la hora y al cambiar el maestro; y el aviso de R2.8 ("Las fechas canceladas siguen canceladas con la hora nueva.") antes de guardar un cambio de solo hora, si tiene fechas canceladas próximas;
  - cancelar y reactivar fechas, con su lista y marcas (R4);
  - "Maestro oculto" en las clases fijas cuyo maestro no está activo (R6.9), y "Necesita sucursal" en las que `classLocationOf` da `{ ok: false }` (R1.4);
  - sin clases fijas, el texto de R1.10 (pestaña "Clases") o de R3.5 ("Mi horario");
  - en "Mi horario", las clases fijas que no pasan `teacherCanEditClass` se ven sin botones (R3.4);
  - al guardar sin días, el error de `classTimesFromForm` (R1.9).

  Se muestra como pestaña "Clases" (`canSeeClassesTab`), y dentro de "Mi horario" filtrada al Maestro, solo si `isClassBusiness` (R3.1).
- **`AdminDashboard.tsx`:**
  - la marca "Clase cancelada este día" en Citas (R4.4);
  - en Servicios, `class_keeps_capacity` se traduce con `classErrorMessage` en vez de "No se pudo guardar el servicio." (R1.2);
  - en la ventana "Eliminar servicio", debajo de "¿Seguro que quieres eliminar «…»?", el aviso de `fixedClassesNotice('servicio', …)` (R2.7). El borrado en cascada quita las clases fijas y sus fechas canceladas sin aviso de Telegram (R4.5); las citas se quedan.
- **`AdminProfessionals.tsx`:** recibe las clases fijas del negocio. Hoy "Ocultar al reservar" (`toggleActive`) no pregunta nada; si la ficha tiene clases fijas, antes muestra una ventana con el aviso de `fixedClassesNotice('maestro', …)` y los botones "Cancelar" y "Ocultar" (R2.7). Sin clases fijas, y al volver a mostrarla, queda igual que hoy.
- **`AdminReminders.tsx`:** en las citas de una fecha cancelada, la marca, sin "Recordar" ni "Mandar otra vez", y fuera de la cuenta de `pending` (R4.4).
- **`AdminAccess.tsx`:**
  - la línea chica de la casilla, en negocios de clases (ver `remove_business_admin`); la casilla en sí no cambia;
  - recibe las clases fijas del negocio. Después de quitar un Maestro con "borrar ficha", si su ficha tiene clases fijas, muestra el mensaje de R6.9 en vez de "<correo> ya no tiene acceso.".
- **`BookingPage.tsx`:**
  - con clase fija, los horarios salen de `classSlotsFor` más `freeSpots`, que cuenta solo ese servicio a esa hora, sin importar el maestro (R5.2);
  - no se pregunta con quién; cada hora dice su maestro; la tarjeta del servicio dice "Horario fijo" en vez de "Con <maestro de la clase>", y `classTeacher` no se usa para clases fijas (R5.3);
  - en la tira de fechas, "Sin clase" en los días sin clase fija (R5.1). En una clase fija no se usa `isDayOff`: un día de descanso del negocio o del maestro con clase fija se ofrece normal y no dice "El negocio está cerrado este día." ni "<Maestro> no atiende este día." (R5.6);
  - `classSlotsFor` recibe la fecha de hoy y los minutos de ahora, en hora de Ciudad de México (R5.12), y la sucursal de la clase (`classLocationOf`) y la elegida (R1.4);
  - si en un negocio de clases falla `getClassTimes` o `getClassCancellations`, `initData` pone `setLoadError(true)` y se ve el error de carga de siempre con "Reintentar" (R5.13);
  - `toggleService` usa `canAddService` y muestra su aviso (R5.5);
  - en servicios de cita libre se quitan las horas en que `teacherBusyWithClass` (R5.7);
  - al reagendar, solo clases fijas de la misma clase, y el boleto y el WhatsApp usan el maestro que regresa `get_my_tickets` después de reagendar (R5.9);
  - al reagendar una clase fija, no se bloquea si el maestro de la cita está oculto, y el paso de hora no dice "Con <maestro anterior>": cada hora dice su maestro (R5.9);
  - al apartar, el boleto toma el maestro que regresa `createBooking`. Hoy regresa solo `{ id, folio }`; se le agregan `professionalId` y `professionalName`, que salen de la cita guardada en `getMyBookings`, que ya llama después de guardar (R5.11);
  - con `not_a_class_time`, `past_time`, `teacher_not_available` o `invalid_professional` en una clase fija: vuelve a cargar las clases fijas, regresa al paso de hora y muestra el aviso de R5.10. No va al paso 'pro', que en clases fijas no existe.
- **`AdminReschedule.tsx`:** lo mismo que el reagendado de la página.
  - En una clase fija se esconde el selector "Con quién", cada hora muestra su maestro, y `done.professionalId` sale de la clase fija elegida.
  - En una cita libre se quitan las horas que se cruzan con una clase fija de su maestro (`teacherBusyWithClass`, R5.7).
  - Con `not_a_class_time` o `past_time`, vuelve a cargar las clases fijas, regresa a elegir hora y muestra el aviso de R5.10. Las horas de hoy que ya llegaron no se ofrecen (`classSlotsFor` con los minutos de ahora, R5.12), ni las de una clase sin sucursal o de otra sucursal (`classLocationOf`, R1.4).
- El texto de la página va solo en español: la página de reservas no tiene inglés.

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1 | `canSeeClassesTab` y la pestaña | `tests/clases.test.ts` y `tests/clases-pantallas.test.ts` |
| R1.2 | `classTimesFromForm` + `saveClassTimes` en un solo `insert`; `class_needs_capacity`; `services_keep_class_capacity` con candado y `class_keeps_capacity`, con su mensaje en Servicios | `tests/clases.test.ts`; `tests/clases-pantallas.test.ts`; SQL (un día repetido hace fallar todo el `insert`; clase sin lugares; vaciar lugares con clases fijas; cita en clase fija sin lugares: `not_a_class_time`) |
| R1.3, R1.4, R1.7 | `class_times_guard`, sucursal efectiva (al guardar, en el paso 3 de `create_booking` y en `classLocationOf`), candado `class:` y `classEndsAfterMidnight` | SQL (incluye positivos: negocio con una sola sucursal y clase sin sucursal, con maestro de esa sucursal y con maestro sin sucursal; negocio sin sucursales con maestro sin sucursal; los dos se guardan y se pueden apartar. Y negativos: el negocio agrega su segunda sucursal y la clase sin sucursal da `not_a_class_time` en las dos; clase de la sucursal A pedida en la B da `not_a_class_time`); `tests/clases.test.ts` (`classLocationOf` y `classSlotsFor` sin horas en esos casos) y `tests/clases-pantallas.test.ts` ("Necesita sucursal") |
| R1.5 | `class_duplicate` y `classErrorMessage` | SQL y `tests/clases.test.ts` |
| R1.6 | `fixedClassOverlap` y `class_times_guard` con `es_at` | `tests/clases.test.ts` y SQL (texto exacto "… a las 7:00 a.m. ese día." y "… a la 1:00 p.m. ese día.") |
| R1.8 | El mismo disparador al cambiar, y `one_change_at_a_time` | SQL |
| R1.9 | `classTimesFromForm` sin días | `tests/clases.test.ts` y `tests/clases-pantallas.test.ts` |
| R1.10, R3.5 | Textos de lista vacía en `AdminClasses` | `tests/clases-pantallas.test.ts` |
| R2.1 | `class_times_after_change` (con `services @>`), `class_teacher_change_notice` y `bookingsOfClassTime` | SQL con dos clases fijas del mismo servicio: solo pasan las de la que cambió, no las de hoy que ya pasaron; una cita vieja que junta la clase con otro servicio también pasa y cuenta. Textos exactos con 0, 1 y 3, en sábado y a la 1:00. Y `tests/clases.test.ts` |
| R2.2, R2.3, R2.4, R2.6 | `bookingsOfClassTime`, `bookingsOutsideClassTimes`, `bookingsOverlappingTeacherClass` (también al cambiar el día o la hora) y aviso en `AdminClasses` | `tests/clases.test.ts` y `tests/clases-pantallas.test.ts` |
| R2.5 | `class_times_after_change`, con la regla de "próxima" en el propio `delete` | SQL: al cambiar el día se quitan las futuras y la de hoy cuya hora no llega; la de ayer y la de hoy cuya hora ya llegó se quedan |
| R2.8 | `class_times_after_change` no toca las fechas canceladas si solo cambia la hora; aviso en `AdminClasses` | SQL (al cambiar solo la hora, las fechas canceladas siguen) y `tests/clases-pantallas.test.ts` (el texto del aviso) |
| R2.7 | `fixedClassesNotice` en "Eliminar servicio" y antes de "Ocultar al reservar" | `tests/clases.test.ts` (textos con 0, 1 y 3) y `tests/clases-pantallas.test.ts` |
| R3.1 | Filtro del Maestro en "Mi horario", solo con `isClassBusiness` | `tests/clases-pantallas.test.ts` |
| R3.2, R3.3, R6.4 | `can_edit_class` y RLS | SQL con sesiones simuladas: Dueño, Recepción, Maestro dueño, Maestro ajeno y admin de otro negocio, con casos positivos y negativos |
| R3.4 | `teacherCanEditClass` y `classErrorMessage` (error de RLS y `not_saved`) | `tests/clases.test.ts` y `tests/clases-pantallas.test.ts` |
| R4.1, R4.2 | `class_cancellations_guard` y `cancelDateError` | SQL y `tests/clases.test.ts`: hoy antes de la hora sí; hoy después de la hora no; ayer no; otro día no |
| R4.3, R4.5 | `class_cancel_notice`, `class_restore_notice` y disparadores | SQL: textos exactos con 0, 1 y 3, en sábado, domingo y a la 1:00, sin nombres. Con un chat de prueba, se cuentan las filas de `net.http_request_queue` dentro del bloque que se revierte: reactivar a mano manda 1; cambiar el día, quitar la clase fija y borrar el servicio mandan 0 |
| R4.4, R4.6 | `isCancelledClassBooking`, marcas, y en Recordatorios sin botones ni cuenta; el panel pide las fechas canceladas desde hace 60 días | `tests/clases.test.ts` (una cita de hace 10 días con su fecha cancelada lleva la marca) y `tests/clases-pantallas.test.ts` (el panel llama a `getClassCancellations` con hoy menos 60 días) |
| R4.7 | `class_already_cancelled` en `class_cancellations_guard` | SQL (la segunda cancelación se rechaza, no manda aviso ni gasta el tope) y `tests/clases.test.ts` |
| R4.8 | `invalid_restore_date` en `class_cancellations_before_delete`, antes del tope | SQL (reactivar ayer y hoy ya empezada se rechaza; el tope queda igual) y `tests/clases.test.ts` |
| R5.1, R5.3, R5.4 | `classSlotsFor` y `weekdayOf` | `tests/clases.test.ts` (incluye 0 = domingo y la fecha local) |
| R5.2 | Conteo propio después del candado `bookings:`, con el ciclo "Cupo por clase" dentro de un salto | SQL: la misma clase fija, con capacidad 2, una cita con el maestro A y otra con el B a la misma hora y fecha; la tercera da `slot_taken`. Y `tests/clases-base.test.ts` (el ciclo está dentro de un salto y el conteo va después de `bookings:`) |
| R5.5, R6.2 | `canAddService` y `class_alone` | `tests/clases.test.ts` y SQL |
| R5.6 | Salto de horarios en `create_booking`; en la página no se usa `isDayOff` en clases fijas | SQL (clase a las 7:00 con negocio que abre a las 9:00, y clase en día de descanso); `tests/clases-pantallas.test.ts` (no sale "El negocio está cerrado este día." en una clase fija) |
| R5.7 | `teacherBusyWithClass` y la revisión en `create_booking` | `tests/clases.test.ts` y SQL |
| R5.8 | Sin clases fijas, el camino de siempre; solo se piden con `isClassBusiness` | Pruebas actuales sin cambios; SQL: un servicio normal se aparta igual; `tests/clases-pantallas.test.ts` (la petición está dentro de `isClassBusiness`) |
| R5.9 | Parche de reagendado y maestro que regresa | SQL: el aviso nombra al maestro nuevo (con `net.http_request_queue` y un chat de maestro de prueba); reagendar desde un maestro oculto. `tests/clases-pantallas.test.ts`: `BookingPage` no bloquea por maestro oculto en clases fijas y `AdminReschedule` esconde "Con quién" |
| R5.10, R5.11 | Recarga en errores de clase fija; boleto con `getMyBookings` | `tests/clases-pantallas.test.ts` |
| R5.13 | `setLoadError(true)` si falla la carga de clases fijas en un negocio de clases | `tests/clases-pantallas.test.ts` (la carga de clases fijas está dentro del `try` de `initData` que llama a `setLoadError`) |
| R5.12 | `classSlotsFor` con `mexicoNow`; `past_time` en el paso de clase fija de `create_booking` | `tests/clases.test.ts` (hoy antes de la hora sí, a la hora y después no, otro día sí); SQL: apartar, `reschedule_my_booking` y `reschedule_booking_core` a una clase fija de hoy que ya empezó dan `past_time` |
| R6.1, R6.3 | Paso nuevo de `create_booking`, en dos pasos (`for share` de la fila y luego otra consulta) | SQL: clase con maestro A por defecto y clase fija del miércoles con B, con `p_professional` = A y con `p_professional` = null. `tests/clases-base.test.ts`: el `for share` va en una consulta sin `class_cancellations` y filtra por `business_id = p_business`, y la revisión de la cancelación va en otra consulta después |
| Solo negocios de clases | `invalid_class` con `category <> 'estudio'`; `isClassBusiness` en la pestaña | SQL (clase fija en `demo-barberia`: rechazada) y `tests/clases.test.ts` |
| R6.5, R6.7 | `check`, disparadores y candado; textos de `invalid_class`, `too_many_classes` y `too_many_cancellations` en `classErrorMessage` | SQL (incluye una clase fija en `demo-pole-basica`, plan Básica: `invalid_class`; la clase fija 301 y la fecha cancelada próxima 501 se rechazan) y `tests/clases.test.ts` (los tres textos) |
| R6.6 | Tablas sin columnas de clientes; aviso sin nombres | `tests/clases-base.test.ts` y SQL |
| R6.8 | Anclas, comprobación después de cada parche y respaldo | `tests/clases-base.test.ts` (el bloque trae las comprobaciones, con el bloque del celular idéntico y los saltos cerrados, y no trae `drop function` ni `grant execute`); SQL: `has_function_privilege` igual que antes, hoy falso para `anon` y `authenticated`; una cita normal guarda `whatsapp` y `professionalId`; un celular con `max_bookings_per_phone` citas no aparta una clase fija (`too_many_bookings`); una clase fija llena da `slot_taken` |
| R6.9 | Parche de `remove_business_admin`, `on delete no action`, mensaje en Accesos y marca de maestro oculto | SQL (se quita el acceso y la ficha se queda); `tests/clases-pantallas.test.ts` (el mensaje y la marca "Maestro oculto") y `tests/clases.test.ts` |
| R6.10 | `class_notices`, `class_notices_left` y `class_changes_limit`, revisados y anotados en los *before* | SQL: el aviso 31 en 10 minutos se rechaza sin guardar; un `insert` de 31 fechas en una petición se rechaza completo; un `update` que cambia el maestro de 31 filas, igual; un `delete` de 31 fechas, igual; reactivar con el tope lleno da `class_changes_limit`. `tests/clases-base.test.ts`: la tabla y `class_notices_left` sin permisos ni políticas. `tests/clases.test.ts`: `classErrorMessage('class_changes_limit')` |
| Solo `estudio` en los dos lados | La lista del bloque 22 | `tests/clases-base.test.ts`: los giros que el bloque 22 acepta son iguales a `CLASS_CATEGORIES` de `services/classes.ts` |

**Formato de `supabase/pruebas/22-clases-fijas.sql`.** Igual que el de #21:
- un caso por elemento de una lista, con el requisito en el nombre;
- cada caso atrapa solo el error esperado (por `sqlstate` y por mensaje);
- al final, la línea "RESULTADO: N casos bien de N", y todo se revierte.

Para simular sesiones: `set_config('request.jwt.claims', …, true)` más `set local role authenticated`, con accesos de prueba que se crean dentro del mismo bloque. El resultado se pega en el PR.

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Apartar fuera de las clases reales o en un festivo | Cualquiera, llamando directo a la API | `create_booking` y reagendar revisan la clase fija y la cancelación | R6.1 |
| Que entre una cita en una fecha que se está cancelando al mismo tiempo | Nadie a propósito | Dos pasos: `for share` de la fila y, en otra consulta (foto nueva), la cancelación | R6.1, R4.3 |
| Apartar o reagendar una clase de hoy que ya empezó | Cualquiera, llamando directo a la API | `past_time` en el paso de clase fija, que cubre crear y los dos reagendados | R5.12 |
| Sobrevender cuando hay citas de la misma clase con dos maestros | Nadie a propósito (cambio de maestro, citas viejas) | Conteo sin maestro después del candado `bookings:` | R5.2 |
| Sobrevender o apartar la misma clase en dos sucursales (el negocio agregó su segunda sucursal y la clase no tiene) | Nadie a propósito | Sucursal efectiva calculada también al apartar (`not_a_class_time` si no existe o es otra), la página no la ofrece, y candado `class:<servicio>:<fecha>:<hora>` antes de contar | R1.4, R5.2, R6.1 |
| Juntar la clase con otro servicio para saltarse la regla | Cualquiera | `class_alone` | R6.2 |
| Elegir otro maestro, o saltarse la regla de la sección 20 | Cualquiera | El paso nuevo va antes y fija el maestro | R6.3 |
| Sobrevender después de cambiar el maestro | Nadie a propósito | Cupo por servicio, fecha y hora | R5.2 |
| Un maestro cambia las clases de otro, o convierte un servicio ajeno | Un Maestro con su sesión | `can_edit_class` exige que la clase fija y el servicio tengan su nombre | R3.2, R3.3 |
| Tocar clases de otro negocio | Cualquier admin | RLS y disparadores por `business_id` | R6.4, R6.5 |
| Perder lo que ya hacen `create_booking` o reagendar (WhatsApp, avisos, CAPTCHA) | Error al parchar | Parche con anclas, respaldo y pruebas de conservación | R6.8 |
| Llenar las tablas | Un admin malicioso | Límites con candado por negocio | R6.7 |
| Inundar el Telegram cancelando y reactivando en ciclo, o con una sola petición de muchas filas (el bot es de todos los negocios) | Una cuenta de Maestro o Recepción robada | Tope de 30 avisos cada 10 minutos por negocio, revisado y anotado fila por fila en los *before* | R6.10 |
| Avisos falsos de "Siempre sí hay clase" | Borrados en cascada o al cambiar el día | El aviso solo sale con `pg_trigger_depth() = 1` y la clase fija vigente | R4.5 |
| Saltarse el límite por celular en una clase fija | Cualquiera, llamando a `reservar` | El bloque del celular queda idéntico y fuera de todo salto, con comprobación y caso SQL | R6.8 |
| Datos de alumnas en Telegram o en tablas nuevas | Error de diseño | El aviso solo lleva conteos; las listas salen de lo que cada quien ya ve | R6.6 |
| Mover citas de otro negocio al cambiar maestro | Error en el disparador | `update` con `where business_id` de la fila y `services @>` con su servicio | R2.1, R6.4 |
| Gastar el tope de avisos reactivando fechas pasadas | Una cuenta robada | `invalid_restore_date` va antes del tope | R4.8, R6.10 |
| Perder el registro de qué fechas se cancelaron | Recepción, al quitar una clase fija o borrar su servicio | **Riesgo aceptado:** quitar una clase fija o borrar su servicio borra también sus fechas canceladas pasadas (`on delete cascade`). Recepción es personal de confianza, y #24 revisa las fechas al entregar el premio | R4.4 |
| Clases fijas fuera del horario del negocio o en días de descanso | El propio estudio, al capturar | **Decisión aceptada:** las clases fijas pueden caer fuera del horario del negocio o en días de descanso, porque el estudio decide su horario de clases. No se revisa al capturar ni al apartar | R5.6 |

## Fuera de alcance

- Cupo distinto por día (se usa el de la clase).
- Clases cada dos semanas o por temporada.
- Avisar solo a las alumnas: el panel da los botones de WhatsApp, pero no manda nada por su cuenta.
- Si después se alarga la duración de una clase, o se cambia la sucursal de la clase o del maestro, no se revisan otra vez las clases fijas que ya existen. Se revisan la siguiente vez que se guarde cada una. Si la sucursal ya no cuadra, la base rechaza la cita y la página vuelve a cargar. El caso de un negocio que agrega su segunda sucursal sí está cubierto (R1.4).
- Si un negocio con clases fijas deja de ser estudio (cambia de giro), sus clases fijas se quedan en la base y `create_booking` las sigue exigiendo, pero la página ya no las pide (R5.8), así que ofrecería horas que el servidor rechaza. No se revisa al cambiar el giro: antes de cambiarlo hay que quitar las clases fijas.
- Avisar por Telegram al maestro anterior cuando le quitan una clase fija (R2.1 solo avisa al nuevo). Queda para que lo decida el dueño del producto.
- El WhatsApp de la clase sigue siendo uno por servicio (`services.whatsapp`), aunque el maestro cambie por día.
- El demo del MCP (`supabase/functions/mcp-demo`) sigue con su propio cálculo de horarios.
- Inglés en la página de reservas.
