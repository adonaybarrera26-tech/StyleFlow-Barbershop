# Requisitos: clases con horario fijo semanal

Issue: adonaybarrera26-tech/balam-logic#22 (este repo tiene los Issues desactivados) · Sin sprint (el backlog no tiene milestones) · Depende de #21 (horas a la media hora, PR #66) y de #23 (giro "estudio", `services/classes.ts` y `services/roles.ts`, que todavía no están en main): #22 se construye después de que #23 esté unida

## Introducción

Hoy una clase se aparta en cualquier hora libre dentro del horario de su maestro. Por eso la misma clase aparece a varias horas y se puede encimar: el Box Matutino, de 90 minutos, se ofrece a las 7:00, 8:00 y 9:00.

C.A.M.I Interlomas necesita:
- que cada clase tenga sus horas fijas de la semana, con un maestro por día;
- poder cancelar una clase un solo día (un festivo) sin quitarla de la semana.

Los servicios sin horas fijas siguen igual que hoy. Todo esto es solo para **negocios de clases** (giro "Estudio de pole, yoga o baile", `category = 'estudio'`, la misma regla de #23). Una barbería u otro negocio de citas no ve nada nuevo (pedido del usuario, issue #23).

Palabras que usa esta spec:
- **Clase fija:** un servicio, un día de la semana, una hora y el maestro de ese día. Los días van de 0 = domingo a 6 = sábado (igual en JavaScript y en Postgres), y se muestran de lunes a domingo.
- **Fecha cancelada:** una fecha en que una clase fija no se da.
- **Cita de la clase fija:** una cita de ese servicio, en una fecha de ese día de la semana, a esa hora.
- **Próxima** (cita o fecha cancelada): de una fecha futura, o de hoy cuya hora todavía no llega, en hora de Ciudad de México. Una de hoy cuya hora ya llegó cuenta como pasada.
- **Sucursal de la clase:** la que tiene la clase en Servicios. Si no tiene, y el negocio tiene una sola sucursal activa, es esa; si el negocio no tiene sucursales activas, es todo el negocio; si tiene 2 o más, la clase se queda sin sucursal (R1.4).
- **Cómo se escriben día y hora** en los mensajes:
  - la hora es "7:00 a.m.", y va "a las 7:00 a.m." pero "a la 1:30 p.m.";
  - un día de la semana es "los lunes", "los sábados", "los domingos";
  - una fecha es "lunes 22 de diciembre".

Decisiones del usuario (15 dic 2026):
- **Quién captura:** Dueño, Gerencia, Recepción y Maestros.
- **Maestro:** puede ser distinto según el día, y toda clase fija lleva uno.
- **Cambio de maestro:** las citas que ya existen pasan solas al nuevo.
- **Día festivo:** se avisa a Dueño, Gerencia, Recepción y al maestro, y ellos deciden qué hacer con las citas.
- **Agenda del maestro:** la hora de su clase fija se bloquea para sus otros servicios.

## Requisito 1: capturar clases fijas

**Historia:** Como dueña, gerencia o recepción, quiero capturar las horas fijas de cada clase, para que la página solo ofrezca esas.

### Criterios de aceptación

- **R1.1** DONDE el negocio sea de clases (giro "estudio") y tenga plan Completa, el panel DEBERÁ tener una pestaña "Clases" para Dueño, Gerencia y Recepción. Ahí se ven las clases fijas por día (de lunes a domingo) y por hora, cada una con su clase, su hora ("7:30 p.m.") y su maestro. No la ven el Maestro (él usa "Mi horario"), los negocios de tours ni los de plan Básica.
- **R1.2** CUANDO Dueño, Gerencia o Recepción agregue una clase fija, el panel DEBERÁ pedir:
  - la clase (uno de los servicios del negocio);
  - uno o varios días de la semana;
  - la hora, cada media hora, como en #21;
  - el maestro: el de la clase si tiene, y si no, hay que elegirlo.

  Se guarda una clase fija por cada día elegido, todas juntas o ninguna. La clase DEBERÁ tener "Lugares por clase". SI no los tiene, ENTONCES el sistema DEBERÁ rechazarla con "Primero pon cuántos lugares tiene esta clase: Dueño o Gerencia lo hacen en Servicios." Y mientras tenga clases fijas, "Lugares por clase" NO DEBERÁ poder quedar vacío: SI se intenta vaciar en Servicios, ENTONCES el panel DEBERÁ decir "Esta clase tiene horario fijo: necesita sus lugares por clase.".
- **R1.3** El maestro de una clase fija DEBERÁ ser una ficha activa de Equipo del mismo negocio que atienda en la sucursal de la clase. SI no lo es, ENTONCES el sistema DEBERÁ rechazarla con "Elige un maestro activo de esa sucursal." sin guardar nada.
- **R1.4** La sucursal de la clase (ver "Palabras que usa esta spec") DEBERÁ calcularse con la misma regla al guardar (es la que cuenta en R1.3), al apartar y al reagendar.
  - SI el negocio tiene 2 o más sucursales activas y la clase no tiene sucursal, ENTONCES el sistema NO DEBERÁ dejarle poner clases fijas, y DEBERÁ decir "Esta clase necesita una sucursal: Dueño o Gerencia la eligen en Servicios.".
  - MIENTRAS una clase con clases fijas se quede sin sucursal (por ejemplo, porque el negocio agregó su segunda sucursal después de capturarlas), sus clases fijas NO DEBERÁN ofrecerse ni aceptarse en ninguna sucursal, y la pestaña "Clases" DEBERÁ marcarlas con "Necesita sucursal".
  - Una clase fija NO DEBERÁ ofrecerse ni aceptarse en una sucursal que no sea la de su clase.
- **R1.5** SI ya existe la misma clase el mismo día a la misma hora, ENTONCES el sistema DEBERÁ rechazarla con "Esa clase ya está ese día a esa hora." sin guardar nada.
- **R1.6** SI con la clase nueva o cambiada el maestro quedaría con dos clases fijas que se cruzan el mismo día (según la duración de cada clase), ENTONCES el sistema DEBERÁ rechazarla con "<Maestro> ya tiene <clase> <a las/a la> <hora> ese día." sin guardar nada. Ejemplo: "Carlos ya tiene Box Matutino a las 7:00 a.m. ese día.".
- **R1.7** SI la clase terminaría después de las 12:00 a.m. (hora + duración pasa de 24:00), ENTONCES el sistema DEBERÁ rechazarla con "La clase terminaría después de la medianoche." sin guardar nada.
- **R1.8** CUANDO Dueño, Gerencia o Recepción cambie una clase fija, el sistema DEBERÁ dejar cambiar su día, su hora y su maestro, o quitarla, con las mismas reglas de R1.3 a R1.7. En un mismo guardado se cambia el maestro, o el día y la hora, pero no las dos cosas. SI llegan las dos, ENTONCES el sistema DEBERÁ rechazarlo con "Cambia primero el maestro y luego el día o la hora.".
- **R1.9** SI Dueño, Gerencia, Recepción o el Maestro intenta guardar una clase fija sin elegir ningún día, ENTONCES el panel DEBERÁ decir "Elige al menos un día." sin guardar nada.
- **R1.10** MIENTRAS el negocio no tenga clases fijas, la pestaña "Clases" DEBERÁ decir "Todavía no hay clases fijas. Agrega la primera con «Agregar clase fija»." en vez de una lista vacía.

## Requisito 2: lo que pasa con las citas que ya existen

**Historia:** Como dueña, quiero que nadie se quede sin clase ni con el maestro equivocado cuando cambio las clases fijas.

### Criterios de aceptación

- **R2.1** CUANDO se cambie el maestro de una clase fija, el sistema DEBERÁ pasar al nuevo maestro todas las citas próximas de esa clase fija: las de fechas futuras, y las de hoy cuya hora todavía no llega (en hora de Ciudad de México). El panel DEBERÁ decir cuántas pasaron y listarlas con su botón de WhatsApp para avisar a cada persona. Y DEBERÁ mandar por Telegram al nuevo maestro: "Ahora das <clase> los <día> <a las/a la> <hora>: te pasaron N <clases>.". Ejemplos: "Ahora das Yoga los lunes a las 7:00 a.m.: te pasaron 3 clases." y "… te pasaron 1 clase."; con 0, "… no tenía citas apartadas.".
- **R2.2** SI al quitar una clase fija, o al cambiar su día o su hora, hay citas próximas de esa clase fija, ENTONCES el panel DEBERÁ decir cuántas son y listarlas con su botón de WhatsApp antes de confirmar. Esas citas NO DEBERÁN cancelarse solas.
- **R2.3** CUANDO una clase reciba su primera clase fija, el panel DEBERÁ listar las citas próximas de esa clase que no caen en ninguna de sus clases fijas, con su botón de WhatsApp. Esas citas NO DEBERÁN cancelarse solas.
- **R2.4** CUANDO se vaya a quitar la última clase fija de una clase, el panel DEBERÁ avisar antes de confirmar: "Esta clase volverá a apartarse en cualquier hora libre de su maestro.".
- **R2.5** CUANDO se cambie el día de una clase fija, el sistema DEBERÁ quitar sus fechas canceladas próximas (fechas futuras, y la de hoy si la hora de la clase, la de antes del cambio, todavía no llega), porque ya no caen en su día, y el panel DEBERÁ decir cuántas quitó. Las fechas canceladas pasadas se quedan como estaban.
- **R2.6** CUANDO se cree una clase fija, se le cambie el día o la hora, o se le asigne un maestro, SI ese maestro ya tiene citas próximas de cita libre que se cruzan con esa clase, ENTONCES el panel DEBERÁ listarlas con su botón de WhatsApp. Esas citas NO DEBERÁN cancelarse solas.
- **R2.7** CUANDO alguien vaya a borrar una clase que tiene clases fijas, o a ocultar a un maestro que tiene clases fijas, el panel DEBERÁ decir, antes de confirmar, cuántas clases fijas son y cuántas citas próximas tienen:
  - al borrar la clase: "Esta clase tiene N clases fijas: se quitarán con ella. Sus M citas próximas no se cancelan solas.";
  - al ocultar al maestro: "<Maestro> tiene N clases fijas: dejarán de ofrecerse hasta que las pases a otro maestro en «Clases». Sus M citas próximas no se cancelan solas.".

  Con 1 dice "1 clase fija" y "Su cita próxima no se cancela sola."; con 0 citas, "No tienen citas próximas.". Sin clases fijas, borrar y ocultar quedan igual que hoy (ocultar hoy no pregunta nada).
- **R2.8** CUANDO se cambie solo la hora de una clase fija (el mismo día), sus fechas canceladas próximas DEBERÁN seguir canceladas con la hora nueva, y SI tiene alguna, ENTONCES el panel DEBERÁ decir antes de guardar "Las fechas canceladas siguen canceladas con la hora nueva.". Es a propósito: un festivo sigue siendo festivo aunque la clase se mueva de hora.

## Requisito 3: el maestro y sus clases fijas

**Historia:** Como maestro, quiero ver y ajustar mis clases fijas desde "Mi horario".

### Criterios de aceptación

- **R3.1** DONDE el negocio sea de clases, CUANDO un Maestro abra "Mi horario", el panel DEBERÁ mostrar sus clases fijas (las que tienen su nombre), por día y hora, con sus fechas canceladas próximas. En otros negocios, "Mi horario" queda igual que hoy.
- **R3.2** El Maestro DEBERÁ poder agregar, cambiar y quitar clases fijas, y cancelar o reactivar fechas, solo cuando la clase fija es suya: tiene su nombre como maestro y su servicio también tiene su nombre. No puede poner a otro maestro.
- **R3.3** SI un Maestro intenta crear, cambiar, quitar o cancelar una clase fija que no cumple R3.2, ENTONCES el servidor DEBERÁ rechazarlo sin guardar nada.
- **R3.4** SI una clase fija tiene el nombre del Maestro pero su servicio no (no cumple R3.2), ENTONCES "Mi horario" DEBERÁ mostrarla sin botones de cambiar, quitar, cancelar ni reactivar fechas. Y SI el servidor rechaza un cambio por permisos, ENTONCES el panel DEBERÁ decir "No tienes permiso para cambiar esta clase, o alguien ya la cambió. Recarga la página." en vez de un error en inglés.
- **R3.5** DONDE el negocio sea de clases, MIENTRAS el Maestro no tenga clases fijas, "Mi horario" DEBERÁ decir "No tienes clases fijas." en vez de una lista vacía.

## Requisito 4: cancelar una clase un solo día

**Historia:** Como dueña, quiero cancelar una clase un día festivo sin quitarla de la semana, y que todo el equipo se entere.

### Criterios de aceptación

- **R4.1** CUANDO Dueño, Gerencia o Recepción (o el Maestro, en sus clases) cancele una clase fija en una fecha, el sistema DEBERÁ guardar esa fecha como cancelada solo para esa clase fija. Las demás semanas siguen igual.
- **R4.2** SI la fecha ya pasó, o es hoy y la hora de la clase ya llegó (en hora de Ciudad de México), o no cae en el día de la semana de la clase, ENTONCES el sistema DEBERÁ rechazarla con "Esa clase ya pasó o no es día de esa clase." sin guardar nada.
- **R4.3** CUANDO se cancele una fecha, el sistema DEBERÁ mandar por Telegram un aviso a los chats de todo el negocio (Dueño, Gerencia y Recepción) y a los del maestro de la clase: "📅 Se canceló <clase> del <fecha> <a las/a la> <hora>. Hay N personas apartadas: entra al panel para decidir qué hacer con sus clases.". Ejemplo: "📅 Se canceló Yoga del lunes 22 de diciembre a las 7:00 a.m. Hay 3 personas apartadas: …". Con 1 dice "Hay 1 persona apartada"; con 0, "No hay nadie apartado." y nada más.
- **R4.4** MIENTRAS una fecha esté cancelada, sus citas DEBERÁN seguir apartadas, y DEBERÁN verse con la marca "Clase cancelada este día" en Citas, en Recordatorios y en la lista de la cancelación. La marca sale en las citas de los últimos 60 días y en las próximas; las de antes de esos 60 días se ven sin marca.
  - En Citas y en la lista de la cancelación, cada una DEBERÁ tener sus botones de WhatsApp y de cancelar, que ya existen.
  - En Recordatorios NO DEBERÁN estar "Recordar" ni "Mandar otra vez", y esas citas NO DEBERÁN contarse en "por mandar".
  - Las citas NO DEBERÁN cancelarse solas.
- **R4.5** CUANDO alguien quite a mano la cancelación de una fecha que no ha pasado, la clase DEBERÁ volver a ofrecerse ese día y sus citas DEBERÁN dejar de tener la marca. Y se DEBERÁ mandar a los mismos chats: "✅ Siempre sí hay <clase> el <fecha> <a las/a la> <hora>.". Este aviso NO DEBERÁ salir cuando la fecha se borra sola: al cambiar el día (R2.5), al quitar la clase fija o al borrar el servicio.
- **R4.6** El panel DEBERÁ mostrar en cada clase fija sus próximas fechas canceladas.
- **R4.7** SI se intenta cancelar una fecha que ya estaba cancelada para esa clase fija, ENTONCES el sistema DEBERÁ rechazarlo con "Esa fecha ya estaba cancelada." sin guardar nada ni mandar aviso.
- **R4.8** SI se intenta quitar la cancelación de una fecha que ya pasó, o de hoy cuya hora ya llegó (en hora de Ciudad de México), ENTONCES el sistema DEBERÁ rechazarlo con "Esa clase ya pasó: no se puede reactivar." sin borrar nada, sin mandar aviso y sin contar en el tope de R6.10.

## Requisito 5: apartar una clase fija

**Historia:** Como alumna, quiero ver solo las horas reales de la clase y apartar una de ellas.

### Criterios de aceptación

- **R5.1** MIENTRAS una clase tenga al menos una clase fija, la página de reservas DEBERÁ ofrecer para esa clase solo sus días de la semana y, en cada día, solo sus horas, cada una con los lugares libres de esa clase a esa hora. En la tira de fechas, los días sin clase DEBERÁN verse apagados con "Sin clase".
- **R5.2** El cupo de una clase fija DEBERÁ contarse por clase, fecha y hora, sin importar el maestro de cada cita. Así no se sobrevende si cambió el maestro.
- **R5.3** CUANDO la alumna elija una hora de una clase fija, la cita DEBERÁ quedar con el maestro de esa clase fija, sin preguntarle con quién. Cada hora DEBERÁ mostrar su maestro (debajo de "7:00 a.m.", "con Carlos"). La tarjeta del servicio NO DEBERÁ decir "Con <maestro de la clase>", sino "Horario fijo".
- **R5.4** SI una fecha está cancelada para esa clase fija, ENTONCES la página NO DEBERÁ ofrecer esa hora ese día. SI era la única hora de ese día, el día DEBERÁ verse apagado con "Sin clase", igual que en R5.1.
- **R5.5** Una clase con clases fijas DEBERÁ apartarse sola. SI la alumna ya eligió otro servicio e intenta elegir una clase fija (o al revés), ENTONCES la página DEBERÁ dejar lo que ya tenía elegido y mostrar "Esta clase se aparta sola: quita lo demás para elegirla.".
- **R5.6** Las clases fijas DEBERÁN ofrecerse y aceptarse a su hora aunque caigan fuera del horario general o del horario del maestro, o en un día de descanso: la clase fija manda sobre esos horarios.
- **R5.7** MIENTRAS un maestro tenga una clase fija un día, la página y el servidor NO DEBERÁN ofrecer ni aceptar, en sus otros servicios (los de cita libre), horarios que se crucen con esa clase ese día.
- **R5.8** MIENTRAS una clase no tenga clases fijas, la página DEBERÁ apartarla igual que hoy. Los negocios sin clases fijas NO DEBERÁN ver ningún cambio, y los que no son de clases ni siquiera piden las clases fijas: si esa petición falla, su página no se cae.
- **R5.9** CUANDO una alumna reagende una cita de clase fija (desde "Mis reservas", o Recepción desde el panel), el sistema DEBERÁ ofrecer y aceptar solo clases fijas de la misma clase. La cita reagendada DEBERÁ quedar con el maestro de la clase fija nueva. Y el mensaje de WhatsApp, el boleto y los avisos de Telegram DEBERÁN nombrar y avisar a ese maestro, además de avisar al anterior si cambió. SI el maestro de la cita ya está oculto, ENTONCES la alumna DEBERÁ poder pasarse a otra clase fija de la misma clase con maestro activo, en vez de solo cancelar.
- **R5.10** SI al apartar o reagendar una clase fija el servidor la rechaza porque esa hora ya no es clase fija (se quitó, se canceló esa fecha o su maestro quedó oculto), ENTONCES la página y el panel DEBERÁN volver a cargar las clases fijas, regresar a elegir hora y decir "Esa hora ya no está disponible. Elige otra.".
- **R5.11** CUANDO se aparte una clase fija, el boleto DEBERÁ nombrar al maestro que guardó el servidor, aunque haya cambiado mientras la alumna elegía.
- **R5.12** SI la fecha es hoy y la hora de la clase fija ya llegó (en hora de Ciudad de México), ENTONCES la página NO DEBERÁ ofrecerla, y el servidor DEBERÁ rechazarla con `past_time` sin guardar nada, al apartar y al reagendar (desde "Mis reservas" o desde el panel). La página lo trata como R5.10.
- **R5.13** SI en un negocio de clases falla la carga de las clases fijas o de sus fechas canceladas, ENTONCES la página de reservas NO DEBERÁ ofrecer las horas de la cuadrícula (el servidor las rechazaría), y DEBERÁ mostrar el error de carga de siempre: "No pudimos cargar la información. Revisa tu internet e intenta de nuevo." con su botón "Reintentar".

## Requisito 6: Seguridad (obligatorio)

**Historia:** Como dueña, quiero que nadie aparte fuera de las clases reales ni cambie mis clases sin permiso.

### Criterios de aceptación

- **R6.1** SI llega a `create_booking` o a reagendar una cita de una clase con clases fijas para un día y hora que no son una de ellas, para una fecha cancelada, para una sucursal que no es la de la clase, o de una clase que se quedó sin sucursal (R1.4), ENTONCES el servidor DEBERÁ rechazarla con `not_a_class_time` sin guardar nada, aunque no venga de la página.
- **R6.2** SI llega a `create_booking` una cita que junta una clase fija con otro servicio, ENTONCES el servidor DEBERÁ rechazarla con `class_alone` sin guardar nada.
- **R6.3** CUANDO el servidor acepte una cita de clase fija, DEBERÁ ponerle el maestro de esa clase fija, ignorando el que traiga el pedido.
- **R6.4** Las tablas nuevas DEBERÁN tener RLS:
  - Cualquiera puede leer las clases fijas y sus fechas canceladas: son públicas, como los servicios.
  - Dueño, Gerencia y Recepción de ese negocio pueden crear, cambiar o quitar cualquiera.
  - El Maestro, solo lo de R3.2.
  - Nadie puede tocar las de otro negocio.
- **R6.5** SI llega una clase fija con hora inválida (fuera de 00:00–23:59), día fuera de 0–6, servicio o maestro de otro negocio, o de un negocio que no es de clases o tiene plan Básica, ENTONCES la base DEBERÁ rechazarla sin guardar nada. Cuando es de otro negocio, de otro giro o de plan Básica (`invalid_class`), el panel DEBERÁ decir "No se pudo guardar: la clase o el maestro no son de este negocio, o tu plan no incluye clases fijas. Recarga la página.".
- **R6.6** Las tablas nuevas NO DEBERÁN guardar datos de clientes finales. Las listas de citas (R2 y R4.4) DEBERÁN salir solo de las citas que cada quien ya puede ver: Dueño, Gerencia y Recepción todas, y el Maestro solo las suyas. El aviso de Telegram (R4.3) NO DEBERÁ llevar nombres ni celulares, solo cuántas citas hay.
- **R6.7** Para evitar abuso, un negocio NO DEBERÁ poder tener más de 300 clases fijas ni más de 500 fechas canceladas próximas. Pasado el límite, la base rechaza las nuevas, también con altas al mismo tiempo, y el panel DEBERÁ decir "Llegaste al límite de 300 clases fijas: quita alguna antes de agregar otra." o "Llegaste al límite de 500 fechas canceladas: reactiva alguna antes de cancelar otra.".
- **R6.8** Las funciones que ya existen y se tocan (`create_booking`, reagendar, avisos) DEBERÁN conservar todo lo que hacen hoy:
  - el maestro y el WhatsApp de cada servicio en la cita;
  - los avisos de Telegram a maestros;
  - el freno de 40 citas cada 10 minutos (`rate_limited`), el límite por celular (`too_many_bookings`, con su candado por celular) y el cupo (`slot_taken`), también en las clases fijas;
  - quién puede llamarlas: `create_booking` sigue sin permiso para `anon` ni `authenticated` (hoy los dos en falso, comprobado el 15 dic 2026), porque el CAPTCHA va en la función `reservar`.
- **R6.9** CUANDO se quite el acceso de un Maestro marcando "Borrar también su ficha de Equipo" (`remove_business_admin`), SI su ficha tiene clases fijas, ENTONCES el sistema DEBERÁ quitarle el acceso pero NO DEBERÁ borrar la ficha (igual que hoy cuando tiene citas). Y el panel DEBERÁ decir "Se quitó el acceso. Su ficha se quedó porque tiene clases fijas: pásalas a otro maestro." (lo sabe porque lee las clases fijas, que son públicas). SI la ficha se oculta (deja de estar activa), ENTONCES sus clases fijas NO DEBERÁN ofrecerse, y el panel DEBERÁ marcarlas con "Maestro oculto".
- **R6.10** Para que nadie inunde el Telegram (el bot es uno para todos los negocios), un negocio NO DEBERÁ poder hacer más de 30 cambios con aviso (cancelar o reactivar una fecha, cambiar de maestro) cada 10 minutos, también si llegan muchos en una sola petición. SI pasa del tope, ENTONCES la base DEBERÁ rechazar toda la petición con "Hiciste muchos cambios seguidos. Espera unos minutos." sin guardar nada, y el panel DEBERÁ mostrar ese mismo texto.
