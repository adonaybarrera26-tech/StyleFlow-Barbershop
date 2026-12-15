# Diseño: clases con horario fijo semanal

Spec: `requirements.md` de esta carpeta. Se construye después de unir #21 (usa `hourOptions`, `HourSelect` y la regla de formato de hora), en una rama nueva desde main.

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
| Maestro inactivo, o con una sucursal distinta a la de la clase | `teacher_not_available` |
| Negocio con 2 o más sucursales activas y clase sin sucursal | `class_needs_location` |
| Hora + `services.duration_minutes` > 1440 | `class_after_midnight` |
| Se cruza con otra clase fija del mismo maestro ese día | `class_overlap: <Maestro> ya tiene <clase> a las <hora> ese día.` El texto va dentro del mensaje, porque el panel hoy solo recibe `message` (`services/supabase.ts`) |
| Más de 300 filas en el negocio (al crear) | `too_many_classes` |
| Cambio de maestro con el tope de avisos lleno (R6.10). Si no, anota el aviso en el tope en este mismo paso | `class_changes_limit` |

**`services_keep_class_capacity`**, antes de cambiar `services.capacity`: toma el mismo candado `class_times:<negocio>` y, si queda vacío y el servicio tiene clases fijas, rechaza con `class_keeps_capacity` (R1.2). Con el candado, vaciar los lugares y agregar la primera clase fija no pueden pasar al mismo tiempo.

**`class_times_after_change`**, después de cambiar una fila:

- Si cambió `professional_id` (el día y la hora no cambian: R1.8), pasa al nuevo maestro las citas de esa clase fija: `bookings` del mismo `business_id` y `service_id`, con `extract(dow from booking_date) = weekday`, `time_slot` igual, y fecha futura, o de hoy con `time_slot` mayor a la hora actual, en hora de Ciudad de México. Después llama a `send_telegram(business, class_teacher_change_notice(clase, weekday, time_slot, n), array[nuevo], true)`. El aviso ya quedó anotado en el tope por `class_times_guard` (R2.1, R6.10).
- Si cambió `weekday`, borra las fechas canceladas próximas de esa fila (R2.5).
- Antes de construir, se comprueba qué disparadores existentes de `bookings` corren con ese `update` (avisos de reagendado y otros), para que no manden avisos de más. El resultado se anota en el PR.

**`class_cancellations_guard`**, antes de crear. Primero lee la fila de `class_times` con `for update`, y después toma el candado `class_times:<negocio>`. Es el mismo orden que un cambio de maestro (primero la fila, luego el candado), así no se bloquean entre sí. Rechaza:

| Caso | Código |
|---|---|
| La clase fija es de otro negocio | `invalid_class` |
| Fecha antes de hoy en Ciudad de México; hoy con `time_slot` que ya llegó; o `extract(dow from class_date) <> weekday` | `invalid_cancel_date` |
| Más de 500 fechas próximas en el negocio | `too_many_cancellations` |
| Tope de avisos lleno (R6.10). Si no, anota el aviso en el tope en este mismo paso | `class_changes_limit` |

El `for update` choca con el `for share` de `create_booking`: una cita que entra al mismo tiempo, o queda antes y se cuenta en el aviso, o espera y ve la fecha cancelada.

**`class_cancellations_after_insert`** cuenta las citas de esa clase fija esa fecha y llama a `send_telegram(business, class_cancel_notice(...), array[maestro], false)`, que llega a los chats de todo el negocio y a los del maestro.

**`class_cancellations_after_delete`** manda el aviso de R4.5 solo si se cumplen todas:
- `pg_trigger_depth() = 1`, o sea, el borrado lo hizo una persona y no un `on delete cascade` ni `class_times_after_change`;
- la fila de `class_times` sigue existiendo y `extract(dow from class_date) = weekday`;
- la fecha no ha pasado.

