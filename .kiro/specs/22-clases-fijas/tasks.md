# Tareas: clases con horario fijo semanal

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit. Se empieza cuando #21 (ya unido) y #23 estén en main, en una rama nueva desde main. El SQL de prueba va en `supabase/pruebas/22-clases-fijas.sql`, con el formato de `design.md`, y su resultado se pega en el PR.

- [ ] 1. Tablas, permisos y disparadores de captura
  - Pruebas:
    - `tests/clases-base.test.ts` (lee `schema.sql`): tablas, `check`, `unique`, `on delete restrict`, RLS, políticas, `revoke` y `grant` exactos, `search_path`, candado, límites y que no haya columnas de clientes.
    - SQL, con sesiones simuladas: R1.2 (sin lugares, y vaciar lugares con clases fijas), R1.3 a R1.8 (incluye `class_duplicate` y `one_change_at_a_time`), R3.2, R3.3, R6.4, R6.5 y R6.7, y una clase fija en `demo-barberia` (rechazada). Incluye positivos: Recepción crea; el Maestro crea lo suyo; varios días en un solo `insert`, que se rechaza completo si un día falla.
  - Código: tablas, `class_times_guard`, `services_keep_class_capacity`, `can_edit_class` y políticas.
  - _Requisitos: R1.2, R1.3, R1.4, R1.5, R1.6, R1.7, R1.8, R3.2, R3.3, R6.4, R6.5, R6.6, R6.7, R6.9_

- [ ] 2. Cambios de maestro y de día, y cancelaciones
  - Pruebas:
    - SQL:
      - al cambiar de maestro pasan solo las citas próximas de esa clase fija y de ese negocio: no las de otra clase fija del mismo servicio, ni las de hoy que ya pasaron (R2.1);
      - al cambiar de día se quitan sus fechas canceladas (R2.5);
      - `class_cancellations_guard` (R4.1, R4.2: hoy sí, ayer no, otro día no);
      - `class_cancel_notice` y `class_restore_notice`, con los textos exactos con 0, 1 y 3, y sin nombres (R4.3, R4.5, R6.6).
    - Antes de construir: lista de los disparadores de `bookings` que corren al cambiar `professional_id`, anotada en el PR.
  - Código: `class_times_after_change`, `class_cancellations_guard`, los dos disparadores de avisos, `class_cancel_notice` y `class_restore_notice`.
  - _Requisitos: R2.1, R2.5, R4.1, R4.2, R4.3, R4.5_

- [ ] 3. Reservas y reagendado en el servidor
  - Antes: `supabase/respaldos/22-antes.sql`, con `pg_get_functiondef` de `create_booking`, `reschedule_booking_core`, `reschedule_my_booking` y `remove_business_admin`.
  - Pruebas:
    - SQL:
      - `not_a_class_time` (hora que no es clase fija, fecha cancelada, maestro oculto) y `class_alone`;
      - maestro A por defecto y clase fija del miércoles con B, con `p_professional` = A y con `p_professional` = null: la cita queda con B (R6.3);
      - clase fija fuera del horario general (R5.6);
      - cupo con dos maestros (R5.2);
      - servicio de cita libre cruzado con la clase fija del maestro: `slot_taken` (R5.7);
      - servicio normal igual que antes (R5.8);
      - reagendar solo a otra clase fija y con el maestro nuevo, y el aviso nombra al maestro nuevo (R5.9);
      - `remove_business_admin` con "borrar ficha" en un Maestro con clases fijas: se quita el acceso y la ficha se queda (R6.9);
      - `has_function_privilege('anon', create_booking)` sigue en falso, y una cita normal guarda `whatsapp` y `professionalId` (R6.8).
    - `tests/clases-base.test.ts`: el bloque trae, después de cada parche, la comprobación de lo que debe seguir (`rate_limited`, `whatsapp`, `professionalId`, `invalid_professional`, `array[v_old.professional_id`) y la de `has_function_privilege`; no trae `drop function` ni `grant execute` a `anon`; sus anclas se cuentan (R6.8).
  - Código: parches con anclas, en el estilo de las secciones 20 y 21, con `for share` al leer `class_times`.
  - Asesores de seguridad sin alertas nuevas.
  - _Requisitos: R5.2, R5.6, R5.7, R5.8, R5.9, R6.1, R6.2, R6.3, R6.8_

