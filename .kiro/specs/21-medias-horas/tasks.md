# Tareas: horarios a la media hora y citas cada 30 minutos

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

- [ ] 1. Opciones de hora cada media hora
  - Prueba en `tests/hours.test.ts`: `test('R1.1 — …')` (48 opciones, primera 00:00, última 23:30, 07:30 incluida) y `test('R1.2 — …')` (07:15 entra en su lugar; una hora inválida no se agrega)
  - Código: `hourOptions` en `services/hours.ts`; `HourSelect` la usa
  - _Requisitos: R1.1, R1.2_

- [ ] 2. Validar las horas de la Configuración
  - Prueba en `tests/hours.test.ts`: `test('R1.3 — …')` y `test('R1.4 — …')` con cierre igual o antes que apertura, descanso a medias y descanso al revés; y un caso válido con 7:30
  - Código: `validateWorkHours` en `services/hours.ts`; la usan `handleSaveSettings`, Sucursales y Equipo
  - _Requisitos: R1.3, R1.4_

- [ ] 3. Selector de intervalo en Configuración
  - Prueba en `tests/hours.test.ts`: `test('R3.1 — …')` (15, 30, 60, 90, 120) y `test('R3.3 — …')` (20 se agrega en orden)
  - Código: `slotIntervalOptions` en `services/hours.ts`; selector en `AdminDashboard.tsx`, visible si `hasAgenda && !tours`
  - _Requisitos: R3.1, R3.3, R3.4_

- [ ] 4. Horarios y textos a la media hora
  - Pruebas en `tests/slots.test.ts`: `test('R2.1 — …')` (maestro 19:30–21:00, intervalo 60 → 19:30 y 20:30) y `test('R3.2 — …')` (intervalo 30 → 07:00, 07:30, 08:00); en `tests/format.test.ts`: `test('R2.2 — …')` (19:30 → "7:30 p.m.", 07:30 → "7:30 a.m.")
  - Código: ninguno si ya pasan (fijan lo que ya funciona)
  - _Requisitos: R2.1, R2.2, R3.2_

- [ ] 5. Seguridad
  - SQL: bloque nuevo en `supabase/schema.sql` y migración en Supabase con `settings_times_format` y `settings_times_order`
  - Comprobación en Supabase, dentro de un bloque que se revierte y sobre un negocio `demo-*`: "25:00", "7:3", cierre antes de apertura, descanso a medias y intervalo 1 se rechazan; una hora 07:30 válida se acepta
  - Conteo de filas de `settings` y sus valores antes y después de la migración: iguales
  - El diff no toca políticas RLS ni `grant`; asesores de seguridad de Supabase sin alertas nuevas
  - _Requisitos: R4.1, R4.2, R4.3, R4.4, R4.5_

- [ ] 6. Cierre
  - `npm run checar` en verde
  - PR con la plantilla y revisión en frío
  - En la vista previa con un negocio `demo-*`: un maestro con entrada 7:30 p.m. aparece a las 7:30 p.m.; el intervalo en 30 da horarios cada media hora
