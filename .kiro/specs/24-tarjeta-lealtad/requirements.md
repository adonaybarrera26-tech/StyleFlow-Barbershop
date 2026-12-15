# Requisitos: tarjeta de lealtad (sellos)

Issue: adonaybarrera26-tech/balam-logic#24 (este repo tiene los Issues desactivados) · Sin sprint (el backlog no tiene milestones)

## Introducción

Violeta, dueña de C.A.M.I Interlomas, quiere un sistema de fidelidad. Se eligió la forma más fácil de entender y de operar: una **tarjeta de sellos**.

- **Cómo se ganan:** cada cita que ya pasó es un sello, y se cuentan solas por celular. En un estudio la app dice "clase", así que una clase que ya pasó es un sello. Nadie tiene que marcar nada.
- **El premio:** al juntar la meta (por ejemplo, 10), la alumna se gana el premio (por ejemplo, "1 clase gratis").
- **Quién la ve:** la alumna ve su avance en "Mis reservas", y el equipo lo ve en Clientes.
- **Cómo se canjea:** al entregar el premio en el negocio, el equipo lo marca en el panel y la tarjeta vuelve a empezar.

Es un **extra por negocio**: solo lo tiene el negocio donde Balam Logic lo activa. Por ahora solo cami-interlomas. Los demás negocios y las demos no ven ningún cambio.

Palabras que usa esta spec:
- **Sello:** una cita que ya pasó. Su fecha es anterior a hoy en hora de Ciudad de México, igual que "citas que ya pasaron" en Clientes.
- **Canje:** cuando se entrega un premio. Gasta tantos sellos como la meta que había ese día.
- **Sellos de la tarjeta:** sellos ganados menos sellos gastados en canjes.

## Requisito 1: el extra se activa por negocio

**Historia:** Como Balam Logic, quiero activar la tarjeta solo en los negocios que la contratan.

### Criterios de aceptación

- **R1.1** MIENTRAS un negocio no tenga la tarjeta activada, la app NO DEBERÁ mostrar nada de la tarjeta: ni en la portada, ni en "Mis reservas", ni en Clientes, ni en Configuración.
- **R1.2** La tarjeta DEBERÁ activarse o desactivarse solo desde la base, por Balam Logic. Nadie del panel del negocio DEBERÁ poder activarla ni desactivarla, ni con una llamada directa a la API.
- **R1.3** CUANDO se aplique este cambio, la tarjeta DEBERÁ quedar activada para cami-interlomas con meta de 10 sellos y premio "1 clase gratis". Violeta puede cambiar los dos en Configuración (R4.1).

## Requisito 2: la alumna ve su tarjeta

**Historia:** Como alumna, quiero saber cuántas clases llevo y cuánto me falta para mi premio.

### Criterios de aceptación

- **R2.1** CUANDO la alumna busque sus citas en "Mis reservas" con su celular, la página DEBERÁ mostrar su tarjeta: "Tarjeta de lealtad: llevas 7 de 10 · Te faltan 3 para: 1 clase gratis". Arriba, una fila de 10 círculos con 7 marcados. Se dice "1 sello" o "2 sellos" según el número, y "clase" o "cita" según el negocio (`w()`).
- **R2.2** SI ya juntó la meta o más, ENTONCES DEBERÁ mostrar "¡Ya tienes tu premio: 1 clase gratis! Pídelo en tu próxima visita.".
- **R2.3** SI ese celular todavía no tiene sellos, ENTONCES DEBERÁ mostrar "Tarjeta de lealtad: cada 10 clases te regalamos 1 clase gratis.".
- **R2.4** DONDE el negocio tenga la tarjeta activada, la portada DEBERÁ mostrar una tarjeta corta: "Tarjeta de lealtad: cada 10 clases te regalamos 1 clase gratis. Consulta tu avance en Mis reservas.", con un enlace a "Mis reservas".

## Requisito 3: el equipo ve y entrega premios

