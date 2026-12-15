# Requisitos: clases con horario fijo semanal

Issue: adonaybarrera26-tech/balam-logic#22 (este repo tiene los Issues desactivados) · Sin sprint (el backlog no tiene milestones) · Depende de #21 (horas a la media hora)

## Introducción

Hoy una clase se aparta en cualquier hora libre dentro del horario de su maestro, así que la misma clase aparece a varias horas y se puede encimar (el Box Matutino de 90 minutos se ofrece a las 7:00, 8:00 y 9:00). C.A.M.I Interlomas necesita que cada clase tenga sus horas fijas de la semana, con un maestro por día, y poder cancelar una clase un solo día (un festivo) sin quitarla de la semana. Los servicios sin horas fijas siguen igual que hoy.

Palabras: una **clase fija** es un servicio + un día de la semana + una hora (+ el maestro de ese día). Una **clase cancelada** es una clase fija que no se da en una fecha.

## Requisito 1: capturar clases fijas

**Historia:** Como dueña, gerencia o recepción, quiero capturar las horas fijas de cada clase, para que la página solo ofrezca esas.

### Criterios de aceptación

- **R1.1** DONDE el negocio tenga plan Completa y no sea de tours, el panel DEBERÁ tener una pestaña "Clases" para Dueño, Gerencia y Recepción, con las clases fijas ordenadas por día (lunes a domingo) y hora, cada una con su clase, su hora ("7:30 p.m.") y su maestro.
- **R1.2** CUANDO Dueño, Gerencia o Recepción agregue una clase fija, el panel DEBERÁ pedir la clase (uno de los servicios del negocio), uno o varios días de la semana, la hora (cada media hora, como en #21) y el maestro. El maestro es el de la clase por defecto, o "Sin maestro" si la clase no tiene. Se guarda una clase fija por cada día elegido.
- **R1.3** CUANDO Dueño, Gerencia o Recepción cambie una clase fija, el sistema DEBERÁ dejar cambiar su día, su hora y su maestro, o quitarla.
- **R1.4** SI ya existe la misma clase el mismo día a la misma hora, ENTONCES el sistema DEBERÁ rechazarla con "Esa clase ya está ese día a esa hora." y no guardar nada.
- **R1.5** SI con la clase nueva o cambiada un mismo maestro quedaría con dos clases fijas que se cruzan el mismo día (según la duración de cada clase), ENTONCES el sistema DEBERÁ rechazarla con "<Maestro> ya tiene <clase> a las <hora> ese día." y no guardar nada.
- **R1.6** SI al quitar una clase fija o cambiar su día u hora hay citas próximas de esa clase en esa hora, ENTONCES el panel DEBERÁ decir cuántas son y listarlas con su botón de WhatsApp para avisar. Esas citas NO DEBERÁN cancelarse solas.

## Requisito 2: el maestro y sus clases fijas

**Historia:** Como maestro, quiero ver y ajustar mis clases fijas desde "Mi horario".

### Criterios de aceptación

- **R2.1** CUANDO un Maestro abra "Mi horario", el panel DEBERÁ mostrar sus clases fijas (las que tienen su nombre como maestro), ordenadas por día y hora.
- **R2.2** El Maestro DEBERÁ poder agregar, cambiar y quitar clases fijas solo con él como maestro y solo de clases que son suyas (su servicio tiene su nombre como maestro, o no tiene maestro). Y cancelar un día solo de sus clases fijas.
- **R2.3** SI un Maestro intenta crear, cambiar, quitar o cancelar una clase fija de otro maestro, o poner a otro maestro, ENTONCES el sistema DEBERÁ rechazarlo en el servidor sin guardar nada.

## Requisito 3: cancelar una clase un solo día

**Historia:** Como dueña, quiero cancelar una clase un día festivo sin quitarla de la semana.

### Criterios de aceptación

- **R3.1** CUANDO Dueño, Gerencia o Recepción (o el Maestro, en sus clases) cancele una clase fija en una fecha, el sistema DEBERÁ guardar esa fecha como cancelada solo para esa clase. Las demás semanas siguen igual.
- **R3.2** SI la fecha ya pasó o no cae en el día de la semana de la clase, ENTONCES el sistema DEBERÁ rechazarla sin guardar nada.
- **R3.3** SI al cancelar ya hay citas de esa clase esa fecha, ENTONCES el panel DEBERÁ decir cuántas son y listarlas con su botón de WhatsApp. Esas citas NO DEBERÁN cancelarse solas.
- **R3.4** CUANDO se quite la cancelación de una fecha que no ha pasado, la clase DEBERÁ volver a ofrecerse ese día.
- **R3.5** El panel DEBERÁ mostrar en cada clase fija sus próximas fechas canceladas.

## Requisito 4: apartar una clase fija

**Historia:** Como alumna, quiero ver solo las horas reales de la clase y apartar una de ellas.

### Criterios de aceptación

- **R4.1** MIENTRAS una clase tenga al menos una clase fija activa, la página de reservas DEBERÁ ofrecer para esa clase solo los días de la semana que tiene y, en cada uno, solo sus horas, con los lugares libres de esa clase a esa hora.
- **R4.2** CUANDO la alumna elija una clase fija, la cita DEBERÁ quedar con el maestro de ese día y hora, sin preguntarle con quién.
- **R4.3** SI una fecha está cancelada para esa clase, ENTONCES la página NO DEBERÁ ofrecer esa hora ese día. SI era la única hora de ese día, el día DEBERÁ verse sin horarios, con el texto "Sin clase este día".
- **R4.4** Una clase con horas fijas DEBERÁ apartarse sola. SI la alumna intenta elegirla junto con otro servicio, ENTONCES la página DEBERÁ explicar "Esta clase se aparta sola." y no juntarlas.
- **R4.5** Las clases fijas DEBERÁN ofrecerse a su hora aunque caigan fuera del horario general o del horario del maestro, o en un día de descanso: la clase fija manda sobre esos horarios.
- **R4.6** MIENTRAS una clase no tenga clases fijas, la página DEBERÁ apartarla igual que hoy. Los negocios sin clases fijas no DEBERÁN ver ningún cambio.
- **R4.7** CUANDO una alumna reagende una cita de clase fija (desde "Mis reservas" o la recepción desde el panel), el sistema DEBERÁ ofrecer y aceptar solo otras clases fijas de la misma clase.

## Requisito 5: Seguridad (obligatorio)

**Historia:** Como dueña, quiero que nadie aparte fuera de las clases reales ni cambie mis clases sin permiso.

### Criterios de aceptación

- **R5.1** SI llega a `create_booking` o a reagendar una cita de una clase con clases fijas para un día y hora que no son una de ellas, o para una fecha cancelada, ENTONCES el servidor DEBERÁ rechazarla con `not_a_class_time` sin guardar nada, aunque no venga de la página.
- **R5.2** SI llega a `create_booking` una cita que junta una clase fija con otro servicio, ENTONCES el servidor DEBERÁ rechazarla con `class_alone` sin guardar nada.
- **R5.3** CUANDO el servidor acepte una cita de clase fija, DEBERÁ guardarla con el maestro de esa clase fija, aunque el pedido traiga otro.
- **R5.4** Las tablas nuevas DEBERÁN tener RLS. Cualquiera puede leer las clases fijas y sus fechas canceladas (son públicas, como los servicios). Solo Dueño, Gerencia y Recepción de ese negocio pueden crear, cambiar o quitar cualquiera. El Maestro, solo lo de R2.2. Nadie puede tocar las de otro negocio.
- **R5.5** SI llega una clase fija con hora inválida (fuera de 00:00–23:59), día fuera de 0–6, servicio o maestro de otro negocio, ENTONCES la base DEBERÁ rechazarla sin guardar nada.
- **R5.6** Las tablas nuevas NO DEBERÁN guardar datos de clientes finales. Las listas de citas afectadas (R1.6, R3.3) las ve solo quien ya podía verlas: Dueño, Gerencia y Recepción todas; el Maestro solo las suyas.
- **R5.7** Para evitar abuso, un negocio NO DEBERÁ poder tener más de 300 clases fijas activas ni más de 500 fechas canceladas próximas. Pasado el límite, la base rechaza las nuevas.
