# Diseño: clases con horario fijo semanal

Spec: `requirements.md` de esta carpeta. Se construye después de unir #21 (usa `hourOptions` y `HourSelect`).

## Resumen

Dos tablas nuevas guardan las clases fijas (servicio + día + hora + maestro) y sus fechas canceladas. Una clase con al menos una clase fija activa deja de usar la cuadrícula de horas libres: la página de reservas solo ofrece sus clases fijas, y `create_booking` y el reagendado solo las aceptan. La lógica de qué horas se ofrecen vive en funciones puras (`services/classes.ts`), que se prueban. Las reglas de permisos, formato, cruces y límites viven en la base (RLS y disparadores), y se prueban con un SQL que se revierte. En el panel hay una pestaña nueva "Clases" y una sección en "Mi horario" del maestro.

## Cambios

- **Base de datos** (bloque `-- 22-clases-fijas: inicio` / `fin` al final de `supabase/schema.sql`, aplicado como migración):
  - Tabla `class_times`:
    - `id`, `business_id`, `service_id` (los dos con `on delete cascade`).
    - `professional_id` (null = sin maestro; `on delete set null`).
    - `weekday` smallint, `check` 0 a 6.
    - `time_slot` text, `check` `^([01][0-9]|2[0-3]):[0-5][0-9]$`.
    - `active` boolean, `created_at`.
    - `unique (service_id, weekday, time_slot)`.
  - Tabla `class_cancellations`:
    - `id`, `business_id`, `class_time_id` (`on delete cascade`), `class_date` date, `created_at`.
    - `unique (class_time_id, class_date)`.
  - Disparador `class_times_guard` (`security definer`, `search_path = public`), antes de crear o cambiar. Rechaza con su código:
    - el servicio o el maestro son de otro negocio (`invalid_class`);
    - el negocio es de tours o plan Básica (`invalid_class`);
    - el mismo maestro tendría otra clase fija activa que se cruza ese día, según `services.duration_minutes` (`class_overlap`, con el nombre del maestro, la clase y la hora en el mensaje);
    - el negocio pasaría de 300 activas (`too_many_classes`).
  - Disparador `class_cancellations_guard`, antes de crear. Rechaza con su código:
    - la clase fija es de otro negocio (`invalid_class`);
    - la fecha ya pasó en hora de Ciudad de México, o su día no es el de la clase (`invalid_cancel_date`);
    - el negocio pasaría de 500 próximas (`too_many_cancellations`).
  - RLS de `class_times`:
    - Leer: `anon` y `authenticated`, todo.
    - Crear, cambiar y quitar:
      - `my_admin_role(business_id) in ('owner','manager','reception')`;
      - o el Maestro (`my_admin_role = 'teacher'`), con `professional_id = my_professional(business_id)` y el servicio con `professional_id` nulo o el suyo. Al cambiar, se revisa la fila de antes (`using`) y la de después (`with check`).
  - RLS de `class_cancellations`:
    - Leer: todos.
    - Crear y quitar: los mismos 3 niveles, o el Maestro si la clase fija es suya.
    - No se cambian: se quitan y se crean.
  - Permisos (`grant`):
    - `select` a `anon` y `authenticated`.
    - `insert` y `delete` a `authenticated`.
    - `update (weekday, time_slot, professional_id, active)` de `class_times` a `authenticated`.
  - Índices: `class_times (business_id, weekday)` y `class_cancellations (business_id, class_date)`.
  - `create_booking` y `reschedule_booking_core` se vuelven a definir completas al final del bloque, igual a la versión vigente más un paso nuevo y con los mismos `search_path` y permisos. El paso nuevo, si algún servicio elegido tiene clases fijas activas:
    - exige que sea el único servicio (`class_alone`);
    - busca la clase fija activa de ese día de la semana y esa hora, sin cancelar esa fecha (si no hay: `not_a_class_time`);
    - pone su maestro en la cita;
    - salta las revisiones de horario general, horario del maestro, descanso y día libre (R4.5).

    Lo demás no cambia: cupo, límite por celular, deslinde y CAPTCHA.
- **Lógica** (`services/classes.ts`, funciones puras):
  - `hasFixedTimes(serviceId, classTimes)`.
  - `classSlotsFor(serviceId, date, classTimes, cancellations)`: las horas de ese día con su maestro, sin las canceladas, en orden.
  - `fixedClassOverlap(nueva, classTimes, services, professionals)`: el mensaje de R1.5 antes de guardar. La base lo vuelve a revisar.
  - `cancelDateError(fecha, claseFija, hoy)`: R3.2.
  - `affectedBookings(bookings, claseFija, desde, fecha?)`: las citas de R1.6 y R3.3.
  - `sortClassTimes`.
  - `classTimesFromForm(form)`: una clase fija por cada día elegido (R1.2).
- **Datos** (`types.ts`, `services/dataService.ts`):
  - Tipos `ClassTime` y `ClassCancellation`.
  - `getClassTimes`, `getClassCancellations` (solo de hoy en adelante), `saveClassTime`, `deleteClassTime`, `cancelClassDate` y `restoreClassDate`.
  - Los mensajes de los códigos nuevos van donde ya se traducen los de `create_booking`:
    - `not_a_class_time`: "Esa clase ya no está a esa hora. Elige otra."
    - `class_alone`: "Esta clase se aparta sola."
    - `class_overlap`: el mensaje de la base.
    - `invalid_cancel_date`: "Esa fecha ya pasó o no es día de esa clase."
