# Diseño: horarios a la media hora

Spec: `requirements.md` de esta carpeta.

## Resumen

Las opciones de los selectores de hora salen de una función pura nueva en `services/hours.ts`, que también agrega una hora guardada válida que no esté en la lista. Todos los selectores de hora usan `HourSelect` (de `AdminLocations.tsx`), que ahora usa esas opciones; la Configuración general deja sus cuatro `select` propios y usa `HourSelect` también. Las tres pantallas validan con una sola función pura que recibe las palabras de cada pantalla. `generateTimeSlots` vuelve a empezar al terminar el descanso. En la base, `settings`, `locations` y `professionals` ganan reglas (`check`) de formato estricto y de orden. El servidor (`create_booking`) y los textos ya manejan minutos: solo se agregan pruebas que lo fijan.

## Cambios

- **Pantallas y componentes:**
  - `pages/admin/AdminLocations.tsx`: `HourSelect` usa `hourOptions(value)` en lugar de `HOURS`. Lo usan Sucursales, Equipo y "Mi horario" (Equipo en modo maestro). Sucursales valida con `validateWorkHours(d, 'apertura')`.
  - `pages/admin/AdminProfessionals.tsx`: valida con `validateWorkHours(d, 'entrada')`.
  - `pages/admin/AdminDashboard.tsx`: Configuración usa `HourSelect` para apertura, cierre y descanso. `handleSaveSettings` pasa los valores por `cleanWorkHours` (vacío → `null`) y por `validateWorkHours(…, 'apertura')` antes de guardar.
- **Lógica:**
  - `services/hours.ts`:
    - `hourOptions(current?: string | null): string[]` → "00:00"…"23:30" cada 30 minutos; si `current` es una hora válida (`^([01][0-9]|2[0-3]):[0-5][0-9]$`) que no está, la agrega en orden. Vacío, `null` o inválido no se agregan.
    - `cleanWorkHours(h)` → mismo objeto con `breakStartTime` y `breakEndTime` en `null` si vienen vacíos.
    - `validateWorkHours(h, words: 'apertura' | 'entrada')` → mensaje de error o `''`. Con `'apertura'`: "La hora de cierre debe ser después de la de apertura."; con `'entrada'`: "La hora de salida debe ser después de la de entrada.". Los dos mensajes del descanso son iguales en las tres pantallas, como hoy.
  - `services/slots.ts`: en `generateTimeSlots`, cuando `t` cae dentro del descanso, salta a `breakEnd` y sigue desde ahí en vez de seguir sumando el intervalo desde la entrada. Con descansos alineados a la cuadrícula (todos los negocios de hoy) el resultado es el mismo.
- **Base de datos:** bloque nuevo al final de `supabase/schema.sql` (idempotente con `drop constraint if exists`) y la misma migración aplicada en Supabase. Expresión de hora válida: `^([01][0-9]|2[0-3]):[0-5][0-9]$`.
  - `settings_times_format`: las 2 horas de trabajo con el formato; las 2 del descanso nulas o con el formato.
  - `settings_times_order`: `work_end > work_start`; `(break_start is null) = (break_end is null)`; si hay descanso, `break_end > break_start`.
  - `locations_times_format` y `professionals_times_format`: las 4 horas nulas o con el formato. Las reglas de formato viejas (`[0-2]…`) se quedan: las nuevas son más estrictas.
  - `locations_times_order` y `professionals_times_order`: `(work_start is null) = (work_end is null)`; si hay horario, `work_end > work_start`; `(break_start is null) = (break_end is null)`; si hay descanso, `break_end > break_start` y hay horario propio (`work_start is not null`).
  - El texto `HH:MM` con ceros a la izquierda se compara bien como texto, así que `>` sirve.
  - Antes de aplicarla se comprobó que todas las filas actuales la cumplen: 18 de `settings`, 11 de `locations` y 14 de `professionals`, sin formato malo, sin horario a medias, sin orden al revés y sin descanso a medias o sin horario.
- **Plan de la migración:**
  - Si `add constraint` falla porque alguna fila cambió desde la comprobación, se detiene y se reporta. No se usa `not valid` y no se corrigen datos de clientes sin su visto bueno (R3.5).
  - La vista previa usa la misma base que producción, así que las reglas entran antes del merge. El panel que hoy está en producción es compatible: ya manda `null` en "Sin descanso" (AdminDashboard.tsx:1479 y 1493) y en Sucursales y Equipo sin horario propio.
  - El alta de clientes (skill `balam-logic-new-client`) debe escribir las horas como `HH:MM` con cero a la izquierda y `null` sin descanso. Si no lo hace, ahora la base lo rechaza con error en vez de guardarlo mal.
  - El bloque nuevo de `schema.sql` va entre dos comentarios, `-- 21-medias-horas: inicio` y `-- 21-medias-horas: fin`, para que su prueba lea solo ese bloque.
  - El SQL de comprobación se guarda en `supabase/pruebas/21-medias-horas.sql`. Cada caso va en su propio sub-bloque que atrapa solo `check_violation` (23514): un error de otro tipo no cuenta como "rechazado". Todo el archivo termina en un error a propósito para que se revierta.