**Historia:** Como dueña, gerencia o recepción, quiero ver los sellos de cada alumna y entregar su premio.

### Criterios de aceptación

- **R3.1** DONDE el negocio tenga la tarjeta activada, la pestaña Clientes DEBERÁ mostrar en cada cliente sus sellos ("7 de 10"). Y DEBERÁ tener un filtro "Con premio listo" para los clientes que ya juntaron la meta.
- **R3.2** CUANDO un cliente tenga la meta o más, Clientes DEBERÁ mostrarle:
  - la marca "Premio listo";
  - el botón "Entregar premio";
  - un botón de WhatsApp con el mensaje "¡Hola <nombre>! Ya completaste tu tarjeta de lealtad en <negocio>: tu premio es 1 clase gratis. Pídelo en tu próxima visita."
- **R3.3** CUANDO Dueño, Gerencia o Recepción toque "Entregar premio" y lo confirme, el sistema DEBERÁ guardar el canje con la meta de ese día como sellos gastados. Los sellos del cliente DEBERÁN bajar en esa cantidad.
- **R3.4** SI el cliente no tiene la meta completa, ENTONCES el servidor DEBERÁ rechazar el canje con "Todavía no completa su tarjeta." sin guardar nada, aunque la llamada no venga del panel.
- **R3.5** CUANDO Dueño o Gerencia deshaga un canje del mismo día ("Deshacer"), el sistema DEBERÁ borrarlo y los sellos DEBERÁN volver.
- **R3.6** El Maestro NO DEBERÁ ver los sellos ni entregar premios: hoy no ve Clientes.

## Requisito 4: Configuración

**Historia:** Como dueña, quiero decidir la meta y el premio.

### Criterios de aceptación

- **R4.1** DONDE el negocio tenga la tarjeta activada, Configuración DEBERÁ dejar a Dueño y Gerencia cambiar:
  - la meta, de 3 a 50 sellos;
  - el premio, un texto de 3 a 80 caracteres, por ejemplo "1 clase gratis".
- **R4.2** CUANDO cambie la meta, los canjes de antes NO DEBERÁN cambiar: cada uno gastó la meta de su día. Desde ahí se usa la meta nueva.

## Requisito 5: Seguridad (obligatorio)

**Historia:** Como dueña, quiero que nadie se regale premios ni vea datos de otras alumnas.

### Criterios de aceptación

- **R5.1** Las tablas nuevas DEBERÁN tener RLS:
  - **La tarjeta del negocio** (meta y premio): la leen solo los admins de ese negocio, y la ven las demás personas a través de las funciones de R5.3. La cambian solo Dueño y Gerencia de ese negocio, y solo la meta y el premio.
  - **Los canjes:** los leen y crean Dueño, Gerencia y Recepción de ese negocio, y los borran Dueño y Gerencia. Nadie de otro negocio puede hacer nada.
- **R5.2** Un canje DEBERÁ guardar solo los últimos 10 dígitos del celular, cuándo se hizo, cuántos sellos gastó y quién lo hizo. NO DEBERÁ guardar nombres ni otros datos.
- **R5.3** Las funciones públicas DEBERÁN dar solo lo necesario:
  - `get_loyalty_program(negocio)`: la meta y el premio, si la tarjeta está activa;
  - `get_my_loyalty(negocio, celular)`: además, solo el número de sellos de ese celular.

  Ninguna DEBERÁ regresar nombres, fechas ni citas.
- **R5.4** SI llega una meta fuera de 3–50, un premio fuera de 3–80 caracteres, o un celular de canje que no son 10 dígitos, ENTONCES la base DEBERÁ rechazarlo sin guardar nada.
- **R5.5** El servidor DEBERÁ contar los sellos él mismo al canjear (R3.4), con un candado por negocio y celular, para que dos canjes al mismo tiempo no gasten más sellos de los que hay.
- **R5.6** SI se intenta deshacer un canje de otro día, ENTONCES el servidor DEBERÁ rechazarlo sin borrar nada.
