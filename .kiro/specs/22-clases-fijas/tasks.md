# Tareas: clases con horario fijo semanal

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit. Se empieza cuando #21 (ya unido) y #23 estén en main, en una rama nueva desde main.

**Orden de construcción:** primero #23, luego #22 (esta), luego #24 (tarjeta de lealtad). Las tres tocan `supabase/schema.sql`, `pages/admin/AdminDashboard.tsx` y `services/dataService.ts`, así que cada una sale de main con la anterior ya unida, para no pelear con los mismos archivos. Cuando se haga #24, su conteo de visitas NO deberá contar las citas de fechas canceladas de clases fijas (R4.4): esas citas siguen apartadas, pero la clase no se dio. Las pruebas que importan código solo importan módulos sin imports (`services/classes.ts`, `services/roles.ts`); las de pantallas leen los archivos como texto. El SQL de prueba va en `supabase/pruebas/22-clases-fijas.sql`, con el formato de `design.md`, y su resultado se pega en el PR.

- [x] 1. Tablas, permisos y disparadores de captura
  - Pruebas:
    - `tests/clases-base.test.ts` (lee `schema.sql`): tablas, `check`, `unique`, `on delete no action`, los giros del bloque iguales a `CLASS_CATEGORIES`, RLS, políticas, `revoke` y `grant` exactos, `search_path`, candado, límites y que no haya columnas de clientes.
    - SQL, con sesiones simuladas: R1.2 (sin lugares: `class_needs_capacity`; vaciar lugares con clases fijas: `class_keeps_capacity`, con candado), borrar un negocio de prueba con clases fijas, R1.3 a R1.8 (incluye `class_duplicate`, `one_change_at_a_time`, y el texto exacto de `class_overlap` a las 7:00 a.m. y a la 1:00 p.m.: "… a la 1:00 p.m. ese día."), R3.2, R3.3, R6.4, R6.5 y R6.7, una clase fija en `demo-barberia` (giro que no es de clases) y otra en `demo-pole-basica` (plan Básica): las dos dan `invalid_class`. Incluye positivos: Recepción crea; el Maestro crea lo suyo; varios días en un solo `insert`, que se rechaza completo si un día falla; sucursal efectiva (R1.3, R1.4): negocio con una sola sucursal y clase sin sucursal, con un maestro de esa sucursal y con uno sin sucursal, se guarda; negocio sin sucursales, con maestro sin sucursal, se guarda; negocio con dos sucursales y clase sin sucursal da `class_needs_location` (no `teacher_not_available`).
  - Código: tablas, `class_times_guard`, `services_keep_class_capacity`, `can_edit_class` y políticas.
  - _Requisitos: R1.2, R1.3, R1.4, R1.5, R1.6, R1.7, R1.8, R3.2, R3.3, R6.4, R6.5, R6.6, R6.7, R6.9_

- [x] 2. Cambios de maestro y de día, y cancelaciones
  - Pruebas:
    - SQL:
      - al cambiar de maestro pasan solo las citas próximas de esa clase fija y de ese negocio (buscadas con `services @>`): no las de otra clase fija del mismo servicio, ni las de hoy que ya pasaron; una cita vieja que junta la clase con otro servicio sí pasa y cuenta en N (R2.1);
      - al cambiar de día se quitan sus fechas canceladas próximas: las futuras y la de hoy cuya hora (la de antes del cambio) no llega; la de ayer y la de hoy cuya hora ya llegó se quedan (R2.5);
      - al cambiar solo la hora, las fechas canceladas próximas siguen ahí, sin aviso (R2.8);
      - la fecha cancelada próxima 501 de un negocio da `too_many_cancellations`; una fecha pasada no cuenta en el límite. Las 500 se siembran en varias clases fijas, en tandas de 30, borrando `class_notices` del negocio de prueba entre tandas para no topar con R6.10, dentro del bloque que se revierte (R6.7);
      - `class_cancellations_guard` (R4.1, R4.2: hoy antes de la hora sí; hoy después de la hora no; ayer no; otro día no);
      - cancelar otra vez la misma fecha da `class_already_cancelled`, sin aviso y sin gastar el tope (R4.7);
      - reactivar una fecha de ayer, o de hoy cuya hora ya llegó, da `invalid_restore_date`, sin borrar, sin aviso y sin gastar el tope; reactivar una fecha próxima sí (R4.8);
      - `es_time`, `es_at`, `es_weekday_plural`, `es_date`, `class_teacher_change_notice`, `class_cancel_notice` y `class_restore_notice`: textos exactos con 0, 1 y 3, en sábado, domingo y a la 1:00, sin nombres (R2.1, R4.3, R4.5, R6.6);
      - con un chat de prueba, `net.http_request_queue`: reactivar a mano manda 1 aviso; cambiar el día, quitar la clase fija y borrar el servicio mandan 0 (R4.5);
      - el aviso 31 en 10 minutos se rechaza con `class_changes_limit` sin guardar; también en una sola petición: `insert` de 31 fechas, `update` del maestro de 31 filas y `delete` de 31 fechas; y reactivar con el tope lleno (R6.10).
    - Antes de construir: lista de los disparadores de `bookings` que corren al cambiar `professional_id`, anotada en el PR.
  - Código: `class_times_after_change`, `class_cancellations_guard` (primero `for update` de la fila, luego el candado), `class_cancellations_before_delete`, los dos disparadores de avisos, las funciones de texto, `class_notices` y `class_notices_left`.
  - _Requisitos: R2.1, R2.5, R2.8, R4.1, R4.2, R4.3, R4.5, R4.7, R4.8, R6.7, R6.10_