**`class_cancellations_before_delete`**, antes de borrar, solo con `pg_trigger_depth() = 1` (no bloquea cascadas ni el borrado de R2.5): toma la fila y el candado en el mismo orden, revisa el tope y anota el aviso, o rechaza con `class_changes_limit`.

**Tope de avisos (R6.10).** Tabla `class_notices (id, business_id, created_at)`, sin datos de clientes, con RLS y sin políticas ni permisos para nadie: solo la usan las funciones.
- La revisión y la anotación van **juntas en el disparador *before***, con el candado `class_times:<negocio>`: `class_times_guard` (cambio de maestro), `class_cancellations_guard` y `class_cancellations_before_delete`.
- Así, en una petición con muchas filas, cada fila ya ve las anteriores, y la fila 31 rechaza toda la petición.
- Los disparadores *after* solo mandan el aviso.
- Cada anotación borra las filas de ese negocio de más de un día.
- `class_notices_left(business)` da `30 − avisos de los últimos 10 minutos` y no tiene permiso para nadie: solo la llaman los disparadores. Los asesores marcarán esta tabla como "RLS sin políticas" (INFO), igual que las 4 que ya hay; se anota en el PR.

**Textos.** Son funciones SQL (`set search_path = public`, sin permiso para `anon` ni `authenticated`), sin nombres ni celulares (R6.6):
- `es_time(slot)` → "7:00 a.m.";
- `es_at(slot)` → "a las 7:00 a.m.", o "a la 1:30 p.m." si la hora es la 1;
- `es_weekday_plural(dow)` → "los lunes", "los sábados", "los domingos";
- `es_date(fecha)` → "lunes 22 de diciembre";
- `class_teacher_change_notice(clase, dow, slot, n)` (R2.1), `class_cancel_notice(clase, fecha, slot, n)` (R4.3) y `class_restore_notice(clase, fecha, slot)` (R4.5).

`format_slot_es` no se usa, porque junta fecha y hora con mayúscula.

### Permisos

- `can_edit_class(business, service, professional)` (`security definer`, `stable`, `search_path` fijo; solo `authenticated` la ejecuta). Da verdadero si se cumple una de estas:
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
2. Busca la fila de `class_times` de ese servicio con `weekday = extract(dow from p_date)` y `time_slot = p_time_slot`, sin cancelación en `p_date`, con maestro activo y con `services.capacity` lleno. La lee con `for share`, para que un cambio de maestro o una cancelación al mismo tiempo espere a esta cita, o esta cita espere y lea lo nuevo. Si no hay: `not_a_class_time`.
3. Pone `p_professional` con su maestro, ignorando el del pedido (R6.3), y marca `v_clase_fija`.
4. Con `v_clase_fija` se saltan la regla de la sección 20 (maestro de la clase), las revisiones de horario general, horario del maestro, descanso y día libre (R5.6), y el cupo general. El cupo de la clase cuenta las citas de ese servicio, esa fecha y esa hora, sin filtrar por maestro (R5.2), y da `slot_taken` si está lleno.

El paso nuevo va **antes** de las revisiones de profesional, porque la página manda `p_professional = null` en clases fijas y `professional_required` la rechazaría. El freno `rate_limited` va antes del paso y queda igual. El candado `phone:` y `too_many_bookings` van **después**, en el bloque `-- Límite de citas próximas por celular`, y tampoco se saltan. Cada salto se escribe como `if not v_clase_fija then -- 22: salto` … `end if; -- 22: fin del salto`, y todos se cierran antes de ese bloque.

Si la cita **no** es de clase fija y trae maestro, se agrega una revisión: se rechaza con `slot_taken` si se cruza con una clase fija de ese maestro esa fecha que no esté cancelada (R5.7).

Todo lo demás queda igual (R6.8):
- la copia de `'professionalId'` y `'whatsapp'`;
- el límite por celular, el deslinde, el candado y los avisos;
- no se da ningún `grant execute` nuevo.

