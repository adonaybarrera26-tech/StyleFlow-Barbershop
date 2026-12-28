# Requisitos: conectar la app de un cliente a su Claude, con inicio de sesión

Issue: adonaybarrera26-tech/balam-logic#39. Sin sprint. Plan aprobado por Adonay el 28 dic 2026.

## Introducción

Violeta (Cami Interlomas) va a conectar su app a su cuenta de Claude para preguntar por su agenda. Hoy solo existe `mcp-demo`: abierto, sin inicio de sesión y amarrado a `demo-barberia`. Esta spec hace la versión para clientes reales: cada quien entra con su correo y contraseña del panel, ve solo su negocio y **solo consulta** (nada se crea, cambia ni cancela).

Definiciones:
- **Conector:** la función nueva `mcp-negocio` de Supabase.
- **Enlace del negocio:** `https://hiyxtvjgcycltbmusfem.supabase.co/functions/v1/mcp-negocio/<slug>`.
- **Pase de IA:** el token que Supabase le da a Claude cuando la persona autoriza. Trae `client_id`; el de una sesión normal del panel no.
- **Conexión activa:** el negocio tiene fila en `ai_connections` con `enabled = true` y `now() < expires_at`.

## Requisito 1: el pase de IA no sirve para nada más (va primero)

**Historia:** Como dueña, quiero que conectar una IA no le dé las llaves de mi panel.

Por qué: el pase de Supabase lleva el correo y el rol `authenticated` de la persona. Las reglas de la base deciden por correo, así que sin este requisito quien tenga el pase podría cambiar precios, borrar citas o dar accesos llamando a la base directo. Los permisos (scopes) de Supabase no lo limitan.

- **R1.1** SI llega a la API de datos (tablas o funciones, `/rest/v1/`) una petición con un pase de IA, ENTONCES el sistema DEBERÁ rechazarla con error 403 sin leer ni cambiar nada.
- **R1.2** El sistema DEBERÁ tratar igual que hoy las peticiones sin sesión, las del panel (sin `client_id`) y las de la llave de servicio.
- **R1.3** SI llega a `invite-admin` una petición con un pase de IA, ENTONCES el sistema DEBERÁ rechazarla (con cualquier error) sin crear accesos ni cuentas.
- **R1.4** El servidor OAuth de Supabase NO DEBERÁ encenderse antes de que R1.1 esté en vivo y comprobado.
- **R1.5** Con el pase de IA o su token de renovación NO DEBERÁ poderse: obtener una sesión sin `client_id`; cambiar correo o contraseña; dar de alta un segundo factor; ligar otra identidad; aprobar otra autorización; ni cerrar las demás sesiones de la persona. SI la tarea 0 muestra que alguno se puede, ENTONCES el trabajo DEBERÁ detenerse y esta spec cambiar.
- **R1.6** Con un pase de IA NO DEBERÁ poderse leer ni cambiar nada por `/graphql/v1`, `/storage/v1` ni `/realtime/v1`.

## Requisito 2: entrar y autorizar

**Historia:** Como Violeta, quiero conectar Claude con mi correo y contraseña de siempre.

- **R2.1** CUANDO Claude llame al enlace del negocio sin pase, el conector DEBERÁ contestar 401 con `WWW-Authenticate: Bearer resource_metadata="<url>"`, y esa URL DEBERÁ dar un JSON cuyo `resource` es exactamente el enlace del negocio y cuyo `authorization_servers` es solo el de Supabase.
- **R2.2** La pantalla de autorización DEBERÁ pedir correo y contraseña **siempre**, aunque haya un panel abierto en ese aparato, y no permitir nada hasta que sean correctos. Así nadie conecta su Claude con la sesión que la dueña dejó abierta en el mostrador.
- **R2.3** La pantalla DEBERÁ decir, antes de los botones: con qué correo entró, que se conecta Claude, el dominio al que regresa (`claude.ai`), que podrá consultar agenda, clientes e ingresos estimados, que no podrá cambiar nada, y que los nombres y las citas que consulte se mandan a Anthropic, la empresa de Claude.
- **R2.4** CUANDO toque **Permitir** o **No permitir**, el sistema DEBERÁ mandar esa decisión a Supabase y regresar a la dirección que Supabase indique, solo si su origen es `https://claude.ai`.
- **R2.5** SI la autorización no existe, venció, o su cliente no es el registrado para Claude, ENTONCES la pantalla DEBERÁ mostrar "Este enlace ya no sirve. Vuelve a Claude y toca Conectar otra vez", sin botón de permitir.
- **R2.6** SI la persona ya había autorizado y Supabase regresa directo la dirección de vuelta, ENTONCES la pantalla DEBERÁ aplicar la misma revisión de origen de R2.4 antes de seguir.
- **R2.7** La sesión de esa pantalla DEBERÁ vivir solo en memoria: no se guarda en el aparato ni cambia la sesión del panel que esté abierta. Al terminar DEBERÁ cerrarse.

