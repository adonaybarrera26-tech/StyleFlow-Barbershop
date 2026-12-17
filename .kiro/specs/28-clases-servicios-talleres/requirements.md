# Requisitos: Clases, Servicios y Talleres

Issue: adonaybarrera26-tech/balam-logic#28 (este repo tiene los Issues desactivados) · Sin sprint (el backlog no tiene milestones)

## Introducción

Violeta, dueña de C.A.M.I Interlomas, quiere ordenar lo que ofrece en tres secciones: **Clases**, **Servicios** y **Talleres**. El 17 dic 2026 Adonay le preguntó por WhatsApp "¿Clases, servicios y talleres?" y ella dijo que sí. Adonay pidió:

- en el inicio de la app, las secciones Clase, Servicio y Taller; al tocar una, se ven las actividades de esa sección;
- en el panel, que Violeta elija en cuál de las tres va cada actividad cuando la agrega o la edita.

En la app, cada cosa que se reserva es un **servicio** (tabla `services`), sea una clase de pole, un masaje o un taller. A partir de aquí, "actividad" quiere decir una fila de `services`, y "tipo" quiere decir en cuál de las tres secciones va.

**Negocio de clases.** Es el de giro "Estudio de pole, yoga o baile" (`category = 'estudio'`), igual que en #23 (`isClassBusiness`). Las secciones son solo para esos negocios, con plan Completa y fuera de tours. Las barberías y los demás giros no ven ningún cambio.

**Datos comprobados en la base** (17 dic 2026, solo lectura):
- La tabla `services` no tiene hoy ningún campo de tipo o categoría. Hay que agregarlo.
- `cami-interlomas`: giro estudio, plan Completa, sin sucursales, 13 actividades y ningún taller:
  - **Se ven como clases (11):** Clase temática Friday's Night (`ae6ebbf4`), Stretch & Flex (`2b30c1a6`), Box Matutino Adultos (`0ab08589`), Box Verspertino hasta 16 años (`9fd8d302`), Box Vespertino Adultos (`df737564`), Multiaparato (`f81fac12`), Twerk (`be7cc926`), Danza tahitiana (Ori Tahiti) (`647bbee5`), Pole Miércoles (`4e0f0431`), Dibujo- A partir de 13 años (`04287d21`) y Yoga (`2ee21367`).
  - **Se ven como servicios (2):** "Servicio SPA" (`23a33267-7d98-4d57-9e54-9e032d4a1f90`) y "Belleza" (`4cf9b905-5990-4572-ab31-af67648fcc87`), con precio de $1 y la descripción "Servicios de SPA & Wellness" y "Servicios de Belleza".
- Otros negocios de clases: `demo-pole` (Completa, 2 sucursales, 6 actividades), `demo-pole-basica` (Básica) y `pole-essence` (Completa, 2 sucursales, 6 actividades).

**Decisiones** (tomadas por defecto, **pendientes de que Adonay las confirme**):
- **Las actividades que ya existen quedan como Clase**, en todos los negocios. En `cami-interlomas`, "Servicio SPA" y "Belleza" pasan a Servicio (R5.1). Violeta puede cambiar cualquiera después desde el panel.
- **Solo salen las secciones que tienen actividades.** Hoy Cami no tiene talleres, así que su inicio muestra Clases y Servicios. Talleres aparece solo cuando Violeta agregue el primero.
- **Si un negocio solo tiene un tipo, no cambia nada.** No hay nada que elegir, así que el inicio y Reservar se quedan como hoy. Así `demo-pole` y `pole-essence`, que solo tienen clases, se quedan iguales.
- **Al tocar una sección se abre Reservar** con esa sección elegida, no una lista aparte en el inicio. Así se reserva en el mismo paso, con precio, lugares y horario, como hoy.

**Lo que Violeta habló aparte** (en la misma plática): quitar paquetes y membresías y cobrar por clase con precios por tipo de actividad (adultos $49, infantiles $25, pole, aro y telas $79, ajedrez y dibujo $49), respetando los paquetes activos. La app no maneja paquetes: cada actividad ya tiene su precio, y ella dijo que esos precios los cambia ella. **No es parte de esta spec**, y nada de aquí lo choca: el tipo no cambia precios. Lo mismo la tarjeta de lealtad (ella dijo que se la queda): sigue contando todas las citas, sin importar el tipo.

## Requisito 1: tipo de cada actividad (base)

**Historia:** Como Balam Logic, quiero que cada actividad guarde en cuál de las tres secciones va.

- **R1.1** La tabla `services` DEBERÁ tener la columna `activity_type`, que solo acepta `'clase'`, `'servicio'` o `'taller'`, nunca vacía, con `'clase'` por defecto. Las filas que ya existen quedan con `'clase'`.
- **R1.2** SI se intenta guardar otro valor en `activity_type`, ENTONCES la base DEBERÁ rechazarlo (check, sqlstate 23514), sin importar quién lo mande.
- **R1.3** La app DEBERÁ leer `activity_type` de cada actividad. SI llega vacío o con un valor desconocido, ENTONCES la app DEBERÁ tratarlo como Clase.

## Requisito 2: secciones en el inicio