- **Pantallas:**
  - `pages/admin/AdminClasses.tsx` (nuevo): la lista por día, agregar, cambiar, quitar, cancelar un día, quitar la cancelación, y la lista de citas afectadas con WhatsApp (`buildCustomerWhatsAppLink`, que ya existe). Se muestra:
    - como pestaña "Clases" para Dueño, Gerencia y Recepción (plan Completa, sin tours);
    - dentro de "Mi horario", filtrada al Maestro.
  - `pages/user/BookingPage.tsx`:
    - si la clase elegida tiene clases fijas, los horarios salen de `classSlotsFor` más `freeSpotsForServices` (cupo de la clase);
    - no se pregunta con quién;
    - `toggleService` no junta una clase fija con otra cosa (R4.4);
    - "Sin clase este día" ("No class this day" con inglés activo).
  - `pages/admin/AdminReschedule.tsx` y el reagendado de "Mis reservas": con clase fija, solo otras clases fijas de la misma clase.

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1, R2.1, R3.5 | `AdminClasses` con `sortClassTimes`; pestaña visible por nivel | `tests/clases.test.ts` (orden) y `tests/clases-pantallas.test.ts` (pestaña por nivel, lee el `.tsx`) |
| R1.2, R1.3 | Formulario de `AdminClasses`; `saveClassTime` guarda una fila por día | `tests/clases.test.ts` (`classTimesFromForm`) |
| R1.4 | `unique` en la base y mensaje en el panel | `supabase/pruebas/22-clases-fijas.sql` |
| R1.5 | `fixedClassOverlap` en el panel; `class_times_guard` en la base | `tests/clases.test.ts` y el SQL de prueba |
| R1.6, R3.3 | `affectedBookings` | `tests/clases.test.ts` |
| R2.2, R2.3, R5.4 | Políticas RLS por nivel | SQL de prueba con sesiones simuladas (`set local role authenticated` y `request.jwt.claims`) de Dueño, Recepción, Maestro y alguien de otro negocio |
| R3.1, R3.2, R3.4 | `class_cancellations`, `class_cancellations_guard`, `cancelDateError` | `tests/clases.test.ts` y el SQL de prueba |
| R4.1, R4.3, R4.5 | `classSlotsFor` | `tests/clases.test.ts` |
| R4.2, R5.3 | La página asigna el maestro de la clase fija; `create_booking` lo fuerza | `tests/clases.test.ts` y el SQL de prueba |
| R4.4, R5.2 | `toggleService` y `class_alone` | `tests/clases-pantallas.test.ts` y el SQL de prueba |
| R4.6 | Sin clases fijas, el camino de siempre | `tests/clases.test.ts` y las pruebas actuales de `slots.test.ts` sin cambios |
| R4.7, R5.1 | Reagendar y crear solo en clase fija | SQL de prueba (`create_booking` y `reschedule_my_booking`) |
| R5.5, R5.7 | `check`, disparadores y límites | SQL de prueba |
| R5.6 | Tablas sin columnas de clientes; las citas afectadas salen de lo que el panel ya carga con su RLS | `tests/clases-base.test.ts` (lee `schema.sql`) |

`tests/clases-base.test.ts` también revisa en el bloque: RLS activada en las dos tablas, `search_path` fijo en las funciones nuevas, y los `grant` exactos.

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Apartar fuera de las clases reales o en un festivo cancelado | Cualquiera, llamando directo a la API | `create_booking` y reagendar revisan la clase fija y la cancelación | R5.1 |
| Juntar la clase con otro servicio para saltarse la regla | Cualquiera | `class_alone` en el servidor | R5.2 |
| Escoger otro maestro para la clase | Cualquiera | El servidor pone el maestro de la clase fija | R5.3 |
| Un maestro cambia las clases de otro, o pone a otro maestro | Un Maestro con su sesión | RLS por `my_professional` en `using` y `with check` | R2.3, R5.4 |
| Tocar clases de otro negocio | Cualquier admin | RLS por `business_id` y disparadores que revisan servicio, maestro y clase fija | R5.4, R5.5 |
| Llenar la tabla para tirar la página | Un admin malicioso | Límites de 300 y 500 | R5.7 |
| Ver citas ajenas en la lista de afectadas | Un Maestro | La lista sale de las citas que el panel ya carga, y la RLS actual (`can_see_booking`) solo le da las suyas | R5.6 |
| Romper las reservas de negocios que no usan clases fijas | Error al cambiar `create_booking` | El paso nuevo solo corre si la clase tiene clases fijas; el SQL de prueba aparta un servicio normal y debe pasar igual | R4.6 |

## Fuera de alcance

- Cupo distinto por día (se usa el cupo de la clase).
- Sucursal por clase fija (se usa la de la clase).
- Clases cada dos semanas o por temporada.
- Avisar solo a las alumnas por WhatsApp o Telegram al cancelar: el panel da los botones, pero no manda nada por su cuenta.
- El demo del MCP (`supabase/functions/mcp-demo`) sigue con su propio cálculo de horarios.
