# Requisitos: aviso cuando la cita termina después del cierre o cruza el descanso

Issue: adonaybarrera26-tech/balam-logic#35 (este repo tiene los Issues desactivados) · Sin sprint (el backlog no tiene milestones)

## Introducción

La app ya evita que dos citas se encimen: cuenta la duración completa en la base (`create_booking`) y en la pantalla (`services/slots.ts`). Pero solo revisa que la cita **empiece** dentro del horario y fuera del descanso, no que **termine** a tiempo. Ejemplo: Veika Estudio cierra a las 7:00 p.m. y deja apartar pestañas de 2 h a las 6:30 p.m. Adonay decidió no bloquear esas horas, porque depende de cada negocio (puede aceptarla, proponer otra hora o cobrar un extra). Esta función solo avisa a quien reserva y deja el aviso en el mensaje de WhatsApp para que lo acuerden.

Definiciones usadas abajo:
- **Horario que rige:** el de la cita según `effectiveSchedule` (el del profesional asignado; si no tiene, el de la sucursal; si no, el general). Con "Cualquiera disponible", el del profesional que la lista asigna a esa hora.
- **Hora de fin:** la hora elegida más la suma de las duraciones de los servicios elegidos (sin redondear al intervalo).
- **Termina tarde:** la hora de fin es después de la hora de cierre del horario que rige (terminar justo a la hora de cierre no cuenta).
- **Cruza el descanso:** el horario que rige tiene descanso, la cita empieza antes del inicio del descanso y la hora de fin es después de ese inicio (terminar justo al empezar el descanso no cuenta).

## Requisito 1: aviso al elegir la hora

**Historia:** Como clienta de un salón, quiero saber antes de reservar que mi servicio terminaría fuera del horario, para no llevarme una sorpresa y saber que se acuerda por WhatsApp.

### Criterios de aceptación

- **R1.1** CUANDO la página de reservas muestre una hora en la que la cita terminaría tarde o cruzaría el descanso, el sistema DEBERÁ seguir ofreciéndola y DEBERÁ mostrar en su botón la línea "termina <hora de fin>" (por ejemplo "termina 8:30 p.m."). Las horas que no terminan tarde ni cruzan el descanso DEBERÁN verse igual que hoy.
- **R1.2** CUANDO la clienta elija una hora que termina tarde, el sistema DEBERÁ mostrar debajo de los horarios un aviso con la hora de fin y la hora de cierre del horario que rige, y que le pida escribirle al negocio por WhatsApp para acordarlo (textos exactos en `design.md`). Con profesional asignado, el aviso DEBERÁ nombrar su hora de salida en vez de la del negocio.
- **R1.3** CUANDO la clienta elija una hora que cruza el descanso, el aviso DEBERÁ decir que la cita se cruza con el descanso y dar su inicio y fin. SI la cita termina tarde y además cruza el descanso, ENTONCES el aviso DEBERÁ mencionar las dos cosas.
- **R1.4** El aviso NO DEBERÁ impedir continuar ni confirmar: los botones "Continuar", "Confirmar cita" y "Reagendar cita" DEBERÁN funcionar igual que con cualquier otra hora.
- **R1.5** SI la hora de fin pasa de la medianoche, ENTONCES el sistema DEBERÁ escribirla con la hora del reloj sin fallar: en el botón "termina 1:00 a.m." y en el aviso "a la 1:00 a.m. del día siguiente".
- **R1.6** SI el servicio elegido es una clase con horario fijo, ENTONCES el sistema NO DEBERÁ mostrar la línea ni el aviso (las clases fijas no usan el horario del negocio).
- **R1.7** MIENTRAS la clienta tenga elegido "Cualquiera disponible", CUANDO a una hora la tengan libre varios profesionales, el sistema DEBERÁ asignarla al primero (en el orden de hoy) con el que la cita termina a tiempo y no cruza su descanso; solo SI ninguno cumple, ENTONCES DEBERÁ asignarla como hoy (al primero libre) y mostrar el aviso con el horario de ese profesional. Las horas ofrecidas DEBERÁN ser las mismas que hoy.
- **R1.8** Los textos DEBERÁN decir "a la" con la 1 ("a la 1:30 p.m.") y "a las" con las demás horas, y DEBERÁN pasar por el vocabulario del negocio (`w()`), para que un negocio de clases diga "clase" en vez de "cita". Los textos nuevos solo van en español (la página de reservas solo está en español), también en el ticket de un negocio con inglés activo.

## Requisito 2: el aviso llega al resumen, al reagendar y a WhatsApp

**Historia:** Como dueña del negocio, quiero que la clienta me escriba sabiendo que su cita termina fuera de horario, para acordar con ella por WhatsApp.

### Criterios de aceptación

- **R2.1** CUANDO la hora elegida termine tarde o cruce el descanso, el resumen de la cita (antes de "Confirmar cita") DEBERÁ mostrar el mismo aviso de R1.2 y R1.3.
- **R2.2** CUANDO una clienta reagende (desde "Mis reservas" o con el botón "Reagendar" del ticket) a una hora que termina tarde o cruza el descanso, el sistema DEBERÁ mostrar la línea de R1.1 y el aviso de R1.2 y R1.3 igual que al reservar, calculados con la duración actual de los servicios (la misma con la que la base vuelve a guardar la cita).
- **R2.3** CUANDO se guarde una cita que termina tarde o cruza el descanso y se abra su ticket justo después de reservar o reagendar, el ticket DEBERÁ mostrar el aviso, y el mensaje de "Confirmar por WhatsApp" (o "Avisar por WhatsApp" al reagendar) DEBERÁ incluir una línea con la hora de fin, el motivo (cierre del negocio, salida del profesional o descanso) y la pregunta de si se puede (textos exactos en `design.md`).
- **R2.4** SI la cita termina a tiempo, ENTONCES la página, el ticket y los mensajes de WhatsApp DEBERÁN quedar exactamente como hoy (sin línea, sin aviso).

## Requisito 3: Seguridad (obligatorio)

**Historia:** Como dueño del negocio, quiero que este cambio no abra nada nuevo en mis datos ni en los de mis clientes.

### Criterios de aceptación

- **R3.1** El cambio NO DEBERÁ tocar la base de datos: ni `create_booking`, ni tablas, políticas RLS o permisos (`grant`). La base DEBERÁ seguir rechazando igual que hoy una hora que empieza fuera del horario, en el descanso o encima de otra cita (por ejemplo, una cita de 3 h a las 9:00 sigue bloqueando las 10:00 y las 11:00).
- **R3.2** El aviso NO DEBERÁ guardar ni enviar datos nuevos: solo usa el horario, el descanso, la duración y el nombre del profesional que la página ya tiene. La línea nueva de WhatsApp DEBERÁ ir dentro del mismo enlace `https://wa.me/...` de hoy, codificada igual que el resto del mensaje, y NO DEBERÁ llevar el nombre ni el celular de la clienta más allá de lo que el mensaje ya trae.
- **R3.3** Los textos del aviso (incluido el nombre del profesional, que captura el negocio) DEBERÁN mostrarse como texto normal de React, sin `dangerouslySetInnerHTML` ni HTML armado a mano.
