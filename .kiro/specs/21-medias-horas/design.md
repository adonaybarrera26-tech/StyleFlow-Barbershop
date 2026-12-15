# Diseño: horarios a la media hora y citas cada 30 minutos

Spec: `requirements.md` de esta carpeta.

## Resumen

Las opciones de los selectores de hora y de intervalo salen de dos funciones puras nuevas en `services/hours.ts`, que también agregan el valor guardado si no está en la lista. Todos los selectores de hora usan `HourSelect` (de `AdminLocations.tsx`), que ahora usa esas opciones; la Configuración general deja sus cuatro `select` propios y usa `HourSelect` también. La Configuración gana el selector "Cada cuánto se puede apartar" y valida las horas antes de guardar con una función pura compartida. En la base, `settings` gana reglas (`check`) de formato y de orden de las horas. La página de reservas, el servidor (`create_booking`) y los textos ya manejan minutos: solo se agregan pruebas que lo fijan.

## Cambios

- **Pantallas y componentes:**
  - `pages/admin/AdminLocations.tsx`: `HourSelect` usa `hourOptions(value)` en lugar de `HOURS`. Lo usan Sucursales, Equipo y "Mi horario" (Equipo en modo maestro).
  - `pages/admin/AdminDashboard.tsx`: Configuración usa `HourSelect` para apertura, cierre y descanso; agrega el selector de intervalo (solo con agenda y sin tours); `handleSaveSettings` llama a `validateWorkHours` antes de guardar.
- **Lógica (`services/hours.ts`):**
  - `hourOptions(current?: string | null): string[]` → "00:00"…"23:30" cada 30 minutos, más `current` en su lugar si es una hora válida que no está.
  - `slotIntervalOptions(current?: number | null): number[]` → [15, 30, 60, 90, 120], más `current` en orden si no está.
  - `validateWorkHours({ workStartTime, workEndTime, breakStartTime, breakEndTime }, closeWord)` → mensaje de error o `''`. Mismas reglas y mensajes que ya usan Sucursales y Equipo. Esas dos pantallas pasan a usarla para no repetir la lógica.
- **Base de datos:** bloque nuevo al final de `supabase/schema.sql` (idempotente con `drop constraint if exists`) y la misma migración aplicada en Supabase:
  - `settings_times_format`: `work_start` y `work_end` con `^([01][0-9]|2[0-3]):[0-5][0-9]$`; `break_start` y `break_end` nulos o con ese formato.
  - `settings_times_order`: `work_end > work_start`; `(break_start is null) = (break_end is null)`; si hay descanso, `break_end > break_start`. El texto `HH:MM` con ceros a la izquierda se compara bien como texto.
  - Antes de aplicarla se comprobó que las 18 filas actuales la cumplen (formato, orden y descanso).
- **Worker:** sin cambios.

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1 | `hourOptions()` da 48 horas cada 30 min; `HourSelect` las usa | `tests/hours.test.ts` |
| R1.2 | `hourOptions('07:15')` la mete en su lugar | `tests/hours.test.ts` |
| R1.3, R1.4 | `validateWorkHours` en `handleSaveSettings` | `tests/hours.test.ts` |
| R2.1 | `effectiveSchedule` + `generateTimeSlots` con entrada 19:30 | `tests/slots.test.ts` |
| R2.2 | `formatTime` | `tests/format.test.ts` |
| R3.1, R3.4 | selector en Configuración con `slotIntervalOptions`, visible si `hasAgenda && !tours` | `tests/hours.test.ts` (opciones) y vista previa (pantalla) |
| R3.2 | se guarda `settings.slotInterval` (ya lo manda `saveBusinessSettings`); `generateTimeSlots` lo usa | `tests/slots.test.ts` |
| R3.3 | `slotIntervalOptions(20)` | `tests/hours.test.ts` |
| R4.1 | el diff no toca políticas ni `grant` | revisión del PR (`git diff` de `supabase/`) |
| R4.2, R4.3 | `check` nuevos en `settings` | SQL en Supabase dentro de un bloque que se revierte, sobre un negocio `demo-*`; resultado en el PR |
| R4.4 | `check` actual de `slot_interval` | mismo SQL de comprobación |
| R4.5 | la migración solo agrega reglas; no hay `update` | revisión del PR y conteo de filas antes y después |

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Alguien sin permiso cambia el horario o el intervalo | Usuario con la llave pública o un Maestro | Las políticas RLS y los `grant` actuales de `settings` no cambian | R4.1 |
| Hora inválida guardada con una llamada directa a la API | Dueño o gerencia saltándose el panel | `check` de formato en la base | R4.2 |
| Cierre antes de apertura deja la agenda vacía o rara | Error al capturar o llamada directa | Validación en el panel y `check` de orden en la base | R1.3, R1.4, R4.3 |
| Intervalo de 1 minuto llena la página de horarios | Llamada directa | `check` actual 5–240 y opciones fijas en el panel | R4.4 |
| La migración cambia horarios de clientes | Error al escribirla | Solo agrega reglas; se comprobó antes que todas las filas las cumplen | R4.5 |

## Fuera de alcance

- Que la página de reservas oculte un horario cuando la clase no termina antes de la salida del maestro (por ejemplo, una clase de 90 minutos a las 8:30 p.m. con salida a las 9:00 p.m.). Hoy se ofrece igual, y el servidor solo revisa que la hora de inicio esté dentro del horario. Puede ser otro issue.
- Intervalo propio por sucursal o por maestro desde el panel (la sucursal ya lo tiene en la base, pero no se edita aquí).
- Endurecer el formato de las horas de `locations` y `professionals` (ya tienen una regla de formato).
- La gráfica de horas del Resumen sigue agrupando por hora: una cita de 7:30 cuenta en "7".
