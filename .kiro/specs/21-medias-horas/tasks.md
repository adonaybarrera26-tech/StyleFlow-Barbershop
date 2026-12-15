# Tareas: horarios a la media hora

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

- [ ] 1. Opciones de hora cada media hora
  - Prueba en `tests/hours.test.ts`:
    - `test('R1.1 — …')`: 48 opciones sin repetir, primera 00:00, última 23:30, 07:30 y 19:30 incluidas, en orden
    - `test('R1.2 — …')`: 07:15 entra entre 07:00 y 07:30; 07:30 no se repite; `''`, `null` y `'24:00'` no se agregan
  - Código: `hourOptions` en `services/hours.ts`; `HourSelect` la usa; la Configuración usa `HourSelect`
  - _Requisitos: R1.1, R1.2_

- [ ] 2. Validar y limpiar las horas en las tres pantallas
  - Prueba en `tests/hours.test.ts`:
    - `test('R1.3 — …')`: cierre igual o antes que apertura con `'apertura'` y salida antes que entrada con `'entrada'` dan cada uno su mensaje
    - `test('R1.4 — …')`: descanso a medias y descanso al revés dan sus dos mensajes; un horario válido de 7:30 a.m. a 9:00 p.m. da `''`
    - `test('R1.5 — …')`: `cleanWorkHours` convierte `''` en `null` y deja las horas válidas igual
  - Código: `validateWorkHours` y `cleanWorkHours` en `services/hours.ts`; las usan `handleSaveSettings`, Sucursales y Equipo
  - _Requisitos: R1.3, R1.4, R1.5_

- [ ] 3. Horarios y textos a la media hora
  - Pruebas en `tests/slots.test.ts`:
    - `test('R2.1 — …')`: maestro de 19:30 a 21:00 con intervalo 60 → 19:30 y 20:30
    - `test('R2.3 — …')`: entrada 07:30, descanso de 14:00 a 15:00, salida 17:00, intervalo 60 → 07:30 … 13:30, 15:00, 16:00
    - Las pruebas actuales de descanso siguen pasando sin cambios
  - Prueba en `tests/format.test.ts`: `test('R2.2 — …')`: 19:30 → "7:30 p.m." y 07:30 → "7:30 a.m."
  - Código: en `generateTimeSlots`, seguir desde el fin del descanso
  - _Requisitos: R2.1, R2.2, R2.3_

- [ ] 4. Seguridad en la base
  - Prueba en `tests/horas-base.test.ts` (lee `supabase/schema.sql`):
    - `test('R3.2 — …')`: las reglas de formato de las 3 tablas usan la expresión estricta en sus 4 columnas
    - `test('R3.3 — …')`: las reglas de orden tienen todas sus condiciones
    - `test('R3.4 — …')`: siguen `slot_interval between 5 and 240` en `settings` y `locations`
    - `test('R3.1, R3.5 — …')`: el bloque nuevo no trae `policy`, `grant`, `revoke`, `update`, `insert` ni `delete`
  - Código: bloque nuevo en `supabase/schema.sql` y la misma migración en Supabase
  - En Supabase:
    - Comprobación SQL que se revierte, sobre un negocio `demo-*`, con todos los casos de `design.md`
    - Conteo y valores de horarios de las 3 tablas antes y después: iguales
    - Asesores de seguridad sin alertas nuevas
  - _Requisitos: R3.1, R3.2, R3.3, R3.4, R3.5_

- [ ] 5. Cierre
  - `npm run checar` en verde
  - PR con la plantilla y revisión en frío
  - En la vista previa, con un negocio `demo-*`:
    - Un maestro con entrada 7:30 p.m. aparece a las 7:30 p.m. en la página de reservas
    - La Configuración se guarda con "Sin descanso"
    - Un cierre antes de la apertura muestra el mensaje
