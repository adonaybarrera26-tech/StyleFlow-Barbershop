# Requisitos: tarjeta de lealtad (sellos)

Issue: adonaybarrera26-tech/balam-logic#24 (este repo tiene los Issues desactivados) · Sin sprint (el backlog no tiene milestones)

## Introducción

Violeta, dueña de C.A.M.I Interlomas, quiere un sistema de fidelidad. Se eligió la forma más fácil de entender y de operar: una **tarjeta de sellos**.

- **Cómo se ganan:** cada clase que ya pasó es un sello, y se cuentan solas por celular. Nadie tiene que marcar nada.
- **El premio:** al juntar la meta (por ejemplo, 10), la alumna se gana el premio (por ejemplo, "1 clase gratis").
- **Quién la ve:** la alumna ve su avance en "Mis reservas", y el equipo lo ve en Clientes.
- **Cómo se canjea:** el premio se entrega en persona. El equipo lo marca en el panel y la tarjeta vuelve a empezar.

Es un **extra por negocio**: solo lo tiene el negocio donde Balam Logic lo activa. Por ahora es solo cami-interlomas. Los demás negocios no ven ningún cambio.

**Depende de #22 (clases fijas).** Esta spec usa las tablas `class_times` y `class_cancellations` de #22 para no dar sellos por las clases canceladas (R1.7). El orden de construcción es #23, luego #22 y luego #24: esta spec se construye en una rama nueva desde main **después de que #22 esté unida**.

**Datos comprobados en la base** (15 dic 2026, solo lectura):
- El slug `cami-interlomas` existe, con giro estudio y plan Completa.
- Cami tiene 8 citas, 4 de ellas ya pasadas, con un máximo de 2 por celular.
- Las 8 están en "pendiente": Cami no usa "Confirmar".
- El negocio con más citas tiene 45.

**Decisiones** (tomadas para que sea fácil):
- **Cuenta desde que se activa.** La tarjeta empieza en cero el día que se activa. Las clases de antes no cuentan, para que no salgan premios de golpe.
- **Cuenta toda cita que ya pasó**, esté confirmada o no, porque Cami no confirma sus citas.
  - Riesgo aceptado: alguien podría apartar clases y no ir, solo para juntar sellos.
  - Cómo se controla: el premio se entrega en persona. Al entregarlo, el panel enseña las fechas de las clases que cuentan, para que Recepción las revise. Si alguien no llegó a una clase, Recepción borra esa cita y deja de contar. Si a esa fecha y hora hay varias citas del mismo celular (R1.8), hay que borrarlas todas: mientras quede una, el sello sigue.
  - Borrar esa cita también la quita del historial del cliente en Clientes y del Resumen de ventas, porque es la misma cita. Se acepta: si no vino, tampoco fue una venta.