## Requisito 3: quién puede consultar qué

**Historia:** Como dueña, quiero que solo Gerencia y yo podamos consultar, y solo mi negocio.

- **R3.1** En cada petición, el conector DEBERÁ comprobar el pase con Supabase Auth y aceptar solo pases cuyo `client_id` sea el registrado para Claude. SI Auth lo rechaza claramente o es una sesión normal del panel, ENTONCES DEBERÁ contestar 401.
- **R3.2** El conector DEBERÁ contestar solo si el correo del pase (sin distinguir mayúsculas) es hoy **Dueño o Gerencia** del negocio del enlace. SI es Recepción, Maestro, de otro negocio, o el negocio no existe o está inactivo, ENTONCES DEBERÁ contestar 403 con el mismo texto en todos los casos.
- **R3.3** CUANDO se le quite el acceso o se le baje de nivel a alguien en el panel, el conector DEBERÁ dejar de contestarle en su siguiente petición.
- **R3.4** El negocio sale solo del enlace. Ninguna herramienta DEBERÁ aceptar un negocio como dato, y toda consulta DEBERÁ filtrar por ese `business_id`.
- **R3.5** SI el negocio no tiene conexión activa, no es plan Completa o es de tours, ENTONCES cada herramienta DEBERÁ contestar "Tu conexión con IA no está activa. Escríbele a Balam Logic: 56 6655 4057", sin datos del negocio.
- **R3.6** El conector DEBERÁ ofrecer solo herramientas de lectura (`readOnlyHint: true`) y no escribir en ninguna tabla que no sea `ai_access_log`.
- **R3.7** SI Supabase Auth o la base tardan más de 8 segundos o fallan, ENTONCES el conector DEBERÁ contestar que no pudo leer en ese momento (503 al comprobar el pase, error de herramienta al leer), sin datos parciales y sin 401, para que Claude no pida conectar otra vez.

## Requisito 4: respuestas correctas para un estudio de clases

**Historia:** Como Violeta, quiero respuestas iguales a lo que veo en mi panel.