- **Worker:** sin cambios.

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1 | `hourOptions()` da 48 horas sin repetir; `HourSelect` las usa y ya no quedan generadores de 24 horas | `tests/hours.test.ts` y `tests/horas-pantallas.test.ts` (lee los `.tsx`) |
| R1.2 | `hourOptions('07:15')` en su lugar; `hourOptions('07:30')` sigue con 48; `''`, `null` y `'24:00'` no se agregan | `tests/hours.test.ts` |
| R1.3 | `validateWorkHours` con `'apertura'` y `'entrada'`; Configuración, Sucursales y Equipo la llaman | `tests/hours.test.ts` y `tests/horas-pantallas.test.ts` |
| R1.4 | `validateWorkHours`: descanso a medias y al revés | `tests/hours.test.ts` |
| R1.5 | `cleanWorkHours` convierte `''` en `null`; `handleSaveSettings` la llama | `tests/hours.test.ts` y `tests/horas-pantallas.test.ts` |
| R2.1 | `effectiveSchedule` + `generateTimeSlots` con un maestro de 19:30 a 21:00 | `tests/slots.test.ts` |
| R2.2 | `formatTime`, `formatSlot(…, 'en')`, `describeHours` y `format_slot_es` (ya escriben minutos) | `tests/format.test.ts` y `supabase/pruebas/21-medias-horas.sql` (`format_slot_es`) |
| R2.3 | `generateTimeSlots` con descanso fuera de la cuadrícula, entrada dentro del descanso y descanso hasta la salida; las pruebas actuales de descanso siguen igual | `tests/slots.test.ts`, más la consulta en Supabase de horarios no múltiplos del intervalo (hoy: ninguno) |
| R3.1 | El bloque nuevo de `schema.sql` no trae `policy`, `grant`, `revoke`, `update`, `insert` ni `delete` | `tests/horas-base.test.ts` (lee `supabase/schema.sql`) |
| R3.2 | Las 3 reglas de formato con la expresión estricta en cada una de las 4 columnas (se revisa columna por columna) | `tests/horas-base.test.ts` y `supabase/pruebas/21-medias-horas.sql` |
| R3.3 | Las 3 reglas de orden con sus condiciones | `tests/horas-base.test.ts` y `supabase/pruebas/21-medias-horas.sql` |
| R3.4 | Siguen `slot_interval between 5 and 240` en `settings` y en `locations` | `tests/horas-base.test.ts` |
| R3.5 | Sin `update`, `insert` ni `delete` en el bloque; filas iguales antes y después | `tests/horas-base.test.ts`, más conteo en Supabase |

La comprobación SQL (`supabase/pruebas/21-medias-horas.sql`) se corre en Supabase sobre un negocio `demo-*` y se revierte toda. Prueba "24:00", "25:00", "7:3", "", cierre antes de apertura, horario a medias, descanso a medias, descanso sin horario e intervalo 1 (deben rechazarse) y 07:30 (debe aceptarse). El resultado va en el PR.

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Alguien sin permiso cambia un horario | Usuario con la llave pública, o un Maestro con el horario de otro | Las políticas RLS y los `grant` actuales no cambian (`professionals_update_self` solo deja al Maestro su propia ficha) | R3.1 |
| Hora inválida guardada con una llamada directa a la API ("25:00" da horarios "24:00" que se leen "12:00 p.m.") | Dueña, gerencia o un Maestro saltándose el panel | Reglas de formato estricto en las 3 tablas | R3.2 |
| Salida antes de entrada o descanso a medias deja la agenda vacía o rara | Error al capturar o llamada directa | Validación en el panel y reglas de orden en la base | R1.3, R1.4, R3.3 |
| "Sin descanso" llega como texto vacío y la nueva regla bloquea la Configuración | Error del panel | `cleanWorkHours` y su prueba | R1.5 |
| Intervalo de 1 minuto llena la página de horarios | Llamada directa | Regla actual 5–240 | R3.4 |
| La migración cambia horarios de clientes | Error al escribirla | Solo agrega reglas; se comprobó antes que todas las filas las cumplen | R3.5 |

## Fuera de alcance

- **Elegir el intervalo ("cada cuánto se puede apartar") desde el panel.** Cami lo tiene en 60. Si el intervalo es más corto que la clase, hoy la misma maestra puede quedar con clases encimadas: cuando todo lo elegido tiene "lugares", ni la página (`freeSpotsForServices`) ni `create_booking` cuentan las citas del maestro en otros horarios. Con 30, una clase de 60 min de 7:30 a 9:00 p.m. se ofrecería a las 7:30, 8:00 y 8:30 p.m., y dos alumnas podrían apartar 7:30 y 8:00. Primero hay que resolver eso (otro issue).
- **Lo mismo ya pasa hoy con clases más largas que el intervalo:** el Box Matutino (90 min, maestro de 7:00 a 10:00 a.m., intervalo 60) se ofrece a las 7:00, 8:00 y 9:00. La solución de fondo es que las clases tengan horas fijas, como las salidas de los tours. Puede ser otro issue.
- Ocultar un horario cuando la clase no termina antes de la salida o se cruza con el descanso. Hoy se ofrece igual, y el servidor solo revisa la hora de inicio.
- Endurecer el formato de `bookings.time_slot`: con las 3 tablas de horarios limpias, la página ya no genera horas de 24 en adelante.
- La gráfica de horas del Resumen sigue agrupando por hora: una cita de 7:30 cuenta en "7".
- "Hoy" se calcula con el reloj del celular y no con la hora de Ciudad de México, y `create_booking` no rechaza horas de hoy que ya pasaron. Ya era así; con medias horas pesa un poco más (la clase de 7:30 p.m. debe seguir apareciendo a las 7:10 p.m.). Puede ser otro issue.
- Horas distintas según el día para un mismo maestro, y dos clases de 30 minutos seguidas con intervalo de 60.
- El demo del MCP (`supabase/functions/mcp-demo`) calcula sus horarios por su cuenta y no cambia.