- **No cuentan las clases canceladas.** Con #22, las citas de una fecha cancelada de una clase fija (un festivo) siguen apartadas y no se cancelan solas (#22 R4.1, R4.4). Esas citas NO dan sello, aunque su fecha ya haya pasado (R1.7).
  - Las citas que quedan de una clase fija que se quitó o se cambió de día u hora (#22 R2.2) sí cuentan si nadie las cancela o reagenda. El panel de #22 ya las lista con su WhatsApp para que el equipo decida, y la revisión de fechas de R3.3 las enseña. Riesgo aceptado.
  - Si después se quita la clase fija o se cambia su hora, sus fechas canceladas que ya pasaron dejan de reconocerse (#22 las borra con la clase fija o ya no coincide la hora), y esas citas vuelven a contar. Riesgo aceptado, con la misma revisión de R3.3.
- **Un sello por fecha y hora** (decisión tomada por defecto, **pendiente de que el usuario la confirme**). Varias citas del mismo celular en la misma fecha y hora cuentan como 1 sello, en cualquier servicio o sucursal (R1.8). Así nadie junta 3 sellos apartando 3 lugares en la misma clase.
  - Consecuencia: una mamá que aparta con su celular para sus dos hijas a la misma hora suma 1 sello, no 2.
- **El celular es la tarjeta.** Quien conozca un celular puede ver en "Mis reservas" cuántos sellos lleva, del 0 a la meta. Riesgo aceptado, pero con más de lo que hoy se ve (hoy, un celular sin citas próximas no revela nada). Con la tarjeta, quien conozca el celular sabe:
  - que ese celular ha ido al negocio desde que se activó la tarjeta;
  - cuántas clases lleva en su tarjeta;
  - qué días fue, si consulta cada día;
  - cuándo le entregaron su premio, porque los sellos bajan de golpe.

  No ve nombres, fechas ni citas.
- **Cuánto se guardan los canjes.** Los canjes se conservan mientras el negocio exista, y se borran solos (en cascada) si Balam Logic borra el negocio. Si una persona pide que se borre su información, el Dueño se lo pide a Balam Logic, que borra a mano sus canjes con SQL acotado por negocio y celular (`design.md`, Fuera de alcance). No hay pantalla para eso.

Palabras que usa esta spec:
- **Sello:** una cita que ya pasó, desde el día en que se activó la tarjeta. Ya pasó si su fecha es anterior a hoy en hora de Ciudad de México.
  - Una cita con varios servicios es 1 sello.
  - Se suman las citas de todas las sucursales.
  - Un celular compartido por dos personas es una sola tarjeta.
  - Varias citas del mismo celular en la misma fecha y hora son 1 sello (R1.8).
  - Una cita de una fecha cancelada de una clase fija no es sello (R1.7).
- **Canje:** cuando se entrega un premio. Gasta tantos sellos como la meta que había ese día.
- **Sellos de la tarjeta:** sellos ganados menos sellos gastados en canjes, y nunca menos de 0. Un celular sin sellos ganados tiene 0, con o sin canjes (R1.9). Solo cuentan los canjes hechos desde el momento de activación (la hora exacta, R1.5), así que al volver a activar una tarjeta, empieza de cero.
- **Idioma:** la tarjeta solo está en español. En un negocio con inglés se ve en español.

## Requisito 1: el extra se activa por negocio

**Historia:** Como Balam Logic, quiero activar la tarjeta solo en los negocios que la contratan.

### Criterios de aceptación

- **R1.1** MIENTRAS un negocio no tenga la tarjeta activada, o tenga plan Básica (sin agenda), la app NO DEBERÁ mostrar nada de la tarjeta: ni en la portada, ni en "Mis reservas", ni en Clientes, ni en Configuración.
- **R1.2** El sistema DEBERÁ dejar activar o desactivar la tarjeta solo desde la base, a Balam Logic. Nadie del panel del negocio DEBERÁ poder activarla, desactivarla ni cambiar desde qué día cuenta, ni con una llamada directa a la API.
- **R1.3** Retirado: es un paso de operación, ver `tasks.md` (tarea 6, activar cami-interlomas después del merge).
- **R1.4** El sistema DEBERÁ contar solo las citas con fecha igual o posterior al día en que se activó la tarjeta.
- **R1.5** CUANDO Balam Logic vuelva a activar una tarjeta que estuvo apagada, la tarjeta DEBERÁ empezar de cero: no cuentan las citas ni los canjes de antes, aunque se reactive el mismo día de un canje.
  - Las citas se cortan por **día**: cuenta toda cita con fecha igual o posterior al día de la reactivación. Una cita de ese mismo día, aunque sea de una hora anterior a la reactivación, sí cuenta (se acepta, porque la cita no guarda la hora exacta en que pasó).
  - Los canjes se cortan por la **hora exacta**: un canje de antes de la reactivación no se resta, aunque sea del mismo día.
- **R1.6** SI el negocio tiene la tarjeta apagada o plan Básica, ENTONCES el servidor, aunque la llamada no venga del panel:
  - DEBERÁ rechazar el canje con `loyalty_off` sin guardar nada;
  - DEBERÁ rechazar con `loyalty_off` la lectura de las fechas de R3.3;
  - NO DEBERÁ cambiar la meta ni el premio;
  - DEBERÁ regresar una lista vacía (no un error) al pedir los sellos del panel.

  Un negocio que no tiene fila de tarjeta (casi todos) cuenta como tarjeta apagada: las dos funciones públicas regresan `null` y las del panel responden como arriba.
- **R1.7** El sistema NO DEBERÁ contar como sello una cita de una fecha cancelada de una clase fija (#22): la que es del servicio de esa clase fija, a su hora, en la fecha cancelada. Tampoco DEBERÁ enseñarla en las fechas de R3.3.
- **R1.8** El sistema DEBERÁ contar como 1 solo sello todas las citas de un mismo celular en la misma fecha y hora, en cualquier servicio o sucursal. En las fechas de R3.3 esa fecha y hora DEBERÁ salir una sola vez.
- **R1.9** SI un celular no tiene ninguna cita que cuente (nunca vino, o le borraron todas sus citas), ENTONCES el sistema DEBERÁ darle 0 sellos, tenga o no canjes, en el panel, en "Mis reservas" y al canjear: "Mis reservas" DEBERÁ mostrar el texto de R2.3 (no el de R2.2) y el canje DEBERÁ rechazarse como dice R3.4.

## Requisito 2: la alumna ve su tarjeta

**Historia:** Como alumna, quiero saber cuántas clases llevo y cuánto me falta para mi premio.

### Criterios de aceptación

- **R2.1** CUANDO la alumna busque sus citas en "Mis reservas" con su celular, la página DEBERÁ mostrar su tarjeta, también si no tiene citas próximas: una fila de círculos (tantos como la meta, en renglones de 10) con los sellos marcados, y el texto:
  - con 7 de 10: "Tarjeta de lealtad: llevas 7 de 10 clases · Te faltan 3 para: 1 clase gratis";
  - con 1 de 10: "Tarjeta de lealtad: llevas 1 de 10 clases · Te faltan 9 para: 1 clase gratis";
  - con 9 de 10: "Tarjeta de lealtad: llevas 9 de 10 clases · Te falta 1 para: 1 clase gratis".

  En un negocio de clases dice "clases" y en uno de citas dice "citas": el texto base se escribe con "citas" y `w()` lo cambia a "clases". El premio es texto libre del negocio y no pasa por `w()`.
- **R2.2** SI ya juntó la meta, ENTONCES DEBERÁ mostrar los círculos llenos y "¡Ya tienes tu premio: 1 clase gratis! Pídelo en tu próxima visita.".
- **R2.3** SI ese celular todavía no tiene sellos, ENTONCES DEBERÁ mostrar "Tarjeta de lealtad: cada 10 clases te regalamos 1 clase gratis.".
- **R2.4** DONDE el negocio tenga la tarjeta activada, la portada DEBERÁ mostrar una tarjeta corta, con un enlace a "Mis reservas": "Tarjeta de lealtad: cada 10 clases te regalamos 1 clase gratis. Consulta tu avance en Mis reservas.".
- **R2.5** SI no se puede leer la tarjeta (sin internet, error del servidor), ENTONCES "Mis reservas" DEBERÁ seguir mostrando las citas, sin la tarjeta y sin mensaje de error.
- **R2.6** CUANDO la alumna cambie el celular o vuelva a buscar, "Mis reservas" DEBERÁ quitar la tarjeta que estaba en pantalla y mostrar solo la del celular de la búsqueda más reciente, aunque la respuesta de una búsqueda anterior llegue después.

## Requisito 3: el equipo ve y entrega premios

**Historia:** Como dueña, gerencia o recepción, quiero ver los sellos de cada alumna y entregar su premio.

### Criterios de aceptación

- **R3.1** DONDE el negocio tenga la tarjeta activada, la pestaña Clientes DEBERÁ:
  - mostrar en cada cliente sus sellos ("7 de 10"), con el número que da el servidor (R3.7);
  - tener un filtro "Con premio listo" para los clientes que ya juntaron la meta;
  - agregar la columna "Sellos" al Excel de Clientes.
- **R3.2** CUANDO un cliente tenga la meta o más, Clientes DEBERÁ mostrarle:
  - la marca "Premio listo";
  - el botón "Entregar premio";
  - un botón de WhatsApp con el mensaje "¡Hola <primer nombre>! Ya completaste tu tarjeta de lealtad en <negocio>: tu premio es 1 clase gratis. Pídelo en tu próxima visita."
- **R3.3** CUANDO toquen "Entregar premio", el panel DEBERÁ pedir confirmación y enseñar, bajo el título "Las citas que cuentan para este premio:", las fechas y horas de esas citas (las más recientes, tantas como la meta), cada una con el nombre de su clase o servicio (si a esa fecha y hora tiene varias citas, todos los nombres, separados por coma), con la nota: "Si no vino a alguna, bórrala en Citas con «Cancelar cita» y no le mandes el aviso de cancelación. Si a esa fecha y hora tiene varias citas, bórralas todas.".
  - En un negocio de clases el título dice "Las clases que cuentan para este premio:": el texto base se escribe con "citas" y `w()` lo cambia. La nota no pasa por `w()`, porque nombra la pestaña "Citas" y el botón «Cancelar cita» del panel, que se llaman igual en todos los negocios.
  - Borrar esa cita también la quita del historial del cliente en Clientes y del Resumen de ventas (riesgo aceptado en Decisiones).
  - Las citas de una fecha cancelada de una clase fija no salen en esta lista porque no cuentan (R1.7), así que no hace falta marcarlas.
  - Varias citas a la misma fecha y hora salen una vez (R1.8), y el sello solo se quita si se borran todas: por eso la nota lo pide.
- **R3.4** SI el cliente no tiene la meta completa, ENTONCES el servidor DEBERÁ rechazar el canje con "Todavía no completa su tarjeta." sin guardar nada, aunque la llamada no venga del panel.
- **R3.5** CUANDO Dueño o Gerencia deshaga un canje del mismo día ("Deshacer"), el sistema DEBERÁ borrarlo y los sellos DEBERÁN volver.
- **R3.6** El sistema NO DEBERÁ dejar al Maestro ver los sellos ni entregar premios en el panel: hoy no ve Clientes. (Fuera del panel, como cualquier persona, solo vería en "Mis reservas" los sellos de un celular que conozca: R5.3.)
- **R3.7** El sistema DEBERÁ sacar de la misma cuenta en la base los sellos que ve el panel y los que cuenta el servidor al canjear. El panel DEBERÁ volver a leerlos al actualizar la agenda (con "Actualizar" o con la actualización automática de cada 5 minutos), al borrar una cita, al entregar y al deshacer, siempre con el nivel de acceso actual de la persona. Así no dice "Premio listo" cuando el servidor diría que no.
- **R3.8** SI Recepción borra citas que ya contaron para un premio entregado, ENTONCES los sellos de la tarjeta DEBERÁN quedar en 0 (el panel muestra "0 de 10" y "Mis reservas" muestra el texto de R2.3, sin número), y las clases nuevas DEBERÁN cubrir primero lo que falta.
- **R3.9** SI no se pueden leer los sellos, ENTONCES Citas y Clientes DEBERÁN mostrarse igual, sin la tarjeta: ni "0 de 10" ni el filtro. El Maestro no los pide.
- **R3.10** Para controlar el riesgo aceptado de las citas a las que no llegaron:
  - CUANDO se borre una cita que ya pasó, el panel DEBERÁ volver a leer los sellos, así que deja de decir "Premio listo" si ya no le alcanza;
  - SI no se pueden leer las fechas de R3.3, ENTONCES el panel NO DEBERÁ dejar confirmar el premio.
- **R3.11** SI un cliente tiene más sellos que la meta, ENTONCES Clientes DEBERÁ mostrar "10 de 10" con "Premio listo", en la lista y en el Excel, sin pasar de la meta. Los sellos de más DEBERÁN seguir guardados: al entregar el premio se gastan solo los de la meta, y los que sobran cuentan para la siguiente tarjeta (con 13 de 10, después de entregar queda "3 de 10").
- **R3.12** SI el filtro "Con premio listo" no encuentra a nadie, ENTONCES Clientes DEBERÁ decir "Nadie tiene su premio listo todavía.".
- **R3.13** CUANDO Dueño, Gerencia o Recepción confirme la entrega de R3.3, el sistema DEBERÁ guardar el canje con la meta de ese día como sellos gastados, y los sellos del cliente DEBERÁN bajar en esa cantidad.
- **R3.14** SI llegan fuera de orden las respuestas de varias recargas de los sellos (R3.7), ENTONCES el panel DEBERÁ mostrar solo la de la recarga más reciente y descartar las que lleguen tarde.

## Requisito 4: Configuración

**Historia:** Como dueña, quiero decidir la meta y el premio.

### Criterios de aceptación

- **R4.1** DONDE el negocio tenga la tarjeta activada y plan Completa, Configuración DEBERÁ dejar a Dueño y Gerencia cambiar:
  - la meta, de 3 a 50 sellos;
  - el premio, un texto de una sola línea de 3 a 80 caracteres, por ejemplo "1 clase gratis".
- **R4.2** CUANDO cambie la meta, los canjes de antes NO DEBERÁN cambiar: cada uno gastó la meta de su día. Desde ahí se usa la meta nueva.
- **R4.3** SI no se puede guardar la meta o el premio (sin internet, error del servidor o un valor fuera de rango), ENTONCES Configuración DEBERÁ decir "No se pudo guardar la tarjeta de lealtad. Intenta de nuevo." y dejar en pantalla lo que se escribió.

## Requisito 5: Seguridad (obligatorio)

**Historia:** Como dueña, quiero que nadie se regale premios ni vea datos de otras alumnas.

### Criterios de aceptación

- **R5.1** El sistema DEBERÁ tener RLS en las tablas nuevas:
  - **La tarjeta del negocio** (meta, premio, desde qué día cuenta):
    - la leen solo los admins de ese negocio; las demás personas la ven a través de las funciones de R5.3;
    - la cambian solo Dueño y Gerencia de ese negocio, solo la meta y el premio, y solo con la tarjeta activa y plan Completa (R1.6).
  - **Los canjes:**
    - los leen Dueño, Gerencia y Recepción de ese negocio;
    - se crean solo con la función de canje (R3.4);
    - los borran Dueño y Gerencia, solo si son de hoy.

  Nadie de otro negocio DEBERÁ poder hacer nada.
- **R5.2** El sistema DEBERÁ guardar en cada canje solo:
  - los últimos 10 dígitos del celular;
  - cuándo se hizo;
  - cuántos sellos gastó;
  - quién lo hizo.

  NO DEBERÁ guardar nombres ni otros datos.
- **R5.3** El sistema DEBERÁ dar en las funciones públicas solo lo necesario:
  - `get_loyalty_program(negocio)`: la meta y el premio, si la tarjeta está activa y el plan es Completa;
  - `get_my_loyalty(negocio, celular)`: además, los sellos de ese celular, como máximo la meta.

  Ninguna DEBERÁ regresar nombres, fechas ni citas. Las fechas de R3.3 solo las da una función para Dueño, Gerencia y Recepción, con la hora y el nombre de la clase o servicio, sin nombres de clientes.
- **R5.4** SI llega una meta fuera de 3–50, o un premio fuera de 3–80 caracteres, con saltos de línea u otros caracteres de control (como tabuladores) o con los separadores de línea de Unicode U+2028 y U+2029, ENTONCES la base DEBERÁ rechazarlo sin guardar nada. Así el premio no puede meter renglones de más en el mensaje de WhatsApp de R3.2 ni en la tarjeta.
  - **El celular sigue una sola regla**, la misma de `get_my_tickets` y `create_booking`: se limpia a dígitos; si quedan menos de 10 o más de 15, se rechaza con `invalid_phone` sin guardar nada; si no, se usa y se guarda la llave de los últimos 10 dígitos. Así "+52 1 55 0000 2424" y "55 0000 2424" son la misma tarjeta.
- **R5.5** El sistema DEBERÁ contar los sellos en el servidor al canjear (R3.4), con un candado por negocio y celular, para que dos canjes al mismo tiempo no gasten más sellos de los que hay.
- **R5.6** SI se intenta deshacer un canje de otro día, ENTONCES la base NO DEBERÁ borrar nada y el panel DEBERÁ decir "Solo se puede deshacer un premio entregado hoy.". Esto NO DEBERÁ impedir que Balam Logic borre un negocio completo.
- **R5.7** El sistema NO DEBERÁ borrar solo las citas pasadas, porque son los sellos de las tarjetas.
- **R5.8** SI quien llama a la lectura de sellos del panel, a la de las fechas de R3.3 o al canje no es Dueño, Gerencia ni Recepción de ese negocio (un admin de otro negocio, un usuario con sesión que no es admin, o el Maestro), ENTONCES el servidor DEBERÁ rechazarlo con `not_allowed` sin regresar ningún celular ni sello y sin guardar nada.
- **R5.9** SI, con la tarjeta activa, la consulta de "Mis reservas", la lectura de las fechas de R3.3 o el canje reciben un celular que no cumple la regla de R5.4 (también vacío o sin celular), ENTONCES el servidor DEBERÁ rechazarlo con `invalid_phone`, sin regresar ni guardar nada. Una consulta de un solo celular NUNCA DEBERÁ contar ni regresar los sellos de todo el negocio.
