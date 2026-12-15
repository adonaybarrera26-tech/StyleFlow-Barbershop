# Tareas: clases con horario fijo semanal

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit. Se empieza cuando #21 (ya unido) y #23 estén en main, en una rama nueva desde main. Las pruebas que importan código solo importan módulos sin imports (`services/classes.ts`, `services/roles.ts`); las de pantallas leen los archivos como texto. El SQL de prueba va en `supabase/pruebas/22-clases-fijas.sql`, con el formato de `design.md`, y su resultado se pega en el PR.

- [ ] 1. Tablas, permisos y disparadores de captura
  - Pruebas:
    - `tests/clases-base.test.ts` (lee `schema.sql`): tablas, `check`, `unique`, `on delete no action`, los giros del bloque iguales a `CLASS_CATEGORIES`, RLS, políticas, `revoke` y `grant` exactos, `search_path`, candado, límites y que no haya columnas de clientes.
    - SQL, con sesiones simuladas: R1.2 (sin lugares: `class_needs_capacity`; vaciar lugares con clases fijas: `class_keeps_capacity`, con candado), borrar un negocio de prueba con clases fijas, R1.3 a R1.8 (incluye `class_duplicate` y `one_change_at_a_time`), R3.2, R3.3, R6.4, R6.5 y R6.7, y una clase fija en `demo-barberia` (rechazada). Incluye positivos: Recepción crea; el Maestro crea lo suyo; varios días en un solo `insert`, que se rechaza completo si un día falla.
  - Código: tablas, `class_times_guard`, `services_keep_class_capacity`, `can_edit_class` y políticas.
  - _Requisitos: R1.2, R1.3, R1.4, R1.5, R1.6, R1.7, R1.8, R3.2, R3.3, R6.4, R6.5, R6.6, R6.7, R6.9_

- [ ] 2. Cambios de maestro y de día, y cancelaciones
  - Pruebas:
    - SQL:
      - al cambiar de maestro pasan solo las citas próximas de esa clase fija y de ese negocio: no las de otra clase fija del mismo servicio, ni las de hoy que ya pasaron (R2.1);
      - al cambiar de día se quitan sus fechas canceladas (R2.5);
      - `class_cancellations_guard` (R4.1, R4.2: hoy antes de la hora sí; hoy después de la hora no; ayer no; otro día no);
      - `es_time`, `es_at`, `es_weekday_plural`, `es_date`, `class_teacher_change_notice`, `class_cancel_notice` y `class_restore_notice`: textos exactos con 0, 1 y 3, en sábado, domingo y a la 1:00, sin nombres (R2.1, R4.3, R4.5, R6.6);
      - con un chat de prueba, `net.http_request_queue`: reactivar a mano manda 1 aviso; cambiar el día, quitar la clase fija y borrar el servicio mandan 0 (R4.5);
      - el aviso 31 en 10 minutos se rechaza con `class_changes_limit` sin guardar; también en una sola petición: `insert` de 31 fechas, `update` del maestro de 31 filas y `delete` de 31 fechas; y reactivar con el tope lleno (R6.10).
    - Antes de construir: lista de los disparadores de `bookings` que corren al cambiar `professional_id`, anotada en el PR.
  - Código: `class_times_after_change`, `class_cancellations_guard` (primero `for update` de la fila, luego el candado), `class_cancellations_before_delete`, los dos disparadores de avisos, las funciones de texto, `class_notices` y `class_notices_left`.
  - _Requisitos: R2.1, R2.5, R4.1, R4.2, R4.3, R4.5, R6.10_

- [ ] 3. Reservas y reagendado en el servidor
  - Antes: `supabase/respaldos/22-antes.sql`, con `pg_get_functiondef` de `create_booking`, `reschedule_booking_core`, `reschedule_my_booking` y `remove_business_admin`.
  - Pruebas:
    - SQL:
      - `not_a_class_time` (hora que no es clase fija, fecha cancelada, maestro oculto, clase sin lugares) y `class_alone`;
      - una clase fija llena da `slot_taken`, y un celular con `max_bookings_per_phone` citas no la aparta (`too_many_bookings`) (R6.8);
      - maestro A por defecto y clase fija del miércoles con B, con `p_professional` = A y con `p_professional` = null: la cita queda con B (R6.3);
      - clase fija fuera del horario general (R5.6);
      - cupo con dos maestros (R5.2);
      - servicio de cita libre cruzado con la clase fija del maestro: `slot_taken` (R5.7);
      - servicio normal igual que antes (R5.8);
      - reagendar solo a otra clase fija y con el maestro nuevo, también desde un maestro oculto, y el aviso nombra al maestro nuevo (con `net.http_request_queue`) (R5.9);
      - `remove_business_admin` con "borrar ficha" en un Maestro con clases fijas: se quita el acceso y la ficha se queda (R6.9);
      - `has_function_privilege` de `create_booking` igual que antes (hoy falso para `anon` y `authenticated`), y una cita normal guarda `whatsapp` y `professionalId` (R6.8).
    - `tests/clases-base.test.ts`: el bloque trae, después de cada parche, la comprobación de lo que debe seguir (`rate_limited`, `slot_taken`, `whatsapp`, `professionalId`, `invalid_professional`, `array[v_old.professional_id`), el bloque del celular idéntico al de antes, los saltos `-- 22: salto` cerrados antes de él, y `has_function_privilege` comparado antes y después; no trae `drop function` ni `grant execute`; sus anclas se cuentan (R6.8).
  - Código: parches con anclas, en el estilo de las secciones 20 y 21, con `for share` al leer `class_times`.
  - Asesores de seguridad sin alertas nuevas.
  - _Requisitos: R5.2, R5.6, R5.7, R5.8, R5.9, R6.1, R6.2, R6.3, R6.8_

