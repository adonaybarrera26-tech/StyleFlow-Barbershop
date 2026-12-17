# Tareas: Clases, Servicios y Talleres

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

- [ ] 1. Columna en la base
  - Prueba en `tests/secciones-base.test.ts`: el bloque `28-clases-servicios-talleres` agrega la columna con default 'clase', el check con los tres valores y solo el grant de columna; no trae `create policy` ni funciones; va después del `revoke all on public.services`
  - Prueba SQL en `supabase/pruebas/28-clases-servicios-talleres.sql`: default, check (23514), admin cambia lo suyo, anon y admin de otro negocio no cambian nada, Recepción del mismo negocio sí
  - Código en `supabase/schema.sql`
  - _Requisitos: R1.1, R1.2, R6.1, R6.2_

- [ ] 2. Columna en vivo (con el sí de Adonay), antes de subir código que la use
  - Migración `clases_servicios_talleres_28` con el conector y prueba SQL en vivo (se revierte)
  - Asesores de seguridad de Supabase sin alertas nuevas
  - _Requisitos: R6.5, R6.6_

- [ ] 3. Lógica de secciones
  - Prueba en `tests/secciones.test.ts`: `toActivityType`, `parseTypeParam` (también valores raros), `typesInBusiness`, `typesAt`, `sectionsBusiness`, `typeCountLabel`, `servicesForTab`, `startTab`, `tabAfterLocation`, `pickedByType`, `typeTab`, `typeTitle`, `chosenNote`, `removedNote`
  - Prueba en `tests/secciones-pantallas.test.ts`: `mapService` lleva `activityType: toActivityType(row.activity_type)`
  - Código en `services/activityTypes.ts`, `types.ts` y `mapService` de `services/dataService.ts`
  - _Requisitos: R1.3, R2.1, R2.3, R2.4, R3.1, R3.2, R3.3, R3.4, R3.5, R3.6, R6.3_

- [ ] 4. Panel: campo "Sección"
  - Prueba en `tests/secciones.test.ts`: `serviceBody` manda `activity_type` solo con `sectionField`
  - Prueba en `tests/secciones-pantallas.test.ts`: etiqueta ligada, alta nueva en Clase, `newService` lleva `activityType` en `handleSaveService`, chip en la lista, `saveService(..., classFields, sectionField)`
  - Actualizar `tests/servicios-clases.test.ts:104`, `:106` y `:116` al nuevo argumento, y las llamadas de `serviceBody` con dos argumentos (`:53, 62, 69, 70, 93`) con `false`
  - Código en `services/serviceForm.ts`, `services/dataService.ts` (`saveService`) y `pages/admin/AdminDashboard.tsx`
  - _Requisitos: R4.1, R4.2, R4.3_

- [ ] 5. Inicio
  - Prueba en `tests/secciones-pantallas.test.ts`: la lectura depende de `sectionsBusiness` o Básica, los enlaces se arman con `ACTIVITY_TYPES`, el `catch` no pinta nada, el botón grande no cambia
  - Código en `pages/Home.tsx`
  - _Requisitos: R2.1, R2.2, R2.3, R2.4, R2.5, R2.6_

- [ ] 6. Reservar
  - Prueba en `tests/secciones-pantallas.test.ts`: lee `?tipo=` con `parseTypeParam`, usa `servicesForTab`, `activeTab` calculada en cada render con `startTab` y `tabAfterLocation`, el título usa `typeTitle(activeTab)` y sin pestañas sigue "Elige tus servicios", pestañas con `aria-pressed`, avisos con `chosenNote` y `removedNote`, reagendar sigue empezando en el horario
  - Código en `pages/user/BookingPage.tsx`
  - _Requisitos: R3.1, R3.2, R3.3, R3.4, R3.5, R3.6, R3.7, R3.8_

- [ ] 7. Datos de Cami (con el sí de Adonay)
  - Clasificar "Servicio SPA" y "Belleza" con el bloque de `design.md` (se revierte si no son 2 filas)
  - _Requisitos: R5.1, R6.4_

- [ ] 8. Cierre
  - `npm run checar` en verde
  - PR con la plantilla, SQL para deshacer R5.1, orden de aplicación (R6.5) y resultado de los asesores; revisión en frío
  - Criterios probados en la vista previa con cami-interlomas ya clasificada (solo mirar, sin reservar), incluido R4.4 a mano: un cambio de sección se ve al volver a abrir el inicio
  - _Requisitos: R4.4_