**`reschedule_booking_core` y `reschedule_my_booking`** reciben el mismo paso para la cita nueva (R5.9):
- con clase fija, el maestro sale de `class_times` (con `for share`) en vez de `coalesce(p_professional, old)`; el maestro de la cita vieja puede estar oculto (R5.9);
- el aviso de Telegram va a `array[v_old.professional_id, v_nuevo]`, y la línea "🧑 Con …" usa el maestro de la cita nueva;
- **no** cambia lo que regresan: la página lee el maestro nuevo con `get_my_tickets`, que ya lo da (`professional_id` y `professional_name`), igual que hoy lee el folio después de reservar.

Reagendar y cambiar de maestro al mismo tiempo pueden pedir los mismos dos candados en orden contrario. Postgres cancela uno con "deadlock detected" y no guarda nada; `classErrorMessage` lo traduce a "Alguien cambió esta clase al mismo tiempo. Intenta de nuevo.".

**`remove_business_admin`** se parcha para no borrar la ficha si tiene clases fijas, igual que ya no la borra si tiene citas (R6.9). El texto de la casilla en `AdminAccess.tsx` dice: "Borrar también su ficha de Equipo (si no tiene citas ni clases fijas)".

**Comprobación después de cada parche.** El bloque vuelve a leer la función con `pg_get_functiondef` y aborta si le falta algo de lo que ya hacía:
- en `create_booking`:
  - siguen `rate_limited`, `slot_taken`, `''whatsapp'', s.whatsapp`, `''professionalId'', s.professional_id`, la regla `invalid_professional` de la sección 20 y el paso nuevo;
  - el texto desde `-- Límite de citas próximas por celular` hasta `raise exception 'too_many_bookings'` está una sola vez y es idéntico al de la definición de antes;
  - hay tantos `-- 22: salto` como `-- 22: fin del salto`, y antes de esa ancla no queda ningún salto abierto;
- en reagendar: `array[v_old.professional_id`.

También compara `has_function_privilege` para `anon` y `authenticated` en `public.create_booking(uuid,text,text,uuid[],date,text,uuid,boolean,uuid)` antes y después del parche, y aborta si cambió (R6.8). No es una regla absoluta porque, en un proyecto nuevo, `schema.sql` corre de principio a fin y una sección vieja da el permiso que la sección 13 quita después. En esta base, hoy los dos dan falso.

**Borrar una ficha de Equipo con clases fijas.** El `on delete no action` queda como red de seguridad: la única forma de borrar una ficha es `remove_business_admin`, que ya no la borra si tiene clases fijas.

## Navegador

### Lógica pura (`services/classes.ts`)

