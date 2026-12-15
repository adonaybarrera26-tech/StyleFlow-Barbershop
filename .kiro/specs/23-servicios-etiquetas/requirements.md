# Requisitos: servicios con etiquetas, y cosas de clases solo en estudios

Issue: adonaybarrera26-tech/balam-logic#23 (este repo tiene los Issues desactivados) · Sin sprint (el backlog no tiene milestones)

## Introducción

**Etiquetas.** El formulario de Servicios tiene campos sin etiqueta: en cuanto tienen valor ("Corte de cabello", "150", "30"), ya no se sabe qué es cada uno.

**Clases.** Lo que se hizo para C.A.M.I Interlomas quedó a la vista de todos los giros:
- el nivel Maestro y la cadena de accesos (sección 18, PR #59);
- "Lugares por clase" (sección 19, PR #61);
- "Maestro que da la clase" y "WhatsApp de la clase" (sección 20, PR #62);
- los avisos por maestro (sección 21, PR #63). Estos solo salen si hay chats de Telegram de un maestro, y fuera de los estudios no hay ninguno (abajo), así que ahí no hace falta cambiar nada.

Una barbería no tiene clases ni maestros: tiene barberos.

**Negocio de clases.** Es el de giro "Estudio de pole, yoga o baile" (`category = 'estudio'`). Es la única regla de la pantalla. En la base, esa condición solo se usó para revisar los datos: hoy el servidor no distingue giros (eso queda en #25). Los demás giros son negocios de citas. Hoy "estudio" es también el único giro que dice "clase" en vez de "cita"; una prueba avisa si eso deja de coincidir.

**Datos comprobados en la base** (15 dic 2026, solo lectura):
- C.A.M.I Interlomas (`cami-interlomas`) tiene `category = 'estudio'`, así que sigue viendo todo lo de clases.
- El único negocio que no es estudio y tiene datos de clases es `demo-barberia`. En su servicio "Corte de cabello" tiene `capacity = 2` y maestro "Luis Hernández".
  - Luis Hernández es una de sus 3 fichas de barberos de siempre (creadas el 28 nov 2026), así que la ficha se queda.
  - No tiene `whatsapp` de servicio, ni accesos Maestro, ni chats de Telegram por maestro.
  - Ningún otro negocio que no sea estudio tiene `capacity`, `professional_id`, `whatsapp` de servicio, accesos Maestro ni chats por maestro.

## Requisito 1: etiquetas en Servicios (todos los negocios)

**Historia:** Como dueño de cualquier negocio, quiero saber qué es cada campo del formulario de Servicios.

- **R1.1** El formulario de Servicios DEBERÁ mostrar arriba de cada campo una etiqueta visible, aunque el campo tenga valor:
  - en un servicio: "Nombre del servicio", "Precio (MXN)", "Duración (minutos)" (solo con agenda) y "Descripción (opcional)";
  - en un tour: "Nombre del tour", "Precio por adulto (MXN)", "Duración (minutos)" (solo con agenda) y "Descripción (opcional)".

  Cada etiqueta DEBERÁ estar ligada a su campo (`label` con `htmlFor` e `id`), para lectores de pantalla.

## Requisito 2: cosas de clases solo en negocios de clases

**Historia:** Como dueño de una barbería, quiero que mi panel no me hable de clases ni de maestros.

Los campos de clase hoy solo salen con agenda (plan Completa) y fuera de tours; "Maestro que da la clase", además, solo si hay fichas en Equipo. Eso sigue igual, y lo de abajo se suma a esas condiciones.

- **R2.1** MIENTRAS el negocio no sea de clases y el servicio **guardado** (como estaba al abrirlo) no tenga cupo, maestro ni WhatsApp de clase:
  - el formulario de Servicios NO DEBERÁ mostrar "Lugares por clase", "Maestro que da la clase" ni "WhatsApp de la clase";
  - al guardar, NO DEBERÁ revisarse el WhatsApp de la clase;
  - lo que se manda a la base NO DEBERÁ llevar `capacity`, `professional_id` ni `whatsapp`, así que esos datos no se cambian.

  SI el servicio guardado de un negocio que no es de clases sí tiene alguno de esos datos, ENTONCES el formulario DEBERÁ mostrar los tres campos (con las condiciones de arriba) mientras se edita, aunque el dueño los vacíe, y al guardar DEBERÁ mandarlos, para que se puedan borrar. Las tarjetas de la lista se quedan como hoy: muestran esos datos solo si los hay.

  En los negocios de clases todo se ve igual que hoy. Un cambio para bien en todos los giros: en plan Básica y en tours, donde esos campos no se ven, guardar ya no manda esas llaves en `null`, así que ya no borra datos sin querer.
- **R2.2** MIENTRAS el negocio no sea de clases, Accesos NO DEBERÁ mencionar al Maestro en ningún lado:
  - ni en los niveles que se pueden dar;
  - ni en la lista que explica los niveles;
  - ni en las ayudas de cada nivel, que quedan así:
    - Gerencia: "La agenda y también servicios, precios, horarios, equipo y avisos. Agrega Recepción."
    - Recepción: "Atiende la agenda y los clientes."
  - ni debajo del selector.

  Recepción, que entonces no tiene ningún nivel que dar, DEBERÁ ver la pestaña como "Mi cuenta", sin la sección Accesos. Gerencia sigue pudiendo dar Recepción, como hoy: es una decisión, no "como estaba", porque antes de #59 solo el Dueño daba accesos. Si un negocio que no es de clases ya tuviera un acceso Maestro (hoy ninguno), se seguiría viendo en la lista de accesos con su nivel, para poder quitarlo: esa lista no se filtra. En los negocios de clases todo queda igual que hoy.
- **R2.3** Los datos de `demo-barberia` DEBERÁN quedar como antes de las cosas de clases: el servicio "Corte de cabello" con `capacity` y `professional_id` en `null`. Las 3 fichas de barberos se quedan. No se toca ningún otro dato ni otro negocio.

## Requisito 3: Seguridad (obligatorio)

**Historia:** Como Balam Logic, quiero que este arreglo no abra ni cierre permisos a nadie.

- **R3.1** El cambio NO DEBERÁ agregar, quitar ni ampliar políticas RLS, permisos (`grant`) ni funciones, y NO DEBERÁ tocar `supabase/schema.sql`. Esconder campos y niveles es solo de pantalla.
- **R3.2** La corrección de R2.3 DEBERÁ:
  - ser un solo `update` con `where id = <id de Corte de cabello> and business_id = <id de demo-barberia>`;
  - correrse con el conector de Supabase, no en `schema.sql`;
  - guardarse antes los valores que tenía (`capacity = 2` y el `professional_id` de Luis Hernández) en el PR, para poder regresarlos;
  - regresar exactamente 1 fila en su `returning`;
  - correr después los asesores de seguridad de Supabase y anotar en el PR que no hay alertas nuevas.

## Fuera de alcance

- **Servidor.** No se cambia. Por la API, en cualquier negocio, Dueño, Gerencia y Recepción pueden dar el nivel Maestro (`can_grant_role`, sección 18). La invitación de un Maestro nuevo crea una ficha de Equipo, que se ve en la página de reservas. Esto ya existe hoy y no es un permiso nuevo: el arreglo solo deja de ofrecerlo en pantalla fuera de los estudios. Limitarlo también en el servidor queda en el issue adonaybarrera26-tech/balam-logic#25.
- **Otros textos de clases para todos los giros**, que ya existían antes de C.A.M.I y quedan para otro issue, si el usuario lo quiere:
  - el deslinde por defecto dice "condiciones físicas adecuadas para tomar mi clase" (`constants.ts`; ya estaba en el PR #37 o antes);
  - la ayuda de "Lugares por horario" en Configuración dice "ponlo en 6 si tu clase tiene 6 lugares".
- **Modo demo** (sin Supabase): la app publicada siempre usa Supabase (`SUPABASE_CONFIG` en `constants.ts`), así que no se cambia.
- **Otros formularios.** Si otros formularios tienen el mismo problema de etiquetas, irán en otro issue.