- [x] 3. Reservas y reagendado en el servidor
  - Antes: `supabase/respaldos/22-antes.sql`, con `pg_get_functiondef` de `create_booking`, `reschedule_booking_core`, `reschedule_my_booking` y `remove_business_admin`.
  - Pruebas:
    - SQL:
      - `not_a_class_time` (hora que no es clase fija, fecha cancelada, maestro oculto, clase sin lugares) y `class_alone`;
      - sucursal efectiva al apartar (R1.4, R6.1): negocio con una sucursal y clase sin sucursal con clases fijas; se agrega una segunda sucursal activa, y apartar en cualquiera de las dos da `not_a_class_time`; clase de la sucursal A pedida con `p_location` de la B da `not_a_class_time`; clase fija de otro negocio con el mismo servicio no se encuentra (el `for share` filtra por `business_id`);
      - una clase fija de hoy cuya hora ya llegó da `past_time` al apartar, con `reschedule_my_booking` y con `reschedule_booking_core`; una de hoy que todavía no llega sí se aparta (R5.12);
      - una clase fija llena da `slot_taken`, y un celular con `max_bookings_per_phone` citas no la aparta (`too_many_bookings`) (R6.8);
      - maestro A por defecto y clase fija del miércoles con B, con `p_professional` = A y con `p_professional` = null: la cita queda con B (R6.3);
      - clase fija fuera del horario general y en un día de descanso del negocio (R5.6);
      - cupo con dos maestros (R5.2): la misma clase fija, con capacidad 2, una cita con el maestro A y otra con el B esa fecha a esa hora; la tercera da `slot_taken`. Y una cita vieja que junta la clase con otro servicio también cuenta;
      - servicio de cita libre cruzado con la clase fija del maestro: `slot_taken` (R5.7);
      - servicio normal igual que antes (R5.8);
      - reagendar solo a otra clase fija y con el maestro nuevo, también desde un maestro oculto, y el aviso nombra al maestro nuevo (con `net.http_request_queue`) (R5.9);
      - `remove_business_admin` con "borrar ficha" en un Maestro con clases fijas: se quita el acceso y la ficha se queda (R6.9);
      - `has_function_privilege` de `create_booking` igual que antes (hoy falso para `anon` y `authenticated`), y una cita normal guarda `whatsapp` y `professionalId` (R6.8).
    - `tests/clases-base.test.ts`: el bloque trae, después de cada parche, la comprobación de lo que debe seguir (`rate_limited`, `slot_taken`, `whatsapp`, `professionalId`, `invalid_professional`, `array[v_old.professional_id`), el bloque del celular idéntico al de antes, ningún salto `-- 22: salto` abierto a través de él (los de horarios se cierran antes; el del ciclo "Cupo por clase" se abre después), el ciclo "Cupo por clase" dentro de un salto y el conteo de la clase fija después de los candados `bookings:` y `class:`, el `for share` de `class_times` con `business_id = p_business` en una consulta sin `class_cancellations` y la revisión de la cancelación en una consulta aparte, y `has_function_privilege` comparado antes y después; no trae `drop function` ni `grant execute`; sus anclas se cuentan (R6.8).
  - Código: parches con anclas, en el estilo de las secciones 20 y 21, leyendo `class_times` en dos pasos (primero `for share` de la fila; luego, en otra consulta, la cancelación, el maestro activo, los lugares y la sucursal efectiva), con `past_time` en el paso de clase fija y el candado `class:` antes del conteo.
  - Asesores de seguridad sin alertas nuevas.
  - _Requisitos: R1.4, R5.2, R5.6, R5.7, R5.8, R5.9, R5.12, R6.1, R6.2, R6.3, R6.8_