**Historia:** Como alumna o clienta de C.A.M.I Interlomas, quiero ver desde el inicio si busco una clase, un servicio o un taller, para ir directo a lo mío.

- **R2.1** MIENTRAS el negocio sea de clases, tenga plan Completa, no sea de tours y tenga actividades de **al menos dos** tipos, el inicio DEBERÁ mostrar, debajo de los botones de reservar y de WhatsApp, una sección con un botón por cada tipo que tenga al menos una actividad, en este orden: Clases, Servicios, Talleres. Cada botón DEBERÁ decir el nombre de la sección ("Clases") y cuántas actividades tiene ("11 clases", "1 servicio", "2 talleres"). En el inicio se cuentan las actividades de todo el negocio que Reservar puede enseñar: las que no tienen sucursal y las de una sucursal activa.
- **R2.2** CUANDO alguien toque uno de esos botones, la app DEBERÁ abrir Reservar con ese tipo elegido (R3.2).
- **R2.3** MIENTRAS no se cumpla R2.1 (otro giro, plan Básica, tours, o un solo tipo), el inicio DEBERÁ verse igual que hoy.
- **R2.4** Con plan Completa, el inicio DEBERÁ pedir la lista de actividades solo en negocios de clases fuera de tours; las barberías y los demás giros con Completa NO DEBERÁN hacer esa consulta de más. En plan Básica sigue como hoy (ya la pide para su lista de precios).
- **R2.5** SI la lista de actividades no se puede leer, ENTONCES el inicio NO DEBERÁ mostrar la sección, y lo demás DEBERÁ verse como hoy.
- **R2.6** El botón grande "Reserva tu clase" DEBERÁ seguir abriendo Reservar como hoy, con el primer tipo que tenga actividades (R3.2).

## Requisito 3: secciones al reservar

**Historia:** Como alumna, quiero ver solo las actividades del tipo que elegí, y poder cambiar de tipo sin perder lo que ya escogí.

- **R3.1** MIENTRAS se cumplan las condiciones de R2.1, el paso de elegir actividades DEBERÁ mostrar arriba de la lista unas pestañas con los tipos que tienen actividades **en la sucursal elegida** (mismo orden que R2.1), y la lista DEBERÁ mostrar solo las actividades del tipo elegido que se ofrecen en esa sucursal (como hoy). SI en esa sucursal solo queda un tipo, ENTONCES no se muestran pestañas y la lista se ve como hoy.
- **R3.2** MIENTRAS se cumplan las condiciones de R2.1, CUANDO Reservar se abra con un tipo en la dirección (`?tipo=clase`, `?tipo=servicio` o `?tipo=taller`) y ese tipo tenga actividades en la sucursal elegida, DEBERÁ empezar en ese tipo. SI no trae tipo, o trae uno desconocido o sin actividades en esa sucursal, ENTONCES DEBERÁ empezar en el primer tipo que tenga actividades ahí. Con varias sucursales, la sucursal se elige primero: el tipo de la dirección DEBERÁ guardarse y usarse al elegir la sucursal, mientras la persona no haya tocado una pestaña. Fuera de esas condiciones, `?tipo=` DEBERÁ ignorarse y Reservar se ve como hoy.
- **R3.3** CUANDO se cambie la sucursal después de que la persona tocó una pestaña, SI esa pestaña no tiene actividades en la sucursal nueva, ENTONCES la app DEBERÁ pasar al primer tipo que sí tenga. SI la pestaña sí tiene, DEBERÁ quedarse en ella. SI en la sucursal nueva hay menos de dos tipos, ENTONCES no hay pestañas (R3.1).
- **R3.4** CUANDO la persona cambie de pestaña, la app DEBERÁ conservar las actividades que ya eligió en otras pestañas, y el total DEBERÁ sumarlas todas. Cada pestaña con algo elegido DEBERÁ decir cuántas (por ejemplo, "Clases · 1"), y DEBERÁ actualizarse en cuanto cambie lo elegido.
- **R3.5** Las reglas que hoy quitan lo ya elegido DEBERÁN seguir igual entre pestañas: una clase con horario fijo se aparta sola, y las clases de maestros distintos se reservan por separado. MIENTRAS haya pestañas, sus avisos DEBERÁN decir qué hay elegido y en qué sección, así:
  - **Horario fijo** (no deja agregar): el texto de hoy, "Esta clase se aparta sola: quita lo demás para elegirla.", seguido de "Ya elegiste: «Box Matutino Adultos» (Clases), «Servicio SPA» (Servicios)." con todo lo elegido, en el orden en que se eligió.
  - **Maestros distintos** (deja solo la que se tocó): el texto de hoy, "Las clases de maestros distintos se reservan por separado. Dejé solo «Yoga».", seguido de "Quité: «Twerk» (Clases), «Belleza» (Servicios)." con todo lo que se quitó.

  Sin pestañas, los dos avisos DEBERÁN quedar como hoy. La regla de horario fijo (`canAddService`) no cambia.