- `weekdayOf(dateKey)`: lee "AAAA-MM-DD" como fecha local, igual que `fromKey` de `AdminReschedule.tsx`, y no con `new Date(texto)`, que es UTC.
- `hasFixedTimes(serviceId, classTimes)`.
- `classSlotsFor(serviceId, dateKey, classTimes, cancellations, activeProIds)`: las horas de ese día con su maestro, sin canceladas ni de maestros ocultos, en orden (R5.1, R5.4, R6.9).
- `classTimesFromForm(form)`: una fila por día elegido (R1.2).
- `classEndsAfterMidnight(time, duration)` (R1.7) y `fixedClassOverlap(nueva, classTimes, services, professionals)` (R1.6). Avisan antes de guardar; la base lo vuelve a revisar.
- `cancelDateError(dateKey, classTime, todayKey, nowMinutes)` (R4.2): con los minutos de ahora, para "hoy, pero la clase ya pasó".
- `bookingsOfClassTime(bookings, classTime, fromKey, dateKey?)` (R2.1, R2.2, R4.4) y `bookingsOutsideClassTimes(bookings, serviceId, classTimes, fromKey)` (R2.3).
- `isCancelledClassBooking(booking, classTimes, cancellations)`: la marca de R4.4.
- `teacherBusyWithClass(proId, dateKey, start, minutes, classTimes, services, cancellations)` (R5.7).
- `classErrorMessage(message)`: lee el código propio al inicio del mensaje de la base y da su texto en español. Cubre `class_duplicate`, `class_overlap: …`, `class_needs_capacity`, `class_keeps_capacity`, `class_needs_location`, `teacher_not_available`, `class_after_midnight`, `one_change_at_a_time`, `invalid_cancel_date`, `not_a_class_time`, `class_alone`, `invalid_class`, `too_many_classes`, `too_many_cancellations`, `class_changes_limit` y "deadlock detected".
- `esTime`, `esAt`, `esWeekdayPlural` y `esDate`: los mismos textos que las funciones SQL, para los avisos que el panel arma antes de guardar (R1.6) y las horas de la página.
- `canAddService(selected, candidate, classTimes)` → `{ ok, message }`: la regla de R5.5 para `toggleService`.
- `bookingsOverlappingTeacherClass(bookings, classTime, services, fromKey)` (R2.6).
- `isClassBusiness` ya está en este módulo (#23).
- `sortClassTimes`: de lunes a domingo, y por hora.
- En `services/roles.ts` (módulo sin imports de #23): `canSeeClassesTab(role, plan, classBusiness)` (R1.1).

### Datos (`types.ts` y `services/dataService.ts`)

- Tipos `ClassTime` y `ClassCancellation`.
- Funciones:
  - `getClassTimes` y `getClassCancellations` (de hoy en adelante). En modo demo regresan `[]`. La página y el panel **solo las piden si `isClassBusiness`**, así una falla no afecta a los negocios que no son de clases (R5.8);
  - `saveClassTimes(filas)`: un solo `insert` con todas las filas, todo o nada (R1.2);
  - `updateClassTime`, `deleteClassTime`, `cancelClassDate` y `restoreClassDate`.
- Los errores se traducen con `classErrorMessage`.

### Pantallas

- **`pages/admin/AdminClasses.tsx`** (nuevo):
  - la lista por día;
  - el formulario, con `HourSelect` y casillas de días;
  - cambiar y quitar, con las listas y avisos de R2;
  - cancelar y reactivar fechas, con su lista y marcas (R4);
  - "Maestro oculto".

  Se muestra como pestaña "Clases" (`canSeeClassesTab`), y dentro de "Mi horario" filtrada al Maestro, solo si `isClassBusiness` (R3.1).
- **`AdminDashboard.tsx`:**
  - la marca "Clase cancelada este día" en Citas (R4.4);
  - en Servicios, `class_keeps_capacity` se traduce con `classErrorMessage` en vez de "No se pudo guardar el servicio." (R1.2).
- **`AdminReminders.tsx`:** en las citas de una fecha cancelada, la marca, sin "Recordar" ni "Mandar otra vez", y fuera de la cuenta de `pending` (R4.4).
- **`AdminAccess.tsx`:**
  - el texto nuevo de la casilla;
  - recibe las clases fijas del negocio. Después de quitar un Maestro con "borrar ficha", si su ficha tiene clases fijas, muestra el mensaje de R6.9 en vez de "<correo> ya no tiene acceso.".
- **`BookingPage.tsx`:**
  - con clase fija, los horarios salen de `classSlotsFor` más `freeSpots`, que cuenta solo ese servicio a esa hora, sin importar el maestro (R5.2);
  - no se pregunta con quién; cada hora dice su maestro; la tarjeta del servicio dice "Horario fijo" en vez de "Con <maestro de la clase>", y `classTeacher` no se usa para clases fijas (R5.3);
  - en la tira de fechas, "Sin clase" en los días sin clase fija (R5.1);
  - `toggleService` usa `canAddService` y muestra su aviso (R5.5);
  - en servicios de cita libre se quitan las horas en que `teacherBusyWithClass` (R5.7);
  - al reagendar, solo clases fijas de la misma clase, y el boleto y el WhatsApp usan el maestro que regresa `get_my_tickets` después de reagendar (R5.9);
  - al reagendar una clase fija, no se bloquea si el maestro de la cita está oculto, y el paso de hora no dice "Con <maestro anterior>": cada hora dice su maestro (R5.9);
  - al apartar, el boleto toma el maestro que regresa `createBooking`. Hoy regresa solo `{ id, folio }`; se le agregan `professionalId` y `professionalName`, que salen de la cita guardada en `getMyBookings`, que ya llama después de guardar (R5.11);
  - con `not_a_class_time`, `teacher_not_available` o `invalid_professional` en una clase fija: vuelve a cargar las clases fijas, regresa al paso de hora y muestra el aviso de R5.10. No va al paso 'pro', que en clases fijas no existe.
- **`AdminReschedule.tsx`:** lo mismo que el reagendado de la página.
  - En una clase fija se esconde el selector "Con quién", cada hora muestra su maestro, y `done.professionalId` sale de la clase fija elegida.
  - En una cita libre se quitan las horas que se cruzan con una clase fija de su maestro (`teacherBusyWithClass`, R5.7).
  - Con `not_a_class_time`, vuelve a cargar las clases fijas, regresa a elegir hora y muestra el aviso de R5.10.
- El texto de la página va solo en español: la página de reservas no tiene inglés.

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1 | `canSeeClassesTab` y la pestaña | `tests/clases.test.ts` y `tests/clases-pantallas.test.ts` |
| R1.2 | `classTimesFromForm` + `saveClassTimes` en un solo `insert`; `class_needs_capacity`; `services_keep_class_capacity` con candado y `class_keeps_capacity`, con su mensaje en Servicios | `tests/clases.test.ts`; `tests/clases-pantallas.test.ts`; SQL (un día repetido hace fallar todo el `insert`; clase sin lugares; vaciar lugares con clases fijas; cita en clase fija sin lugares: `not_a_class_time`) |
| R1.3, R1.4, R1.7 | `class_times_guard` y `classEndsAfterMidnight` | SQL y `tests/clases.test.ts` |
| R1.5 | `class_duplicate` y `classErrorMessage` | SQL y `tests/clases.test.ts` |
| R1.6 | `fixedClassOverlap` y `class_times_guard` | `tests/clases.test.ts` y SQL |
| R1.8 | El mismo disparador al cambiar, y `one_change_at_a_time` | SQL |
| R2.1 | `class_times_after_change`, `class_teacher_change_notice` y `bookingsOfClassTime` | SQL con dos clases fijas del mismo servicio: solo pasan las de la que cambió, no las de hoy que ya pasaron. Textos exactos con 0, 1 y 3, en sábado y a la 1:00. Y `tests/clases.test.ts` |
| R2.2, R2.3, R2.4, R2.6 | `bookingsOfClassTime`, `bookingsOutsideClassTimes`, `bookingsOverlappingTeacherClass` y aviso en `AdminClasses` | `tests/clases.test.ts` y `tests/clases-pantallas.test.ts` |
| R2.5 | `class_times_after_change` | SQL |
| R3.1 | Filtro del Maestro en "Mi horario", solo con `isClassBusiness` | `tests/clases-pantallas.test.ts` |
| R3.2, R3.3, R6.4 | `can_edit_class` y RLS | SQL con sesiones simuladas: Dueño, Recepción, Maestro dueño, Maestro ajeno y admin de otro negocio, con casos positivos y negativos |
| R4.1, R4.2 | `class_cancellations_guard` y `cancelDateError` | SQL y `tests/clases.test.ts`: hoy antes de la hora sí; hoy después de la hora no; ayer no; otro día no |
| R4.3, R4.5 | `class_cancel_notice`, `class_restore_notice` y disparadores | SQL: textos exactos con 0, 1 y 3, en sábado, domingo y a la 1:00, sin nombres. Con un chat de prueba, se cuentan las filas de `net.http_request_queue` dentro del bloque que se revierte: reactivar a mano manda 1; cambiar el día, quitar la clase fija y borrar el servicio mandan 0 |
| R4.4, R4.6 | `isCancelledClassBooking`, marcas, y en Recordatorios sin botones ni cuenta | `tests/clases.test.ts` y `tests/clases-pantallas.test.ts` |
| R5.1, R5.3, R5.4 | `classSlotsFor` y `weekdayOf` | `tests/clases.test.ts` (incluye 0 = domingo y la fecha local) |
| R5.2 | Cupo por servicio, fecha y hora | SQL (dos maestros, misma clase) |
| R5.5, R6.2 | `canAddService` y `class_alone` | `tests/clases.test.ts` y SQL |
| R5.6 | Salto de horarios en `create_booking` | SQL (clase a las 7:00 con negocio que abre a las 9:00) |
| R5.7 | `teacherBusyWithClass` y la revisión en `create_booking` | `tests/clases.test.ts` y SQL |
| R5.8 | Sin clases fijas, el camino de siempre; solo se piden con `isClassBusiness` | Pruebas actuales sin cambios; SQL: un servicio normal se aparta igual; `tests/clases-pantallas.test.ts` (la petición está dentro de `isClassBusiness`) |
| R5.9 | Parche de reagendado y maestro que regresa | SQL: el aviso nombra al maestro nuevo (con `net.http_request_queue` y un chat de maestro de prueba); reagendar desde un maestro oculto. `tests/clases-pantallas.test.ts`: `BookingPage` no bloquea por maestro oculto en clases fijas y `AdminReschedule` esconde "Con quién" |
| R5.10, R5.11 | Recarga en errores de clase fija; boleto con `getMyBookings` | `tests/clases-pantallas.test.ts` |
| R6.1, R6.3 | Paso nuevo de `create_booking`, con `for share` | SQL: clase con maestro A por defecto y clase fija del miércoles con B, con `p_professional` = A y con `p_professional` = null |
| Solo negocios de clases | `invalid_class` con `category <> 'estudio'`; `isClassBusiness` en la pestaña | SQL (clase fija en `demo-barberia`: rechazada) y `tests/clases.test.ts` |
| R6.5, R6.7 | `check`, disparadores y candado | SQL |
| R6.6 | Tablas sin columnas de clientes; aviso sin nombres | `tests/clases-base.test.ts` y SQL |
| R6.8 | Anclas, comprobación después de cada parche y respaldo | `tests/clases-base.test.ts` (el bloque trae las comprobaciones, con el bloque del celular idéntico y los saltos cerrados, y no trae `drop function` ni `grant execute`); SQL: `has_function_privilege` igual que antes, hoy falso para `anon` y `authenticated`; una cita normal guarda `whatsapp` y `professionalId`; un celular con `max_bookings_per_phone` citas no aparta una clase fija (`too_many_bookings`); una clase fija llena da `slot_taken` |
| R6.9 | Parche de `remove_business_admin`, `on delete no action`, mensaje en Accesos y marca de maestro oculto | SQL (se quita el acceso y la ficha se queda); `tests/clases-pantallas.test.ts` (el mensaje) y `tests/clases.test.ts` |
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
| Mover citas de otro negocio al cambiar maestro | Error en el disparador | `update` con `where business_id` y `service_id` de la fila | R2.1, R6.4 |

## Fuera de alcance

- Cupo distinto por día (se usa el de la clase).
- Clases cada dos semanas o por temporada.
- Avisar solo a las alumnas: el panel da los botones de WhatsApp, pero no manda nada por su cuenta.
- Si después se alarga la duración de una clase, o se cambia la sucursal de la clase o del maestro, no se revisan otra vez las clases fijas que ya existen. Se revisan la siguiente vez que se guarde cada una. Si la sucursal ya no cuadra, la base rechaza la cita y la página vuelve a cargar.
- El WhatsApp de la clase sigue siendo uno por servicio (`services.whatsapp`), aunque el maestro cambie por día.
- El demo del MCP (`supabase/functions/mcp-demo`) sigue con su propio cálculo de horarios.
- Inglés en la página de reservas.