- [x] 4. Lógica de clases fijas
  - Pruebas en `tests/clases.test.ts`:
    - `weekdayOf`: fecha local y 0 = domingo.
    - `hasFixedTimes` y `classSlotsFor`: días sin clase, orden, cancelada fuera, maestro oculto fuera, maestro por día; hoy, con los minutos de ahora, la clase que ya empezó (a la hora y después) fuera y la que todavía no llega dentro; otro día, todas (R5.12); clase sin sucursal con 2 sucursales activas, o de otra sucursal que la elegida, sin horas (R1.4).
    - `classLocationOf`: clase con sucursal; sin sucursal con 0, 1 y 2 sucursales activas (la última da `{ ok: false }`) (R1.4).
    - `mexicoNow`: con una fecha fija en UTC da el día y los minutos de Ciudad de México (también cerca de la medianoche).
    - `classTimesFromForm` (sin días: "Elige al menos un día.", R1.9), `classEndsAfterMidnight` y `fixedClassOverlap`.
    - `cancelDateError`, con los minutos de ahora: hoy antes de la hora sí, hoy después no.
    - `bookingsOfClassTime`, `bookingsOutsideClassTimes` e `isCancelledClassBooking`.
    - `teacherBusyWithClass` y `sortClassTimes`.
    - `classErrorMessage`: cada código propio, también `invalid_class`, `too_many_classes` y `too_many_cancellations` con sus textos exactos (R6.5, R6.7), `class_changes_limit`, `class_already_cancelled`, `invalid_restore_date`, `past_time`, "deadlock detected", el error de RLS (`new row violates row-level security policy`) y `not_saved` (R3.4).
    - `teacherCanEditClass`: clase fija y servicio con su nombre sí; solo la clase fija con su nombre no (R3.4).
    - `fixedClassesNotice`: servicio y maestro, con 0, 1 y 3 clases fijas y 0, 1 y 3 citas próximas; sin clases fijas da `null` (R2.7).
    - `esTime`, `esAt`, `esWeekdayPlural` y `esDate`: iguales a los de SQL, con sábado, domingo, la 1:00 y las 12:00.
    - `canAddService` (R5.5) y `bookingsOverlappingTeacherClass` (R2.6): al crear, con la clase fija cambiada de día o de hora, y con el maestro nuevo.
    - `isCancelledClassBooking` con una cita de hace 10 días cuya fecha está cancelada: lleva la marca (R4.4).
    - `canSeeClassesTab`: solo negocios de clases con plan Completa, y no para el Maestro.
  - Código: `services/classes.ts`, `services/roles.ts` y tipos.
  - _Requisitos: R1.1, R1.2, R1.4, R1.5, R1.6, R1.7, R1.9, R2.1, R2.2, R2.3, R2.6, R2.7, R3.4, R4.2, R4.4, R4.7, R4.8, R5.1, R5.3, R5.4, R5.5, R5.7, R5.12, R6.5, R6.7, R6.9, R6.10_

- [ ] 5. Datos
  - Pruebas en `tests/clases-pantallas.test.ts` (leen el archivo): `saveClassTimes` manda un solo `insert` con todas las filas; `getClassCancellations` recibe la fecha desde la que trae (`fromKey`); `createBooking` regresa `professionalId` y `professionalName` (R5.11).
  - Código: funciones en `dataService.ts`.
  - _Requisitos: R1.2, R4.4, R5.11_

