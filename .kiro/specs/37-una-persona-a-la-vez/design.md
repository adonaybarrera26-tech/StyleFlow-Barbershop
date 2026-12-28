# Diseño: una persona del equipo no tiene dos citas a la misma hora

Issue: adonaybarrera26-tech/balam-logic#37 · Requisitos en `requirements.md`. Revisado en frío el 27 dic 2026 (cambios aplicados).

## Base de datos: bloque `37-una-persona-a-la-vez` de `supabase/schema.sql`, migración `una_persona_a_la_vez_37`

Va al final de `schema.sql`, entre `-- 37-una-persona-a-la-vez: inicio` y `-- 37-una-persona-a-la-vez: fin`, como los bloques 21, 22, 24 y 28. Un bloque `do` lee `create_booking` con `pg_get_functiondef`, la parcha con `replace` y ejecuta la función nueva:

1. **Ya aplicado:** si la función ya tiene la marca `-- 37: una persona del equipo`, no hace nada (R3.2).
2. **Es la que esperamos:** si su md5 no es `5c641e1765151a071b26c394596d9a2d` (el de `supabase/respaldos/37-antes.sql`, tomado en vivo el 27 dic), lanza un error y no cambia nada.
3. **Punto de inserción:** `  -- Cupo general: se revisa el momento de inicio` debe aparecer una sola vez y después de `hashtext('pro:'`. Si no, error.
4. Se guardan los permisos de `anon` y `authenticated`, se ejecuta la función nueva y se comprueba: la marca está una sola vez, el bloque nuevo va después de `hashtext('pro:'` y antes de "-- Cupo general", siguen ahí `rate_limited`, `too_many_bookings`, `invalid_professional`, `not_a_class_time` y `-- 22: salto` (3) / `-- 22: fin del salto` (3), sigue siendo `security definer` con `search_path=public`, y los permisos no cambiaron. Cualquier diferencia: error, y la migración entera se revierte.

`create or replace` conserva `security definer`, `search_path`, dueño y permisos (R3.2).

Lo nuevo, justo antes de "-- Cupo general" (ya se tomaron los candados `bookings:` y `pro:`, así que dos reservas del mismo profesional el mismo día van en fila, también entre sucursales):

```sql
  -- 37: una persona del equipo atiende una sola actividad a la vez. En una cita libre con profesional, ninguna
  -- otra cita suya (en cualquier sucursal) puede cruzarse con esta, salvo que sea la misma clase: los mismos servicios
  -- y la misma hora de inicio (esa cuenta sus lugares abajo). Spec: .kiro/specs/37-una-persona-a-la-vez/
  if not v_clase_fija and v_pro.id is not null and exists (
    select 1
    from public.bookings b
    where b.business_id = p_business
      and b.booking_date = p_date
      and b.professional_id = v_pro.id
      and public.class_slot_minutes(b.time_slot) < v_end
      and public.class_slot_minutes(b.time_slot) + b.total_duration > v_start
      and (
        b.time_slot <> p_time_slot
        or b.location_id is distinct from v_location  -- y en la misma sucursal
        or array(
             select distinct e ->> 'id'
             from jsonb_array_elements(case when jsonb_typeof(b.services) = 'array' then b.services else '[]'::jsonb end) e
             order by 1
           ) is distinct from array(select distinct e ->> 'id' from jsonb_array_elements(v_services) e order by 1)
      )
  ) then
    raise exception 'slot_taken';
  end if;
```

