# Requisitos: horarios a la media hora y citas cada 30 minutos

Issue: adonaybarrera26-tech/balam-logic#21 (este repo tiene los Issues desactivados) · Sin sprint (el backlog no tiene milestones)

## Introducción

Hoy los selectores de hora del panel solo ofrecen horas cerradas (7:00, 8:00…), así que un maestro de C.A.M.I Interlomas no puede decir que su clase es a las 7:30 a.m. o 7:30 p.m. Además, "cada cuánto se puede apartar" (el intervalo) no se puede cambiar desde el panel: Cami lo tiene en 60 minutos, y las clases de media hora no se pueden apartar una tras otra. Esta función agrega las medias horas y deja que la dueña elija el intervalo.

## Requisito 1: horas a la media hora en el panel

**Historia:** Como maestro o dueña del negocio, quiero elegir horas como 7:30 a.m. o 7:30 p.m., para que mi horario sea el real.

### Criterios de aceptación

- **R1.1** El sistema DEBERÁ ofrecer en cada selector de hora del panel (Configuración: apertura, cierre, inicio y fin del descanso; Sucursales; Equipo; y "Mi horario" del maestro) las 48 horas del día cada 30 minutos, en orden, de "12:00 a.m." a "11:30 p.m.".
- **R1.2** SI una hora ya guardada no cae en hora cerrada ni en media hora (por ejemplo 07:15), ENTONCES el selector DEBERÁ mostrarla como una opción más, en su lugar dentro del orden, y conservarla sin cambios si nadie la toca.
- **R1.3** CUANDO la dueña o gerencia guarde la Configuración, SI la hora de cierre no es después de la de apertura, ENTONCES el panel DEBERÁ mostrar "La hora de cierre debe ser después de la de apertura." y no guardar nada.
- **R1.4** CUANDO la dueña o gerencia guarde la Configuración, SI el descanso tiene solo inicio o solo fin, o su fin no es después de su inicio, ENTONCES el panel DEBERÁ mostrar el mismo mensaje que ya usan Sucursales y Equipo y no guardar nada.

## Requisito 2: clases que empiezan a la media hora

**Historia:** Como cliente de C.A.M.I Interlomas, quiero ver y apartar la clase a la hora en que de verdad empieza.

### Criterios de aceptación

- **R2.1** CUANDO el horario que rige un día (el del maestro, si no el de la sucursal, si no el general) empiece a la media hora, la página de reservas DEBERÁ ofrecer horarios desde esa hora y cada "intervalo" minutos. Ejemplo: entrada 7:30 p.m., salida 9:00 p.m. e intervalo de 60 → "7:30 p.m." y "8:30 p.m.".
- **R2.2** CUANDO se muestre una cita a la media hora (página de reservas, panel, "Mis reservas", boleto), el sistema DEBERÁ escribirla con sus minutos: "7:30 p.m." para 19:30 y "7:30 a.m." para 07:30.

## Requisito 3: cada cuánto se puede apartar

**Historia:** Como dueña del negocio, quiero elegir cada cuánto empiezan los horarios, para ofrecer clases de media hora seguidas.

### Criterios de aceptación

- **R3.1** DONDE el negocio tenga plan Completa y no sea de tours, el panel de Configuración DEBERÁ dejar a Dueño y Gerencia elegir "Cada cuánto se puede apartar" entre 15, 30, 60, 90 y 120 minutos, con el valor guardado ya elegido.
- **R3.2** CUANDO se guarde un intervalo nuevo, la página de reservas DEBERÁ ofrecer los horarios de los negocios y sucursales que no tengan intervalo propio con ese intervalo (con 30: 7:00, 7:30, 8:00…).
- **R3.3** SI el intervalo guardado no está en la lista (por ejemplo 20), ENTONCES el selector DEBERÁ mostrarlo como una opción más y conservarlo si nadie lo cambia.
- **R3.4** MIENTRAS el negocio tenga plan Básica (sin agenda) o sea de tours, el panel NO DEBERÁ mostrar el selector de intervalo.

## Requisito 4: Seguridad (obligatorio)

**Historia:** Como dueña del negocio, quiero que nadie pueda romper mi horario ni el de otros negocios.

### Criterios de aceptación

- **R4.1** El sistema DEBERÁ seguir permitiendo cambiar la Configuración (horas e intervalo) solo a Dueño y Gerencia de ese negocio, y a cada Maestro solo su propio horario. El cambio NO DEBERÁ agregar ni ampliar políticas RLS ni permisos (`grant`).
- **R4.2** SI llega a la tabla `settings` una hora con formato inválido (fuera de 00:00–23:59, como "25:00", "7:3" o texto), ENTONCES la base DEBERÁ rechazar el cambio sin guardar nada, aunque venga de alguien con permiso.
- **R4.3** SI llega a `settings` una hora de cierre que no es después de la de apertura, un descanso con solo inicio o solo fin, o un descanso cuyo fin no es después de su inicio, ENTONCES la base DEBERÁ rechazar el cambio sin guardar nada.
- **R4.4** SI llega un intervalo fuera de 5 a 240 minutos, ENTONCES la base DEBERÁ seguir rechazándolo (regla actual).
- **R4.5** El cambio NO DEBERÁ modificar horarios ni intervalos ya guardados de ningún negocio, ni tocar datos de clientes finales. Cami los ajusta desde su propio panel.