- [ ] 6. Panel: pestaña "Clases", "Mi horario", marcas y Equipo
  - Pruebas en `tests/clases-pantallas.test.ts` (leen los `.tsx`):
    - la pestaña usa `canSeeClassesTab`;
    - "Mi horario" filtra por la ficha del Maestro, y solo con `isClassBusiness`;
    - en Servicios, `class_keeps_capacity` usa `classErrorMessage`;
    - `AdminClasses` lista las citas que se cruzan con `bookingsOverlappingTeacherClass` al crear, al cambiar el día o la hora y al cambiar el maestro (R2.6), y muestra en cada clase fija sus próximas fechas canceladas (R4.6);
    - después de cambiar el maestro, `AdminClasses` dice cuántas citas pasaron y las lista, cada una con su botón de WhatsApp (R2.1);
    - antes de guardar un cambio de solo hora con fechas canceladas próximas, `AdminClasses` muestra "Las fechas canceladas siguen canceladas con la hora nueva." (R2.8);
    - `AdminClasses` marca "Maestro oculto" en las clases fijas con maestro inactivo (R6.9) y "Necesita sucursal" con `classLocationOf` (R1.4);
    - el panel pide `getClassCancellations` desde hoy menos 60 días, para la marca de R4.4 en citas pasadas recientes;
    - el formulario usa `HourSelect`;
    - quitar la última clase fija muestra el aviso de R2.4;
    - Citas y Recordatorios usan `isCancelledClassBooking`; Recordatorios esconde "Recordar" y "Mandar otra vez" en esas citas y no las cuenta en `pending`;
    - Accesos sigue con "Borrar también su ficha de Equipo (<Nombre>)." y, en negocios de clases, la línea chica nueva ("Si ya tuvo citas o tiene clases fijas, …"); y el mensaje de R6.9 cuando la ficha tiene clases fijas;
    - `AdminClasses` muestra los textos de lista vacía de R1.10 ("Clases") y R3.5 ("Mi horario"), y el error de `classTimesFromForm` al guardar sin días (R1.9);
    - en "Mi horario", los botones de cambiar, quitar, cancelar y reactivar solo salen con `teacherCanEditClass` (R3.4);
    - los errores de guardar en `AdminClasses` pasan por `classErrorMessage` (R3.4);
    - la ventana "Eliminar servicio" muestra `fixedClassesNotice('servicio', …)`, y `AdminProfessionals` pregunta con `fixedClassesNotice('maestro', …)` antes de ocultar una ficha con clases fijas (R2.7).
  - Código: `AdminClasses.tsx`, `AdminDashboard.tsx`, `AdminProfessionals.tsx`, `AdminReminders.tsx` y `AdminAccess.tsx`.
  - _Requisitos: R1.1, R1.2, R1.4, R1.8, R1.9, R1.10, R2.1, R2.2, R2.3, R2.4, R2.6, R2.7, R2.8, R3.1, R3.4, R3.5, R4.4, R4.5, R4.6, R6.9_

- [ ] 7. Página de reservas y reagendado en pantalla
  - Pruebas en `tests/clases-pantallas.test.ts`:
    - `BookingPage` pide las clases fijas solo con `isClassBusiness`, y usa `classSlotsFor` (con los minutos de ahora de `mexicoNow`, R5.12, y la sucursal de `classLocationOf`, R1.4) y `teacherBusyWithClass`;
    - en la tira de fechas, los días sin clase fija dicen "Sin clase" (R5.1, R5.4);
    - la carga de clases fijas y fechas canceladas va dentro del `try` de `initData`, así una falla llama a `setLoadError(true)` y no regresa a la cuadrícula de horas (R5.13);
    - en una clase fija que cae en día de descanso del negocio o del maestro, la página no muestra "El negocio está cerrado este día." ni "<Maestro> no atiende este día.": el camino de clase fija no usa `isDayOff` (R5.6);
    - con los errores de clase fija (`not_a_class_time`, `past_time`, `teacher_not_available`, `invalid_professional`), vuelve a cargar y regresa al paso de hora, no al paso 'pro' (R5.10, R5.12);
    - al apartar, el boleto usa el maestro que regresa `createBooking` (R5.11);
    - al reagendar una clase fija no se bloquea por maestro oculto, y el paso de hora no dice "Con <maestro anterior>";
    - `toggleService` usa `canAddService`;
    - la tarjeta del servicio dice "Horario fijo" en clases fijas;
    - después de reagendar, el boleto usa el maestro de `get_my_tickets`;
    - `AdminReschedule` esconde "Con quién" en clases fijas y toma el maestro de la clase fija elegida; en citas libres usa `teacherBusyWithClass`; con `not_a_class_time` o `past_time` vuelve a cargar y regresa a elegir hora.
  - Código: `BookingPage.tsx` y `AdminReschedule.tsx`.
  - _Requisitos: R1.4, R5.1, R5.3, R5.4, R5.5, R5.6, R5.7, R5.8, R5.9, R5.10, R5.11, R5.12, R5.13_

- [ ] 8. Cierre
  - `npm run checar` en verde (o CI, si en la sesión no se pueden instalar paquetes).
  - PR con la plantilla, el resultado del SQL, los asesores, y la revisión en frío.
  - En la vista previa, con un negocio `demo-*`:
    - una clase con 2 clases fijas (lunes 7:00 con A y miércoles 7:30 p.m. con B) solo se ofrece esos días, y con su maestro;
    - cancelar un lunes la quita ese día, manda el aviso y marca las citas;
    - cambiar de maestro pasa las citas;
    - un Maestro solo ve y cambia las suyas;
    - un servicio normal sigue igual, y no se ofrece a la hora de la clase fija de su maestro.
