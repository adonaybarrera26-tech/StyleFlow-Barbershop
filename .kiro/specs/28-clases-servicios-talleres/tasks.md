# Tareas: Clases, Servicios y Talleres

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

- [ ] 1. Columna en la base
  - Prueba en `tests/secciones-base.test.ts`: el bloque `28-clases-servicios-talleres` agrega la columna con default 'clase', el check con los tres valores y solo el grant de columna; no trae `create policy` ni funciones
  - Prueba SQL en `supabase/pruebas/28-clases-servicios-talleres.sql`: default, check (23514), admin cambia lo suyo, anon y admin de otro negocio no cambian nada
  - Código en `supabase/schema.sql`
  - _Requisitos: R1.1, R1.2, R6.1, R6.2_

- [ ] 2. Lógica de secciones
  - Prueba en `tests/secciones.test.ts`: `toActivityType`, `parseTypeParam` (también valores raros), `typesWithActivities`, `usesActivitySections`, `typeCountLabel`, `typeTitle`, `typeTab`, `startType`
  - Código en `services/activityTypes.ts`, `types.ts` y `mapService` de `services/dataService.ts`
  - _Requisitos: R1.3, R2.1, R2.3, R3.1, R3.2, R3.3, R3.4, R6.3_

- [ ] 3. Panel: campo "Sección"
  - Prueba en `tests/secciones.test.ts`: `serviceBody` manda `activity_type` solo con `sectionField`
  - Prueba en `tests/secciones-pantallas.test.ts`: etiqueta ligada, opción por defecto, chip en la lista
  - Código en `services/serviceForm.ts` y `pages/admin/AdminDashboard.tsx`
  - _Requisitos: R4.1, R4.2, R4.3_

- [ ] 4. Inicio
  - Prueba en `tests/secciones-pantallas.test.ts`: los enlaces se arman con la lista fija, la sección depende de `usesActivitySections`, el `catch` no pinta nada, el botón grande no cambia
  - Código en `pages/Home.tsx`
  - _Requisitos: R2.1, R2.2, R2.3, R2.4, R2.5_

- [ ] 5. Reservar
  - Prueba en `tests/secciones-pantallas.test.ts`: lee `?tipo=` con `parseTypeParam`, filtra por pestaña, no vacía lo elegido al cambiar, reagendar sigue empezando en el horario
  - Código en `pages/user/BookingPage.tsx`
  - _Requisitos: R3.1, R3.2, R3.3, R3.4, R3.5_

- [ ] 6. Seguridad y datos en vivo (con el sí de Adonay en cada paso)
  - Aplicar la columna con el conector (migración `clases_servicios_talleres_28`) y correr la prueba SQL en vivo
  - Clasificar "Servicio SPA" y "Belleza" de cami-interlomas (R5.1, R6.4)
  - Asesores de seguridad de Supabase sin alertas nuevas
  - _Requisitos: R5.1, R6.4, R6.5_

- [ ] 7. Cierre
  - `npm run checar` en verde
  - PR con la plantilla y revisión en frío
  - Criterios probados en la vista previa con `demo-pole` (secciones con datos temporales, que se quitan al terminar) o con cami-interlomas ya clasificada