- [ ] 4. Lógica de clases fijas
  - Pruebas en `tests/clases.test.ts`:
    - `weekdayOf`: fecha local y 0 = domingo.
    - `hasFixedTimes` y `classSlotsFor`: días sin clase, orden, cancelada fuera, maestro oculto fuera, maestro por día.
    - `classTimesFromForm`, `classEndsAfterMidnight` y `fixedClassOverlap`.
    - `cancelDateError`, con los minutos de ahora: hoy antes de la hora sí, hoy después no.
    - `bookingsOfClassTime`, `bookingsOutsideClassTimes` e `isCancelledClassBooking`.
    - `teacherBusyWithClass` y `sortClassTimes`.
    - `classErrorMessage`: cada código propio, también `invalid_class`, `too_many_classes`, `too_many_cancellations`, `class_changes_limit` y "deadlock detected".
    - `esTime`, `esAt`, `esWeekdayPlural` y `esDate`: iguales a los de SQL, con sábado, domingo, la 1:00 y las 12:00.
    - `canAddService` (R5.5) y `bookingsOverlappingTeacherClass` (R2.6).
    - `canSeeClassesTab`: solo negocios de clases con plan Completa, y no para el Maestro.
  - Código: `services/classes.ts`, `services/roles.ts` y tipos.
  - _Requisitos: R1.1, R1.2, R1.5, R1.6, R1.7, R2.1, R2.2, R2.3, R2.6, R4.2, R4.4, R5.1, R5.3, R5.4, R5.5, R5.7, R6.9, R6.10_

- [ ] 5. Datos
  - Pruebas en `tests/clases-pantallas.test.ts` (leen el archivo): `saveClassTimes` manda un solo `insert` con todas las filas; `createBooking` regresa `professionalId` y `professionalName` (R5.11).
  - Código: funciones en `dataService.ts`.
  - _Requisitos: R1.2, R5.11_

- [ ] 6. Panel: pestaña "Clases", "Mi horario", marcas y Equipo
  - Pruebas en `tests/clases-pantallas.test.ts` (leen los `.tsx`):
    - la pestaña usa `canSeeClassesTab`;
    - "Mi horario" filtra por la ficha del Maestro, y solo con `isClassBusiness`;
    - en Servicios, `class_keeps_capacity` usa `classErrorMessage`;
    - `AdminClasses` lista las citas que se cruzan con `bookingsOverlappingTeacherClass` (R2.6) y muestra en cada clase fija sus próximas fechas canceladas (R4.6);
    - el formulario usa `HourSelect`;
    - quitar la última clase fija muestra el aviso de R2.4;
    - Citas y Recordatorios usan `isCancelledClassBooking`; Recordatorios esconde "Recordar" y "Mandar otra vez" en esas citas y no las cuenta en `pending`;
    - Accesos tiene el texto nuevo de la casilla "Borrar también su ficha", y el mensaje de R6.9 cuando la ficha tiene clases fijas.
  - Código: `AdminClasses.tsx`, `AdminDashboard.tsx`, `AdminReminders.tsx` y `AdminAccess.tsx`.
  - _Requisitos: R1.1, R1.2, R1.8, R2.1, R2.2, R2.3, R2.4, R2.6, R3.1, R4.4, R4.5, R4.6, R6.9_

- [ ] 7. Página de reservas y reagendado en pantalla
  - Pruebas en `tests/clases-pantallas.test.ts`:
    - `BookingPage` pide las clases fijas solo con `isClassBusiness`, y usa `classSlotsFor` y `teacherBusyWithClass`;
    - con los errores de clase fija, vuelve a cargar y regresa al paso de hora, no al paso 'pro' (R5.10);
    - al apartar, el boleto usa el maestro que regresa `createBooking` (R5.11);
    - al reagendar una clase fija no se bloquea por maestro oculto, y el paso de hora no dice "Con <maestro anterior>";
    - `toggleService` usa `canAddService`;
    - la tarjeta del servicio dice "Horario fijo" en clases fijas;
    - después de reagendar, el boleto usa el maestro de `get_my_tickets`;
    - `AdminReschedule` esconde "Con quién" en clases fijas y toma el maestro de la clase fija elegida; en citas libres usa `teacherBusyWithClass`; con `not_a_class_time` vuelve a cargar y regresa a elegir hora.
  - Código: `BookingPage.tsx` y `AdminReschedule.tsx`.
  - _Requisitos: R5.1, R5.3, R5.4, R5.5, R5.7, R5.8, R5.9, R5.10, R5.11_

- [ ] 8. Cierre
  - `npm run checar` en verde (o CI, si en la sesión no se pueden instalar paquetes).
  - PR con la plantilla, el resultado del SQL, los asesores, y la revisión en frío.
  - En la vista previa, con un negocio `demo-*`:
    - una clase con 2 clases fijas (lunes 7:00 con A y miércoles 7:30 p.m. con B) solo se ofrece esos días, y con su maestro;
    - cancelar un lunes la quita ese día, manda el aviso y marca las citas;
    - cambiar de maestro pasa las citas;
    - un Maestro solo ve y cambia las suyas;
    - un servicio normal sigue igual, y no se ofrece a la hora de la clase fija de su maestro.