- **Misma clase** = mismo conjunto de ids (de `v_services`, lo que de verdad se guarda), misma hora de inicio **y** misma sucursal (R1.1, R1.3, R1.5). Una cita vieja sin ids cuenta como otra (bloquea).
- La sucursal se agregó después de la primera migración (la revisión del PR #82 la encontró). Por eso el bloque tiene un segundo `do`: sobre la función ya parchada (md5 `a881bf9b00cf3f827ee7659232e7b694`) agrega la línea `or b.location_id is distinct from v_location`. En una base nueva, el primer `do` ya inserta la regla con esa línea y el segundo no hace nada; las dos rutas dejan la misma función (lo revisa `tests/una-persona-base.test.ts`).
- Filtra solo por profesional, no por sucursal (R1.5).
- No corre sin profesional (R1.6) ni en clase fija (R1.7). Las citas que quedan apartadas en una clase fija cancelada siguen en `bookings` con su maestro, así que bloquean (R1.8), como ya hacía el cupo general con los servicios sin lugares.
- Reagendar (`reschedule_booking_core` y `reschedule_my_booking`) borra la cita vieja en la misma transacción antes de llamar a `create_booking`: la cita que se mueve no se bloquea sola, y si `create_booking` falla, todo se revierte y la original queda igual (R1.2).
- El mensaje es `slot_taken`, el mismo de siempre: la pantalla ya lo traduce ("Ese horario ya no está disponible…").

**Respaldo:** `supabase/respaldos/37-antes.sql` con la definición viva de `create_booking` antes del parche y su md5 en el encabezado. Para volver atrás se ejecuta ese archivo.

**Pruebas:** `supabase/pruebas/37-una-persona-a-la-vez.sql`, en el estilo de `22-clases-fijas.sql`: un bloque que al final lanza un error a propósito (`RESULTADO: N casos bien de N`) y revierte todo. Crea sus propios negocios `demo-prueba-37-*`, sin chats de Telegram, con `app.skip_notify` y contando `net.http_request_queue` antes y después (R3.3):

- Negocio con equipo: categoría `estudio`, dos sucursales, horario 09:00–20:00 sin descanso y sin días de descanso, `max_bookings_per_phone` normal. Ana atiende en todas las sucursales y Beto solo en la 1 (los dos con el horario del negocio). Cada cita usa un celular distinto.
- Negocio sin profesionales, mismo horario.
- Servicios: A (30 min, 1 lugar), B (60 min, 1 lugar), L (120 min, 1 lugar), G y G2 (60 min, 4 lugares), S (30 min, sin lugares) y una clase fija F (60 min, 4 lugares) con Ana a las 19:00 del día de la prueba (a esa hora para que no se cruce con los demás casos). `allow_reschedule` encendido para el caso 20.

Cada caso se corre en el orden de la tabla. La columna "Antes" dice lo que daría la regla de hoy **sobre ese mismo estado** (calculado), para que se vea que el caso prueba la regla nueva: si la regla se rompe, esos casos fallan.

| # | Caso | Antes | Después | Requisito |
|---|---|---|---|---|
| 1 | A a las 12:00 con Ana (sucursal 1) | ok | ok | |
| 2 | B a las 12:00 con Ana | ok | `slot_taken` | R1.1 |
| 3 | L a las 10:30 con Ana (10:30–12:30, se cruza con A) | ok | `slot_taken` | R1.1 |
| 4 | L a las 12:15 con Ana (A empezó a las 12:00 y sigue) | ok | `slot_taken` | R1.1 |
| 5 | B a las 12:30 con Ana (A termina a las 12:30) | ok | ok | R1.4 |
| 6 | B a las 11:00 con Ana (termina 12:00, cuando empieza A) | ok | ok | R1.4 |
| 7 | B a las 12:00 con Beto | ok | ok (otra persona) | |
| 8 | A a las 12:00 con Ana otra vez (1 lugar) | `slot_taken` | `slot_taken` (cupo) | R1.3 |
| 9 | G a las 16:00 con Ana | ok | ok | R1.3 |
| 10 | G a las 16:30 con Ana (mismo servicio, otra hora; la de 16:00 tiene 1 de 4) | ok | `slot_taken` | R1.1 |
| 11 | G a las 16:00 con Ana, tres veces más | ok | ok las tres (4 de 4) | R1.3 |
| 12 | G a las 16:00 con Ana, quinta | `slot_taken` | `slot_taken` (cupo) | R1.3 |
| 13 | A a las 16:00 con Ana (choca con la clase G) | ok | `slot_taken` | R1.1 |
| 14 | {G, G2} a las 14:00 con Ana | ok | ok | |
| 15 | {G2, G} a las 14:00 con Ana, con el `sort_order` de G y G2 cambiado antes de la llamada (mismos servicios en otro orden) | ok | ok | R1.3 |
| 16 | {G} a las 14:00 con Ana (existe {G, G2}) | ok | `slot_taken` | R1.1 |
| 17 | S a las 18:00 con Ana en la sucursal 1, luego A a las 18:00 con Ana en la sucursal 2 | ok, ok | ok, `slot_taken` | R1.5 |
| 17c | G2 a las 10:00 con Ana en la sucursal 1, luego G2 a las 10:00 con Ana en la sucursal 2 (misma clase, otra sucursal), luego otra G2 a las 10:00 en la sucursal 1 | ok, ok, ok | ok, `slot_taken`, ok | R1.5, R1.3 |
| 18 | Clase fija F del día cancelada (`class_cancellations`) con una cita apartada antes de cancelar; luego A a las 19:00 con Ana | ok | `slot_taken` | R1.8 |
| 19 | Reagendar desde el panel (`reschedule_booking_core`) la B de las 12:30 a las 12:00 | ok | `slot_taken` y la cita sigue a las 12:30 | R1.2 |
| 20 | Reagendar desde "Mis reservas" (`reschedule_my_booking`) la B de las 11:00 a las 11:30 (11:30–12:30, solo se cruza con A) | ok | `slot_taken` y la cita sigue a las 11:00 | R1.2 |
| 21 | Reagendar la B de las 12:30 a las 12:45 (se cruza con su propio horario viejo) | ok | ok | R1.2 |
| 22 | Negocio sin profesionales: A y B a la misma hora | ok, ok | ok, ok | R1.6 |
| 23 | Permisos de anon y authenticated, `security definer` y `search_path` iguales que antes | igual | igual | R3.2 |
| 24 | Avisos encolados | 0 | 0 | R3.3 |

En el caso 18, la cita de F se aparta antes de cancelar la fecha (como en la spec 22, R4.4) y sigue en `bookings` con Ana: bloquea A a las 19:00. La regla de clase fija (R5.7) no la bloquea porque la fecha está cancelada; la bloquea esta regla.

Aparte, en la migración misma (no en el archivo de pruebas): aplicarla dos veces deja el mismo md5 (R3.2), y dentro de una transacción que se revierte, cambiar la función por otra hace que el parche falle sin cambiar nada (lo frena el md5; el chequeo del punto de inserción queda como segunda red, por si alguien cambia el md5 esperado sin revisar). La clase fija (R1.7) se cubre volviendo a correr `supabase/pruebas/22-clases-fijas.sql` después del parche; el caso que fallaría si esta regla corriera en clase fija es `R5.2 una cita vieja que junta la clase con otro servicio cuenta: entra una`.

**Prueba en CI:** `tests/una-persona-base.test.ts` lee `supabase/schema.sql` y `supabase/respaldos/37-antes.sql`, como `horas-base`, `clases-base`, `lealtad-base` y `secciones-base`: el bloque está entre sus marcas y la marca `-- 37:` va una sola vez; el md5 del encabezado del respaldo es el que exige el parche; el parche inserta antes de "-- Cupo general" y exige que vaya después de `hashtext('pro:'`; el bloque no trae `grant`, `revoke` ni `policy`; y compara permisos, `security definer` y `search_path`.

## Pantalla: `services/slots.ts`

`freeSpotsForServices` recibe dos parámetros nuevos al final, `onePerson = false` y `locationId = null` (la sucursal de la cita). Con `onePerson` en `true` (hay profesional), la regla **solo puede cerrar la hora**, no cambia cuántos lugares quedan (R2.4):

```ts
if (onePerson) {
  const others = booked.filter(b => !isSameClass(b, start, services, locationId));
  if (freeSpots(start, needed, 1, others, fallbackDuration) <= 0) return 0;
}
```

`isSameClass(b, start, services, locationId)` = misma hora de inicio (`toMinutes(b.timeSlot) === start`), misma sucursal (`b.locationId ?? null`) y mismos ids (`serviceIds` o `selectedServices`, sin orden ni repetidos). Una cita sin ids cuenta como otra, igual que la base.

- `pages/user/BookingPage.tsx`: `freeSpotsForServices(..., Boolean(pro), selectedLocation?.id ?? null)`. "Cualquiera disponible" ya calcula por profesional, así que la hora sale si otro la tiene libre (R2.1). En clase fija no se usa esta función (R2.5). La cita que se reagenda ya se quita de `dayBookings` (R2.3).
- `pages/admin/AdminReschedule.tsx`: `freeSpotsForServices(..., Boolean(selectedPro), bookingLocationId)` (R2.2), donde `bookingLocationId` es la sucursal de la cita o, si es una cita vieja sin sucursal y el negocio tiene una sola sucursal activa, esa (igual que `create_booking`). La cita que se mueve ya se excluye.

## Qué puede salir mal y qué lo evita

| Riesgo | Requisito |
|---|---|
| Alguien salta la pantalla y llama a la base directo | R3.1: la regla está en `create_booking`, que anon y authenticated no pueden llamar |
| El parche rompe la función o se aplica sobre otra versión | R3.2: md5, punto único, comprobaciones después y respaldo |
| Dos reservas al mismo tiempo se cuelan | El chequeo va después del candado por profesional y día |
| Las pruebas tocan datos reales o mandan avisos | R3.3 |
| Una clase grupal deja de aceptar varias alumnas o muestra menos lugares | R1.3 y R2.4 con sus pruebas |
| Una cita falsa larga bloquea a una persona todo el día | R3.4: CAPTCHA, 3 por celular, 40 por negocio cada 10 min |

## Límites que hay que decir

- Dos servicios distintos que en realidad son la misma clase física con el mismo maestro a la misma hora (por ejemplo "Pole" y "Pole Kids" juntos) ahora se bloquean entre sí. Hoy no le pasa a nadie (comprobado en vivo).
- Una clase con horario fijo se sigue aceptando aunque el maestro tenga una cita libre encimada que se apartó antes de crear la clase fija (spec 22, R1.6 y R2.6); y el cambio de maestro de una clase fija pasa sus citas al maestro nuevo sin esta regla. Lo cuida quien arma los horarios.
- Tours (`create_tour_booking`) no tienen profesional y no cambian. El plan Básica no tiene agenda.
- Solo compara citas de la misma fecha: una cita que pasa de medianoche no bloquea las del día siguiente (ya pasa así con el cupo general).
- La pantalla calcula con la duración redondeada al intervalo del horario (`max(duración, intervalo)`), como ya hacía; la base usa la duración real. Con un servicio de 30 min y horario cada 60, la pantalla puede ocultar una hora que la base aceptaría. Se equivoca hacia el lado seguro (nunca deja apartar dos citas encimadas).

## Fuera de este issue

- `supabase/schema.sql` (línea 803) todavía da `grant execute` sobre `create_booking` a `anon, authenticated`; en vivo se quitó a mano. Si alguien vuelve a correr `schema.sql` completo, `anon` podría llamar a `create_booking` sin el CAPTCHA. Va en un issue aparte.
