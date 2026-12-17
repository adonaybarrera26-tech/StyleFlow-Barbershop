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
- `cami-interlomas`: giro estudio, plan Completa, sin sucursales, 13 actividades. 11 se ven como clases (Box, Yoga, Pole, Twerk, Dibujo, Stretch & Flex, Multiaparato, Danza tahitiana, la clase temática de los viernes). 2 se llaman "Servicio SPA" y "Belleza", con precio de $1 y la descripción "Servicios de SPA & Wellness" y "Servicios de Belleza". Ningún taller.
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

- **R2.1** MIENTRAS el negocio sea de clases, tenga plan Completa, no sea de tours y tenga actividades de **al menos dos** tipos, el inicio DEBERÁ mostrar, debajo de los botones de reservar y de WhatsApp, una sección con un botón por cada tipo que tenga al menos una actividad, en este orden: Clases, Servicios, Talleres. Cada botón DEBERÁ decir cuántas actividades tiene ("11 clases", "1 servicio", "2 talleres").
- **R2.2** CUANDO alguien toque uno de esos botones, la app DEBERÁ abrir Reservar con ese tipo elegido (R3.2).
- **R2.3** MIENTRAS no se cumpla R2.1 (otro giro, plan Básica, tours, o un solo tipo), el inicio DEBERÁ verse igual que hoy.
- **R2.4** SI la lista de actividades no se puede leer, ENTONCES el inicio NO DEBERÁ mostrar la sección, y lo demás DEBERÁ verse como hoy.
- **R2.5** El botón grande "Reserva tu clase" DEBERÁ seguir abriendo Reservar como hoy, con el primer tipo que tenga actividades (R3.2).

## Requisito 3: secciones al reservar

**Historia:** Como alumna, quiero ver solo las actividades del tipo que elegí, y poder cambiar de tipo sin perder lo que ya escogí.

- **R3.1** MIENTRAS se cumplan las condiciones de R2.1, el paso de elegir actividades DEBERÁ mostrar arriba de la lista unas pestañas con los tipos que tienen actividades (mismo orden que R2.1), y la lista DEBERÁ mostrar solo las actividades del tipo elegido. Con sucursales, se cuentan solo las actividades que se ofrecen en la sucursal elegida (como hoy); SI en esa sucursal solo queda un tipo, ENTONCES no se muestran pestañas.
- **R3.2** CUANDO Reservar se abra con un tipo en la dirección (`?tipo=clase`, `?tipo=servicio` o `?tipo=taller`) y ese tipo tenga actividades, DEBERÁ empezar en ese tipo. SI no trae tipo, o trae uno desconocido o sin actividades, ENTONCES DEBERÁ empezar en el primer tipo que tenga actividades.
- **R3.3** CUANDO la persona cambie de pestaña, la app DEBERÁ conservar las actividades que ya eligió en otras pestañas, y el total DEBERÁ sumarlas todas. Cada pestaña con algo elegido DEBERÁ marcarlo (por ejemplo, "Clases · 1").
- **R3.4** El título del paso DEBERÁ decir el tipo elegido: "Elige tus clases", "Elige tus servicios" o "Elige tus talleres". MIENTRAS no se cumplan las condiciones de R2.1, DEBERÁ quedar como hoy.
- **R3.5** Reagendar una cita y los demás pasos (sucursal, con quién, horario, datos) DEBERÁN funcionar como hoy.

## Requisito 4: tipo en el panel

**Historia:** Como dueña de C.A.M.I Interlomas, quiero elegir en cuál sección va cada actividad cuando la agrego o la edito.

- **R4.1** MIENTRAS el negocio sea de clases, con plan Completa y fuera de tours, el formulario de Servicios DEBERÁ mostrar el campo "Sección" con tres opciones: Clase, Servicio y Taller, con su etiqueta ligada al campo (`label` con `htmlFor` e `id`, como #23 R1.1). Al agregar una actividad nueva DEBERÁ venir en Clase.
- **R4.2** CUANDO se guarde una actividad en esas condiciones, la app DEBERÁ mandar `activity_type` con lo elegido. MIENTRAS no se cumplan esas condiciones, lo que se manda NO DEBERÁ llevar `activity_type`, así ese dato no se cambia.
- **R4.3** MIENTRAS se cumplan las condiciones de R4.1, cada actividad de la lista del panel DEBERÁ mostrar su sección ("Clase", "Servicio" o "Taller").
- **R4.4** CUANDO se guarde un cambio de sección, el inicio y Reservar DEBERÁN mostrarlo la siguiente vez que se abran, sin que nadie más haga nada.

## Requisito 5: datos de C.A.M.I Interlomas

- **R5.1** En `cami-interlomas`, las actividades "Servicio SPA" y "Belleza" DEBERÁN quedar como Servicio, y las otras 11 como Clase. No se toca ningún otro dato ni otro negocio.

## Requisito 6: Seguridad (obligatorio)

**Historia:** Como Balam Logic, quiero que este cambio no abra permisos a nadie ni deje que se metan datos raros.

- **R6.1** Solo quien hoy puede cambiar servicios de ese negocio (la política `services_update`, `is_business_admin`) DEBERÁ poder cambiar `activity_type`. El cambio NO DEBERÁ agregar, quitar ni ampliar políticas RLS ni funciones; solo DEBERÁ agregar `activity_type` a la lista de columnas que `authenticated` puede actualizar en `services`.
- **R6.2** SI un usuario sin sesión (`anon`) o el admin de otro negocio intenta cambiar `activity_type` de una actividad, ENTONCES la base DEBERÁ rechazarlo o no cambiar ninguna fila.
- **R6.3** El tipo que llega en la dirección (`?tipo=`) DEBERÁ compararse contra la lista fija de tres valores y nunca DEBERÁ ponerse en la página, en un enlace ni en una consulta tal como llegó.
- **R6.4** La corrección de R5.1 DEBERÁ:
  - ser un solo `update` con `where business_id = <id de cami-interlomas> and id in (<ids de esas dos actividades>)`;
  - correrse con el conector de Supabase, no en `schema.sql`;
  - regresar exactamente 2 filas en su `returning`;
  - poder deshacerse (las dos vuelven a `'clase'`), y eso DEBERÁ anotarse en el PR.
- **R6.5** Después de aplicar la columna en vivo, DEBERÁN correrse los asesores de seguridad de Supabase y anotarse en el PR que no hay alertas nuevas.

## Fuera de alcance

- **Precios por tipo, paquetes y membresías.** Violeta los cambia ella en cada actividad (ver Introducción).
- **Tipos nuevos o nombres propios** (por ejemplo, "Wellness" en vez de "Servicios"). Son tres fijos.
- **Negocios que no son de clases.** No ven el campo ni las secciones, aunque la columna exista para todos.
- **Plan Básica.** Su inicio ya enseña la lista de servicios con precios; agruparla por tipo queda para otro issue, si se pide.
- **Limitar en el servidor** que solo los negocios de clases usen la columna: no hace falta, porque fuera de ellos no se lee.
