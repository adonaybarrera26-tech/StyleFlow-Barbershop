# Requisitos: una persona del equipo no tiene dos citas a la misma hora

Issue: adonaybarrera26-tech/balam-logic#37 (este repo tiene los Issues desactivados) · Sin sprint (el backlog no tiene milestones). Revisada en frío dos veces el 27 dic 2026 (cambios aplicados). Después de la revisión del PR #82 se agregó la sucursal a "misma clase" (R1.5).

## Introducción

Violeta (Cami Interlomas) reservó "Dermaplaning" con Sarahí el lunes 28 de diciembre a las 7:00 y la app todavía dejaba apartar otro servicio de Sarahí a las 7:00. La causa: sus servicios individuales tienen "Lugares por clase = 1", y con lugares la base (`create_booking`) y la pantalla (`services/slots.ts`) cuentan solo las citas **del mismo servicio**. Si todos los servicios de la cita tienen lugares, se saltan el "una persona a la vez" del profesional, que es la regla pensada para que varias alumnas tomen la misma clase grupal con el mismo maestro. Reproducido en `demo-barberia` con citas que se revirtieron (con "1 lugar" en Corte y Barba, Luis aceptó Corte y Barba a las 12:00 y un Paquete de 2 h a las 11:00).

Alcance comprobado en vivo el 27 dic 2026 (consultas de solo lectura):
- Negocios con profesionales activos y servicios con lugares: solo `cami-interlomas` (18 servicios con 1 lugar; 0 clases grupales con lugares sin horario fijo).
- Citas próximas de un mismo profesional que ya se cruzan con otro servicio: ninguna, en ningún negocio.

Definiciones usadas abajo:
- **Se cruza:** la otra cita empieza antes de que esta termine y termina después de que esta empieza (inicio + duración). Terminar justo cuando empieza la otra, o empezar justo cuando termina, no cuenta.
- **Misma clase:** la otra cita tiene exactamente los mismos servicios (sin importar el orden), **empieza a la misma hora y es en la misma sucursal**.
- **Cita libre:** cualquier cita que no es de una clase con horario fijo.

## Requisito 1: la base no acepta dos actividades a la vez con la misma persona

**Historia:** Como dueña, quiero que nadie de mi equipo quede con dos citas encimadas, aunque sean servicios distintos.

### Criterios de aceptación

- **R1.1** CUANDO se aparte una cita libre con profesional que se cruza con otra cita de ese mismo profesional que no es de la misma clase, el sistema DEBERÁ rechazarla con `slot_taken`, aunque todos sus servicios tengan lugares. Esto incluye una cita que empezó antes y sigue en curso, y otra cita del mismo servicio que empieza a otra hora y se encima.
- **R1.2** La regla R1.1 DEBERÁ valer igual al reservar, al reagendar desde el ticket o "Mis reservas" (`reschedule_my_booking`) y al reagendar desde el panel (`reschedule_booking_core`). SI el reagendado se rechaza, ENTONCES la cita original DEBERÁ quedar igual. Mover una cita el mismo día a una hora que se cruza con su propio horario anterior DEBERÁ aceptarse.
- **R1.3** MIENTRAS la otra cita sea de la misma clase, el sistema DEBERÁ seguir aceptando citas con el mismo profesional hasta los lugares de ese servicio, como hoy (clase grupal). Con "1 lugar", la segunda cita del mismo servicio a la misma hora se sigue rechazando.
- **R1.4** Esta regla NO DEBERÁ rechazar una cita que termina justo cuando empieza otra de la misma persona, ni una que empieza justo cuando termina otra (otras reglas, como el horario, sí pueden rechazarla).
- **R1.5** La regla DEBERÁ valer para el profesional en todas sus sucursales: si atiende en todas, una cita suya en una sucursal bloquea a esa hora cualquier cita con él en otra sucursal, también la misma clase grupal.
- **R1.6** SI la cita no tiene profesional (negocio o sucursal sin equipo), ENTONCES el sistema DEBERÁ funcionar igual que hoy: cada servicio con lugares cuenta solo sus propias citas.
- **R1.7** SI la cita es de una clase con horario fijo, ENTONCES el sistema DEBERÁ funcionar igual que hoy (su cupo y la regla de que una cita libre no se cruza con una clase fija de su maestro).
- **R1.8** Las citas que siguen apartadas en una clase fija cancelada ese día (spec 22, R4.4) DEBERÁN seguir ocupando al maestro: bloquean otros servicios con él a esa hora, como ya pasa hoy con los servicios sin lugares. Para liberarlo, el negocio cancela esas citas.

## Requisito 2: la pantalla no ofrece esas horas

**Historia:** Como clienta, no quiero elegir una hora que al final me rechaza.

### Criterios de aceptación

- **R2.1** La página de reservas NO DEBERÁ ofrecer, para un profesional, una hora en la que la cita se cruzaría con otra cita suya que no es de la misma clase. Con "Cualquiera disponible", esa hora DEBERÁ seguir saliendo solo si otro profesional la tiene libre.
- **R2.2** El reagendar del panel DEBERÁ usar la misma regla para el profesional elegido.
- **R2.3** Al reagendar, la cita que se está moviendo NO DEBERÁ bloquear sus propias horas (como hoy).
- **R2.4** El número de lugares que se muestra en una clase grupal (por ejemplo "3 lugares") DEBERÁ seguir siendo el mismo que hoy: la regla solo puede cerrar una hora, no cambiar cuántos lugares quedan.
- **R2.5** Las horas de un negocio sin profesionales y de una clase con horario fijo DEBERÁN salir igual que hoy.

Las pruebas de R2.1 ("Cualquiera disponible"), R2.2 y R2.3 leen el código de las páginas, como las demás pruebas de pantalla del repo (no hay pruebas de React).

## Requisito 3: Seguridad (obligatorio)

**Historia:** Como dueño, quiero que el arreglo no abra nada nuevo y se pueda deshacer.

### Criterios de aceptación

- **R3.1** La regla DEBERÁ vivir en `create_booking` (el servidor), para que no se pueda saltar desde la pantalla. `anon` y `authenticated` no pueden llamar a `create_booking` directo (comprobado el 27 dic): solo la llama la función `reservar` (con CAPTCHA) y los reagendados.
- **R3.2** La migración NO DEBERÁ cambiar tablas, datos, políticas RLS ni permisos de `create_booking`, ni que sea `security definer`, ni su `search_path`. Antes de aplicarla DEBERÁ guardarse la función como está en `supabase/respaldos/37-antes.sql`, con su md5 en el encabezado. El parche DEBERÁ aplicarse solo si la función viva tiene ese md5 (y, como segunda red, si el punto de inserción aparece una sola vez después del candado por profesional); si no, DEBERÁ fallar sin cambiar nada. Repetirlo DEBERÁ dejar la función igual (mismo md5).
- **R3.3** Las pruebas de la base DEBERÁN correr en negocios de prueba propios (`demo-prueba-37-*`), sin chats de Telegram, con todo revertido al final, y nunca en Cami ni en otro cliente real. DEBERÁN comprobar que no se encoló ningún aviso (`net.http_request_queue` igual antes y después).
- **R3.4** Abuso: con esta regla una sola cita falsa larga bloquea todos los servicios de esa persona a esa hora (en Cami, hasta 18). Lo frenan los límites que ya existen: el CAPTCHA de `reservar`, 3 citas próximas por celular (`max_bookings_per_phone` de Cami) y el límite de citas nuevas por negocio cada 10 minutos. Este cambio NO DEBERÁ quitar ni aflojar ninguno.