- [ ] 4. Lógica de clases fijas
  - Pruebas en `tests/clases.test.ts`:
    - `weekdayOf`: fecha local y 0 = domingo.
    - `hasFixedTimes` y `classSlotsFor`: días sin clase, orden, cancelada fuera, maestro oculto fuera, maestro por día.
    - `classTimesFromForm`, `classEndsAfterMidnight` y `fixedClassOverlap`.
    - `cancelDateError`.
    - `bookingsOfClassTime`, `bookingsOutsideClassTimes` e `isCancelledClassBooking`.
    - `teacherBusyWithClass` y `sortClassTimes`.
    - `classErrorMessage`: cada código propio.
    - `canAddService` (R5.5) y `bookingsOverlappingTeacherClass` (R2.6).
    - `canSeeClassesTab`: solo negocios de clases con plan Completa, y no para el Maestro.
  - Código: `services/classes.ts`, `services/access.ts` y tipos.
  - _Requisitos: R1.1, R1.2, R1.5, R1.6, R1.7, R2.1, R2.2, R2.3, R2.6, R4.2, R4.4, R5.1, R5.3, R5.4, R5.5, R5.7, R6.9_

- [ ] 5. Datos
  - Prueba en `tests/clases-pantallas.test.ts`: `saveClassTimes` manda un solo `insert` con todas las filas.
  - Código: funciones en `dataService.ts`.
  - _Requisitos: R1.2_

- [ ] 6. Panel: pestaña "Clases", "Mi horario", marcas y Equipo
  - Pruebas en `tests/clases-pantallas.test.ts` (leen los `.tsx`):
    - la pestaña usa `canSeeClassesTab`;
    - "Mi horario" filtra por la ficha del Maestro;
    - el formulario usa `HourSelect`;
    - quitar la última clase fija muestra el aviso de R2.4;
    - Citas y Recordatorios usan `isCancelledClassBooking`, y Recordatorios esconde "Recordar" en esas citas;
    - Accesos tiene el texto nuevo de la casilla "Borrar también su ficha".
  - Código: `AdminClasses.tsx`, `AdminDashboard.tsx`, `AdminReminders.tsx` y `AdminAccess.tsx`.
  - _Requisitos: R1.1, R1.8, R2.1, R2.2, R2.3, R2.4, R3.1, R4.4, R4.5, R4.6, R6.9_

- [ ] 7. Página de reservas y reagendado en pantalla
  - Pruebas en `tests/clases-pantallas.test.ts`:
    - `BookingPage` usa `classSlotsFor` y `teacherBusyWithClass`;
    - `toggleService` usa `canAddService`;
    - la tarjeta del servicio dice "Horario fijo" en clases fijas;
    - después de reagendar, el boleto usa el maestro de `get_my_tickets`;
    - `AdminReschedule` fija "Con quién" en la clase fija.
  - Código: `BookingPage.tsx` y `AdminReschedule.tsx`.
  - _Requisitos: R5.1, R5.3, R5.4, R5.5, R5.7, R5.9_

- [ ] 8. Cierre
  - `npm run checar` en verde (o CI, si en la sesión no se pueden instalar paquetes).
  - PR con la plantilla, el resultado del SQL, los asesores, y la revisión en frío.
  - En la vista previa, con un negocio `demo-*`:
    - una clase con 2 clases fijas (lunes 7:00 con A y miércoles 7:30 p.m. con B) solo se ofrece esos días, y con su maestro;
    - cancelar un lunes la quita ese día, manda el aviso y marca las citas;
    - cambiar de maestro pasa las citas;
    - un Maestro solo ve y cambia las suyas;
    - un servicio normal sigue igual, y no se ofrece a la hora de la clase fija de su maestro.
