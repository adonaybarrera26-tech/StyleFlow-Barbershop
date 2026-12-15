# Requisitos: horarios a la media hora

Issue: adonaybarrera26-tech/balam-logic#21 (este repo tiene los Issues desactivados) · Sin sprint (el backlog no tiene milestones)

## Introducción

Hoy los selectores de hora del panel solo ofrecen horas cerradas (7:00, 8:00…), así que un maestro de C.A.M.I Interlomas no puede decir que su clase es a las 7:30 a.m. o 7:30 p.m. Esta función agrega las medias horas en todos los selectores de hora y hace que la base rechace horas inválidas en las tres tablas donde se guardan. Las clases de 30 minutos ya se pueden capturar (la duración es libre) y se apartan cada "intervalo" del negocio; cambiar ese intervalo queda fuera de este issue (ver `design.md`). También quedan fuera, y hay que confirmarlo con la clienta: que una maestra dé dos clases de 30 minutos seguidas (7:30 y 8:00) y que tenga horas distintas según el día (lunes 7:30 a.m., miércoles 7:30 p.m.).

## Requisito 1: horas a la media hora en el panel

**Historia:** Como maestro o dueña del negocio, quiero elegir horas como 7:30 a.m. o 7:30 p.m., para que mi horario sea el real.

### Criterios de aceptación

- **R1.1** El sistema DEBERÁ ofrecer en cada selector de hora del panel (Configuración: apertura, cierre, inicio y fin del descanso; Sucursales; Equipo; y "Mi horario" del maestro) las 48 horas del día cada 30 minutos, sin repetir y en orden, de "12:00 a.m." a "11:30 p.m.". La última opción es 11:30 p.m.: cerrar a las 12:00 a.m. no se puede (hoy tampoco; hoy la última es 11:00 p.m.).
- **R1.2** SI una hora ya guardada es válida pero no cae en hora cerrada ni en media hora (por ejemplo 07:15), ENTONCES el selector DEBERÁ mostrarla como una opción más, en su lugar dentro del orden, sin repetir, y conservarla sin cambios si nadie la toca. SI el valor está vacío o no es una hora válida, ENTONCES el selector NO DEBERÁ agregarlo como opción.
- **R1.3** CUANDO se guarde un horario que la pantalla muestra (en Sucursales y Equipo, solo con "Tiene su propio horario" marcado; en Configuración, solo en negocios que no son de tours, porque en los de tours las horas no se ven), SI la hora final no es después de la inicial, ENTONCES el panel DEBERÁ mostrar el mensaje de esa pantalla y no guardar nada: en Configuración y Sucursales, "La hora de cierre debe ser después de la de apertura."; en Equipo y "Mi horario", "La hora de salida debe ser después de la de entrada.".
- **R1.4** CUANDO se guarde un horario que la pantalla muestra (mismas condiciones que R1.3) en Configuración, Sucursales, Equipo o "Mi horario", SI el descanso tiene solo inicio o solo fin, ENTONCES el panel DEBERÁ mostrar "Elige el inicio y el fin del descanso, o deja los dos en «Sin descanso»." y no guardar nada; SI el fin del descanso no es después de su inicio, ENTONCES DEBERÁ mostrar "El fin del descanso debe ser después de su inicio." y no guardar nada.
- **R1.5** CUANDO la Configuración se guarde con "Sin descanso", el sistema DEBERÁ mandar el descanso vacío (`null`, no texto vacío) y la Configuración DEBERÁ guardarse sin error.

## Requisito 2: clases que empiezan a la media hora

**Historia:** Como cliente de C.A.M.I Interlomas, quiero ver y apartar la clase a la hora en que de verdad empieza.

### Criterios de aceptación

- **R2.1** CUANDO el horario que rige un día (el del maestro, si no el de la sucursal, si no el general) empiece a la media hora, la página de reservas DEBERÁ ofrecer horarios desde esa hora y cada "intervalo" minutos. Ejemplo: entrada 7:30 p.m., salida 9:00 p.m. e intervalo de 60 → "7:30 p.m." y "8:30 p.m.".
- **R2.2** CUANDO se muestre una hora a la media hora, el sistema DEBERÁ escribirla con sus minutos: en español "7:30 p.m." (19:30) y "7:30 a.m." (07:30); en inglés "7:30 PM"; en el aviso de Telegram "7:30 p.m."; y en el horario de la portada "7:30 a.m. a 9:00 p.m.".
- **R2.3** CUANDO termine el descanso, los horarios del día DEBERÁN volver a empezar en la hora de fin del descanso. Ejemplos:
  - Entrada 7:30 a.m., descanso de 2:00 a 3:00 p.m., salida 5:00 p.m., intervalo 60 → … "1:30 p.m.", "3:00 p.m.", "4:00 p.m.".
  - SI la entrada cae dentro del descanso (descanso de 7:00 a 8:00 a.m., entrada 7:30 a.m.), ENTONCES el primer horario DEBERÁ ser el fin del descanso (8:00 a.m.).
  - SI el descanso termina en la salida o después, ENTONCES NO DEBERÁ haber horarios después del descanso.
  - Esto solo cambia algo donde `(fin del descanso − entrada)` no es múltiplo del intervalo. Se comprobó en la base que hoy ningún horario que rige (general, de sucursal o de maestro) está en ese caso, así que ningún negocio ve cambios al unir.

## Requisito 3: Seguridad (obligatorio)

**Historia:** Como dueña del negocio, quiero que nadie pueda romper mi horario ni el de otros negocios.

### Criterios de aceptación

- **R3.1** El sistema DEBERÁ seguir permitiendo cambiar la Configuración y las Sucursales solo a Dueño y Gerencia de ese negocio, y a cada Maestro solo su propio horario. El cambio NO DEBERÁ agregar, quitar ni ampliar políticas RLS ni permisos (`grant`).
- **R3.2** SI llega a `settings`, `locations` o `professionals` una hora con formato inválido (fuera de 00:00–23:59, como "24:00", "25:00", "7:3", texto vacío "" o texto), ENTONCES la base DEBERÁ rechazar el cambio sin guardar nada, aunque venga de alguien con permiso y aunque no pase por el panel.
- **R3.3** SI llega a esas tablas una hora final que no es después de la inicial, solo una de las dos (en `locations` y `professionals`, donde vacías quiere decir "usa el horario general"), un descanso con solo inicio o solo fin, un descanso cuyo fin no es después de su inicio, o un descanso sin horario propio, ENTONCES la base DEBERÁ rechazar el cambio sin guardar nada.
- **R3.4** SI llega a `settings` o `locations` un intervalo fuera de 5 a 240 minutos, ENTONCES la base DEBERÁ seguir rechazándolo (regla actual).
- **R3.5** El cambio NO DEBERÁ modificar horarios ni intervalos ya guardados de ningún negocio, ni tocar datos de clientes finales. Cami ajusta sus horarios desde su propio panel.
