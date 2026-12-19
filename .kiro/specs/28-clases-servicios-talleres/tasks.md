# Tareas: Clases, Servicios y Talleres (solo C.A.M.I Interlomas)

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

- [ ] 1. Columnas en la base
  - Prueba en `tests/secciones-base.test.ts`: el bloque `28-clases-servicios-talleres` agrega `services.activity_type` sin default, el check con los tres valores, solo el grant de columna en `services`, y `businesses.activity_sections` con `default false`; no trae `create policy`, funciones ni grants en `businesses`; va después del `revoke all`
  - Prueba SQL en `supabase/pruebas/28-clases-servicios-talleres.sql`: alta sin el dato queda vacía, negocio nuevo en `false`, check (23514), admin cambia lo suyo, anon y admin de otro negocio no cambian nada, Recepción del mismo negocio no (0 filas), nadie `authenticated` cambia `activity_sections` (42501)
  - Código en `supabase/schema.sql`
  - _Requisitos: R1.1, R1.2, R1.3, R6.1, R6.2_

- [ ] 2. Columnas en vivo (con el sí de Adonay), antes de subir código a la vista previa
  - Conteos antes y después (0 actividades con sección, 0 negocios prendidos)
  - Migración `clases_servicios_talleres_28` con el conector y prueba SQL en vivo (se revierte)
  - Asesores de seguridad de Supabase sin alertas nuevas
  - _Requisitos: R6.5, R6.6_

- [ ] 3. Lógica de secciones
  - Prueba en `tests/secciones.test.ts`: `toActivityType` (también `null`), `parseTypeParam` (también valores raros), `sectionsOn`, `countByType`, `typesAt`, `typeCountLabel` (con 0 da "Pronto"), `servicesForTab`, `pickTab`, `pickedByType`, `typeTab`, `typeTitle`, `chosenNote`, `removedNote`
  - Prueba en `tests/secciones-pantallas.test.ts`: `mapBusiness` lleva `activitySections: row.activity_sections === true` y `mapService` lleva `activityType: row.activity_type == null ? null : toActivityType(row.activity_type)`
  - Código en `services/activityTypes.ts`, `types.ts` y `services/dataService.ts`
  - _Requisitos: R1.4, R2.1, R2.3, R2.4, R3.1, R3.2, R3.3, R3.4, R3.5, R3.6, R6.3_

- [ ] 4. Panel: campo "Sección"
  - Prueba en `tests/secciones.test.ts`: `serviceBody` con `true`: `activityType: null` da 'clase', 'servicio' y 'taller' se conservan, uno desconocido da 'clase'; con `false` y un servicio con `activityType: 'servicio'`, `deepEqual` contra un objeto literal escrito en la prueba con las llaves de hoy (`title`, `price`, `duration_minutes`, `description`, `location_id`, y las de clase si el segundo argumento es `true`), sin `activity_type`
  - Prueba en `tests/secciones-pantallas.test.ts`: campo y chip solo con `sectionField` (chip con `service.activityType`), etiqueta ligada, el botón de alta sigue con `setEditingService({})`, `activityType` entra a `newService` solo con `sectionField`, `saveService(..., classFields, sectionField)`
  - Corregir el comentario de la línea 2 de `services/serviceForm.ts`
  - Actualizar `tests/servicios-clases.test.ts:104`, `:106` y `:116` al nuevo argumento, y las llamadas de `serviceBody` con dos argumentos (`:53, 62, 69, 70, 93`) con `false`
  - Código en `services/serviceForm.ts`, `services/dataService.ts` (`saveService`) y `pages/admin/AdminDashboard.tsx`
  - _Requisitos: R4.1, R4.2, R4.3_

- [ ] 5. Inicio
  - Prueba en `tests/secciones-pantallas.test.ts`: la lectura depende de Básica o `sectionsOn`, los tres elementos salen de `ACTIVITY_TYPES`, con 0 no hay enlace y dice "Pronto", `sectionServices` empieza en `null`, el `catch` no lo llena y la sección se pinta solo con `!== null` (ni mientras carga ni si falla), el botón grande no cambia
  - Código en `pages/Home.tsx`
  - _Requisitos: R2.1, R2.2, R2.3, R2.4, R2.5, R2.6_

- [ ] 6. Reservar
  - Prueba en `tests/secciones-pantallas.test.ts`: lee `?tipo=` con `parseTypeParam`, usa `servicesForTab`, `activeTab` calculada en cada render con `pickTab` y solo con `sectionsOn`, tres pestañas con `aria-pressed` y `disabled`, el título usa `typeTitle(activeTab)` y sin secciones sigue "Elige tus servicios", avisos con `chosenNote` y `removedNote` solo con secciones, reagendar sigue empezando en el horario
  - Código en `pages/user/BookingPage.tsx`
  - _Requisitos: R3.1, R3.2, R3.3, R3.4, R3.5, R3.6, R3.7, R3.8_

- [ ] 7. Prender en Cami (con el sí de Adonay), con la vista previa lista
  - `update` de `design.md` (se revierte si no es 1 fila)
  - _Requisitos: R5.1, R6.4_

- [ ] 8. Cierre
  - `npm run checar` en verde
  - PR con la plantilla, SQL para deshacer R5.1, orden de aplicación (R6.5), conteos y resultado de los asesores; revisión en frío
  - En la vista previa, **solo mirar**: no se reserva ni se guarda nada en el panel de Cami (son datos de un cliente real y las actividades las acomoda Violeta). Resultado esperado mientras ella no acomode nada: "Clases" con "13 clases", y "Servicios" y "Talleres" con "Pronto" y apagados; eso es lo correcto, no hay que clasificar nada. En Reservar: título "Elige tus clases", pestaña "Clases" elegida (`aria-pressed`), "Servicios · pronto" y "Talleres · pronto" deshabilitadas y las 13 actividades en la lista; con `?tipo=servicio` se queda en Clases y `?tipo=xyz` se ignora. En el panel: solo si Adonay tiene su propio acceso a Cami, se abre una actividad para ver el campo "Sección" sin presionar "Guardar"; nunca con la cuenta de Violeta; si no hay acceso propio, se comprueba después del merge junto con R4.4. `pole-essence` y la demo de barbería se ven como hoy
  - R4.4: se comprueba después del merge, con el primer cambio que haga Violeta
  - _Requisitos: R4.4_