- **R3.6** El título del paso DEBERÁ decir el tipo elegido: "Elige tus clases", "Elige tus servicios" o "Elige tus talleres". MIENTRAS no haya pestañas, DEBERÁ quedar como hoy.
- **R3.7** Las pestañas DEBERÁN ser botones (`button`) con `aria-pressed` en la elegida, que se puedan usar con el teclado.
- **R3.8** Reagendar una cita y los demás pasos (sucursal, con quién, horario, datos) DEBERÁN funcionar como hoy.

## Requisito 4: tipo en el panel

**Historia:** Como dueña de C.A.M.I Interlomas, quiero elegir en cuál sección va cada actividad cuando la agrego o la edito.

- **R4.1** MIENTRAS el negocio sea de clases, con plan Completa y fuera de tours, el formulario de Servicios DEBERÁ mostrar el campo "Sección" con tres opciones: Clase, Servicio y Taller, con su etiqueta ligada al campo (`label` con `htmlFor` e `id`, como #23 R1.1). Al agregar una actividad nueva DEBERÁ venir en Clase.
- **R4.2** CUANDO se guarde una actividad en esas condiciones, la app DEBERÁ mandar `activity_type` con lo elegido. CUANDO se edite una actividad que ya es Servicio o Taller y se guarde sin tocar "Sección", DEBERÁ quedar con el mismo tipo. MIENTRAS no se cumplan esas condiciones, lo que se manda NO DEBERÁ llevar `activity_type`, así ese dato no se cambia.
- **R4.3** MIENTRAS se cumplan las condiciones de R4.1, cada actividad de la lista del panel DEBERÁ mostrar su sección ("Clase", "Servicio" o "Taller").
- **R4.4** CUANDO se guarde un cambio de sección, el inicio y Reservar DEBERÁN mostrarlo la siguiente vez que se abran, sin que nadie más haga nada.

## Requisito 5: datos de C.A.M.I Interlomas

- **R5.1** En `cami-interlomas`, las actividades "Servicio SPA" y "Belleza" DEBERÁN quedar como Servicio, y las otras 11 como Clase. No se toca ningún otro dato ni otro negocio.

## Requisito 6: Seguridad (obligatorio)

**Historia:** Como Balam Logic, quiero que este cambio no abra permisos a nadie ni deje que se metan datos raros.

- **R6.1** Solo quien hoy puede cambiar servicios de ese negocio (la política `services_update`, `is_business_admin`) DEBERÁ poder cambiar `activity_type`. El cambio NO DEBERÁ agregar, quitar ni ampliar políticas RLS ni funciones; solo DEBERÁ agregar `activity_type` a la lista de columnas que `authenticated` puede actualizar en `services`.

  Riesgo que ya existía y se acepta: `is_business_admin` no mira el nivel, así que por la API cualquier acceso del negocio (también Recepción y Maestro) puede cambiar servicios, aunque el panel solo se lo deja a Dueño y Gerencia. Con esta columna pasa lo mismo, no más. La prueba SQL DEBERÁ incluir un acceso Recepción para dejarlo comprobado y escrito. Limitarlo por nivel queda fuera de esta spec (como #25 con el nivel Maestro).
- **R6.2** SI un usuario sin sesión (`anon`) o el admin de otro negocio intenta cambiar `activity_type` de una actividad, ENTONCES la base DEBERÁ rechazarlo o no cambiar ninguna fila.
- **R6.3** El tipo que llega en la dirección (`?tipo=`) DEBERÁ compararse contra la lista fija de tres valores y nunca DEBERÁ ponerse en la página, en un enlace ni en una consulta tal como llegó.
- **R6.4** La corrección de R5.1 DEBERÁ:
  - ser un solo `update` con `where business_id = <id de cami-interlomas> and id in (<ids de esas dos actividades>)`;
  - correrse con el conector de Supabase, no en `schema.sql`;
  - correr dentro de un bloque que se revierte solo si el `update` no cambia exactamente 2 filas;
  - anotar en el PR el SQL exacto para deshacerlo (las dos vuelven a `'clase'`).
- **R6.5** La columna y su grant DEBERÁN aplicarse en vivo **antes** de probar en la vista previa y antes del merge, y eso DEBERÁ anotarse en el PR. La vista previa usa la base de producción: si el código que manda `activity_type` corriera sin la columna, los estudios con plan Completa (cami-interlomas, pole-essence) no podrían guardar sus servicios. La columna sola no cambia nada de lo que se ve, así que es seguro aplicarla primero.
- **R6.6** Después de aplicar la columna en vivo, DEBERÁN correrse los asesores de seguridad de Supabase y anotarse en el PR que no hay alertas nuevas.

## Fuera de alcance

- **Precios por tipo, paquetes y membresías.** Violeta los cambia ella en cada actividad (ver Introducción).
- **Tipos nuevos o nombres propios** (por ejemplo, "Wellness" en vez de "Servicios"). Son tres fijos.
- **Negocios que no son de clases.** No ven el campo ni las secciones, aunque la columna exista para todos.
- **Plan Básica.** Su inicio ya enseña la lista de servicios con precios; agruparla por tipo queda para otro issue, si se pide.
- **Limitar en el servidor** que solo los negocios de clases usen la columna: no hace falta, porque fuera de ellos no se lee.
