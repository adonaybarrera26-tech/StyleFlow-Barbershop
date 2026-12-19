# Requisitos: el nivel Maestro, solo en negocios de clases

Issue: adonaybarrera26-tech/balam-logic#25 (este repo tiene los Issues desactivados)

## Introducción

Desde la spec #23, el panel ya no ofrece el nivel Maestro fuera de los estudios. Pero la base de datos todavía lo acepta: alguien con acceso al panel de una barbería, incluso de Recepción, puede pedirlo directo a la API. Con eso se crea una ficha de Equipo que sale en la página de reservar de ese negocio, algo que Recepción no puede hacer desde el panel. Esta spec cierra ese paso en la base de datos.

Hoy ningún negocio que no sea estudio tiene Maestros (revisado el 19/12/2026: 0 en 14 negocios), así que nadie pierde nada.

"Estudio" es un negocio con giro `estudio` (`businesses.category`), el mismo criterio que usa el panel (`isClassBusiness`).

## Requisito 1: fuera de los estudios no se da el nivel Maestro

**Historia:** Como Balam Logic, quiero que la base de datos rechace el nivel Maestro en negocios que no son de clases, para que no aparezcan fichas de Equipo que nadie autorizó.

### Criterios de aceptación

- **R1.1** SI alguien de Dueño, Gerencia o Recepción pide dar el nivel Maestro en un negocio que no es estudio, ENTONCES la base de datos DEBERÁ rechazarlo con `invalid_role`, tanto si pide una ficha nueva como si elige una que ya existe.
- **R1.2** CUANDO la base de datos rechace ese pedido, el sistema NO DEBERÁ crear el acceso, la ficha de Equipo ni la cuenta de la persona, ni mandarle correo.
- **R1.3** CUANDO se pidan los niveles Dueño, Gerencia o Recepción en un negocio que no es estudio, la base de datos DEBERÁ responder igual que hoy: Dueño da los tres, Gerencia da Recepción, y lo demás (por ejemplo, Gerencia da Gerencia) se rechaza con `forbidden`.

## Requisito 2: en los estudios todo sigue igual

**Historia:** Como dueña de un estudio, quiero seguir dando acceso a mis maestros como hasta ahora.

### Criterios de aceptación

- **R2.1** DONDE el negocio sea estudio, CUANDO alguien de Dueño, Gerencia o Recepción dé el nivel Maestro, la base de datos DEBERÁ aceptarlo con ficha nueva o con una que ya existe, en plan Básica o Completa.
- **R2.2** DONDE el negocio sea estudio, la base de datos DEBERÁ dar los mismos errores que hoy: `invalid_email`, `already_admin`, `invalid_name` (vacío o de más de 80 letras), `invalid_title` (más de 60), `professional_taken`, `invalid_professional` (ficha de otro negocio) y `limit_reached` (30 accesos).

## Requisito 3: Maestros de un negocio que deja de ser estudio

**Historia:** Como dueño, quiero poder ver y quitar accesos viejos aunque mi negocio cambie de giro.

### Criterios de aceptación

- **R3.1** SI un negocio con Maestros deja de ser estudio, ENTONCES esos Maestros DEBERÁN seguir saliendo en la lista de accesos de Dueño y Gerencia, y los dos DEBERÁN poder quitarlos.

## Requisito 4: Seguridad (obligatorio)

**Historia:** Como dueño del negocio, quiero que solo quien tiene permiso agregue personas a mi panel.

### Criterios de aceptación

- **R4.1** SI quien pide dar un acceso no tiene sesión, ENTONCES la base de datos DEBERÁ negarle la función (42501); SI es Maestro o es de otro negocio, ENTONCES DEBERÁ responder `forbidden`. En los dos casos, sin importar el giro.
- **R4.2** La función DEBERÁ conservar sus permisos: solo la ejecuta quien tiene sesión, con `security definer` y `search_path` fijo. El cambio NO DEBERÁ agregar tablas, políticas ni permisos.
- **R4.3** El cambio NO DEBERÁ modificar ningún acceso, ficha de Equipo ni negocio que ya existe.