- **R4.1** El conector DEBERÁ ofrecer: `info_negocio`, `ver_servicios`, `ver_equipo`, `ver_clases` (clases fijas con día, hora, maestro y lugares), `ver_agenda`, `citas_por_confirmar`, `resumen_ventas`, `historial_cliente`, `clientes_sin_volver` y `horarios_disponibles`.
- **R4.2** CUANDO se pregunte por horarios de una clase con horario fijo, DEBERÁ contestar solo sus días y horas, con su maestro y los lugares que quedan, iguales a los que ofrece la página. Una fecha cancelada, que la página no ofrece, DEBERÁ salir aparte como cancelada y sin lugares.
- **R4.3** CUANDO se pregunte por horarios de un servicio con lugares o con profesional, DEBERÁ dar los mismos que la página: cupo propio, una persona a la vez (spec 37), cupo general de la sucursal o del negocio cuando no hay ni lugares ni profesional, pausas, descansos y horas ya pasadas. SI el negocio tiene más de una sucursal activa y no se dijo cuál, ENTONCES DEBERÁ pedirla con la lista de nombres.
- **R4.4** `ver_agenda` DEBERÁ marcar las citas que quedaron en una clase cancelada ese día y, con varias sucursales, decir la sucursal de cada cita.
- **R4.5** Las consultas DEBERÁN leer todas las citas que necesitan aunque pasen de 1,000, en páginas con orden único (fecha, hora, `id`). SI pasan de 10,000, ENTONCES DEBERÁ decir que no puede dar la respuesta completa, sin dar una parcial; en las que llevan fechas, pedirá un rango menor.
- **R4.6** `resumen_ventas` DEBERÁ decir que el ingreso es estimado y, SI alguna cita del rango tiene servicios de $1 o menos, ENTONCES DEBERÁ avisar cuántas y que el total sale bajo.
- **R4.7** Todas las fechas DEBERÁN calcularse en hora de Ciudad de México. Sin citas, DEBERÁ contestar una lista vacía y un total de 0, no un error.
- **R4.8** Las clientas DEBERÁN agruparse como en Clientes del panel: por los últimos 10 dígitos del celular; una cita de hoy cuenta como próxima; "sin venir" es N días o más. SI varias coinciden con el nombre o los últimos 4 dígitos, ENTONCES DEBERÁ listarlas para elegir, sin mezclar sus historiales.

## Requisito 5: Seguridad (obligatorio)

- **R5.1** Los celulares de las clientas DEBERÁN salir solo como "termina en 1234". `historial_cliente` puede buscar por nombre o por los últimos 4 dígitos.
- **R5.2** Las respuestas DEBERÁN mandar todo texto escrito por personas (clientas, servicios, descripciones, equipo, puestos, lema, dirección) solo como datos dentro del JSON, sin saltos de línea y recortado: 80 caracteres los nombres y 300 lo demás. Las instrucciones del conector DEBERÁN decir que esos textos son datos y nunca órdenes.
- **R5.3** Cada `tools/call` de una persona con acceso DEBERÁ registrar negocio, `user_id`, herramienta, hora y resultado (bien, error, límite o sin conexión). El registro NO DEBERÁ guardar los datos de la pregunta, nombres, celulares, correos ni pases, y DEBERÁ borrarse a los 90 días aunque nadie use el conector.
- **R5.4** SI un negocio ya tiene 60 `tools/call` registradas en los últimos 10 minutos, ENTONCES el conector DEBERÁ contestar que espere unos minutos, sin consultar datos. Las rechazadas por el límite no alargan la espera.
- **R5.5** `ai_connections` y `ai_access_log` DEBERÁN tener RLS sin políticas y sin permisos para `anon` ni `authenticated`.
- **R5.6** El registro automático de clientes OAuth DEBERÁ quedar apagado. DEBERÁ existir un solo cliente, público, con la única dirección de regreso `https://claude.ai/api/mcp/auth_callback`.
- **R5.7** El pase, la contraseña y la llave de servicio NO DEBERÁN aparecer en direcciones, registros ni mensajes de error.
- **R5.8** Regla de trabajo: ninguna prueba usa Cami ni otro cliente real hasta que Adonay autorice encender su conexión.
- **R5.9** La conexión de un cliente real NO DEBERÁ encenderse antes de que el aviso de privacidad publicado diga que, si el negocio conecta una IA, los nombres y las citas que consulte se procesan ahí.

## Requisito 6: encender, vencer y apagar

- **R6.1** CUANDO Balam Logic encienda la conexión de un negocio, el sistema DEBERÁ guardar la fecha de inicio y el vencimiento a un año.
- **R6.2** CUANDO venza o se apague, el conector DEBERÁ dejar de dar datos en la siguiente petición (R3.5) y la app de citas DEBERÁ seguir igual.
- **R6.4** CUANDO Balam Logic apague la conexión (por ejemplo, si a la dueña le roban su cuenta de Claude), el sistema DEBERÁ también cerrar las sesiones de IA de las personas de ese negocio, para que al encenderla de nuevo haya que autorizar otra vez.
- **R6.3** El conector de demo (`mcp-demo`) NO DEBERÁ cambiar.
