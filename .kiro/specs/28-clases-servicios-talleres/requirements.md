# Requisitos: Clases, Servicios y Talleres (solo C.A.M.I Interlomas)

Issue: adonaybarrera26-tech/balam-logic#28 (este repo tiene los Issues desactivados) · Sin sprint (el backlog no tiene milestones)

## Introducción

Violeta, dueña de C.A.M.I Interlomas, quiere ordenar lo que ofrece en tres secciones: **Clases**, **Servicios** y **Talleres**. El 17 dic 2026 Adonay le preguntó por WhatsApp "¿Clases, servicios y talleres?" y ella dijo que sí. Adonay pidió:

- en el inicio de la app, las secciones Clase, Servicio y Taller; al tocar una, se ven las actividades de esa sección;
- en el panel, que Violeta elija en cuál de las tres va cada actividad cuando la agrega o la edita.

En la app, cada cosa que se reserva es un **servicio** (tabla `services`), sea una clase de pole, un masaje o un taller. A partir de aquí, "actividad" quiere decir una fila de `services`, y "tipo" quiere decir en cuál de las tres secciones va.

**Solo para C.A.M.I Interlomas.** Adonay lo pidió así el 17 dic 2026: "Esto es únicamente para Cami Interlomas. Todos los demás demos, toda la demás estructura, tienes que dejarla igual." Por eso:
- las secciones se prenden con un interruptor por negocio (`businesses.activity_sections`), que viene apagado para todos y Balam Logic prende solo en `cami-interlomas`, igual que `commits_payment` (sección 17 de `schema.sql`);
- la columna nueva de `services` queda vacía para todas las actividades que ya existen, en todos los negocios, así no se cambia ningún dato;
- los demás negocios, incluidos los otros estudios (`demo-pole`, `demo-pole-basica`, `pole-essence`), las barberías y los demos, se ven, consultan y funcionan exactamente como hoy, en el inicio, en Reservar y en el panel.

**Datos comprobados en la base** (17 dic 2026, solo lectura):
- La tabla `services` no tiene hoy ningún campo de tipo o categoría. Hay que agregarlo.
- `cami-interlomas`: giro estudio, plan Completa, sin sucursales, 13 actividades y ningún taller.

**Decisiones de Adonay** (17 dic 2026):
- **Las tres secciones se ven siempre** en Cami: Clases, Servicios y Talleres, aunque alguna no tenga actividades todavía.
- **Las actividades que ya existen las acomoda Violeta** desde el panel. Mientras ella no les ponga sección, cuentan como Clase.
- **Al tocar una sección se abre Reservar** con esa sección elegida, con pestañas arriba de la lista, y el panel tiene el campo "Sección" (puntos 1 a 4 que Adonay pidió mantener).

**Decisión propuesta** (en el mensaje a Adonay del 17 dic, sin objeción): una sección sin actividades dice "Pronto" y no se puede tocar, para no abrir una lista vacía.

**Lo que Violeta habló aparte** (en la misma plática): quitar paquetes y membresías y cobrar por clase con precios por tipo de actividad, respetando los paquetes activos. La app no maneja paquetes: cada actividad ya tiene su precio, y ella dijo que esos precios los cambia ella. **No es parte de esta spec**, y nada de aquí lo choca: el tipo no cambia precios. Lo mismo la tarjeta de lealtad (ella dijo que se la queda): sigue contando todas las citas, sin importar el tipo.

## Definición: secciones prendidas

Las **secciones están prendidas** para un negocio MIENTRAS tenga `activity_sections = true`, plan Completa y no sea de tours. En cualquier otro caso están apagadas y la app se ve como hoy. Es la única condición que usan el inicio, Reservar y el panel.

## Requisito 1: base de datos

**Historia:** Como Balam Logic, quiero guardar en cuál sección va cada actividad y en qué negocio se usan las secciones, sin cambiar los datos de nadie más.

- **R1.1** La tabla `services` DEBERÁ tener la columna `activity_type`, que acepta vacío (`null`), `'clase'`, `'servicio'` o `'taller'`, **sin valor por defecto**. Las filas que ya existen DEBERÁN quedar vacías.
- **R1.2** SI se intenta guardar otro valor en `activity_type`, ENTONCES la base DEBERÁ rechazarlo (check, sqlstate 23514), sin importar quién lo mande.
- **R1.3** La tabla `businesses` DEBERÁ tener la columna `activity_sections`, booleana, nunca vacía, con `false` por defecto. Las filas que ya existen DEBERÁN quedar en `false`. La fija Balam Logic; el dueño no la cambia desde su panel (no entra en ningún grant de `update`).
- **R1.4** La app DEBERÁ leer `activity_type` de cada actividad y `activity_sections` de cada negocio. SI `activity_type` llega vacío o con un valor desconocido, ENTONCES la app DEBERÁ tratarlo como Clase. SI `activity_sections` no llega o no es `true`, ENTONCES las secciones DEBERÁN estar apagadas.

## Requisito 2: secciones en el inicio

**Historia:** Como alumna o clienta de C.A.M.I Interlomas, quiero ver desde el inicio si busco una clase, un servicio o un taller, para ir directo a lo mío.

- **R2.1** MIENTRAS las secciones estén prendidas, el inicio DEBERÁ mostrar, debajo de los botones de reservar y de WhatsApp, una sección con **tres botones siempre**, en este orden: Clases, Servicios, Talleres. Cada botón DEBERÁ decir el nombre de la sección ("Clases") y cuántas actividades tiene ("11 clases", "1 servicio", "2 talleres"). Se cuentan las actividades que Reservar puede enseñar: las que no tienen sucursal y las de una sucursal activa.
- **R2.2** CUANDO alguien toque el botón de una sección con actividades, la app DEBERÁ abrir Reservar con ese tipo elegido (R3.2).
- **R2.3** MIENTRAS una sección no tenga actividades, su botón DEBERÁ decir "Pronto" en lugar del conteo, verse apagado y no abrir nada (no es enlace ni botón: es texto, y "Pronto" se lee también con lector de pantalla).
- **R2.4** MIENTRAS las secciones estén apagadas, el inicio DEBERÁ verse igual que hoy y DEBERÁ hacer las mismas consultas que hoy: con plan Completa no pide la lista de actividades; con Básica la pide como hoy para su lista de precios.
- **R2.5** MIENTRAS la lista de actividades se está leyendo, el inicio NO DEBERÁ mostrar la sección (así no salen las tres en "Pronto" por un momento). SI la lista no se puede leer, ENTONCES el inicio NO DEBERÁ mostrarla, y lo demás DEBERÁ verse como hoy.
- **R2.6** El botón grande de reservar DEBERÁ seguir abriendo Reservar como hoy, que empieza en el primer tipo que tenga actividades (R3.2).

## Requisito 3: secciones al reservar

**Historia:** Como alumna, quiero ver solo las actividades del tipo que elegí, y poder cambiar de tipo sin perder lo que ya escogí.

- **R3.1** MIENTRAS las secciones estén prendidas, el paso de elegir actividades DEBERÁ mostrar arriba de la lista **tres pestañas siempre** (Clases, Servicios, Talleres), y la lista DEBERÁ mostrar solo las actividades del tipo elegido que se ofrecen en la sucursal elegida (como hoy). Una pestaña sin actividades en esa sucursal DEBERÁ decir "Pronto" (por ejemplo, "Talleres · pronto") y no se podrá elegir (`disabled`).
- **R3.2** MIENTRAS las secciones estén prendidas, CUANDO Reservar se abra con un tipo en la dirección (`?tipo=clase`, `?tipo=servicio` o `?tipo=taller`) y ese tipo tenga actividades en la sucursal elegida, DEBERÁ empezar en ese tipo. SI no trae tipo, o trae uno desconocido o sin actividades ahí, ENTONCES DEBERÁ empezar en el primer tipo que tenga actividades ahí. SI ningún tipo tiene actividades ahí, ENTONCES DEBERÁ quedar en Clases y la lista vacía se ve como hoy. Con varias sucursales, el tipo de la dirección DEBERÁ usarse al elegir la sucursal, mientras la persona no haya tocado una pestaña. MIENTRAS las secciones estén apagadas, `?tipo=` DEBERÁ ignorarse.
- **R3.3** CUANDO se cambie la sucursal después de que la persona tocó una pestaña, SI esa pestaña no tiene actividades en la sucursal nueva, ENTONCES la app DEBERÁ pasar al primer tipo que sí tenga. SI la pestaña sí tiene, DEBERÁ quedarse en ella. (Cami hoy no tiene sucursales; esto cubre el caso de que las agregue.)
- **R3.4** CUANDO la persona cambie de pestaña, la app DEBERÁ conservar las actividades que ya eligió en otras pestañas, y el total DEBERÁ sumarlas todas. Cada pestaña con algo elegido DEBERÁ decir cuántas (por ejemplo, "Clases · 1"), y DEBERÁ actualizarse en cuanto cambie lo elegido.
- **R3.5** Las reglas que hoy quitan lo ya elegido DEBERÁN seguir igual entre pestañas: una clase con horario fijo se aparta sola, y las clases de maestros distintos se reservan por separado. MIENTRAS las secciones estén prendidas, sus avisos DEBERÁN decir qué hay elegido y en qué sección, así:
  - **Horario fijo** (no deja agregar): el texto de hoy, "Esta clase se aparta sola: quita lo demás para elegirla.", seguido de "Ya elegiste: «Box Matutino Adultos» (Clases), «Servicio SPA» (Servicios)." con todo lo elegido, en el orden en que se eligió.
  - **Maestros distintos** (deja solo la que se tocó): el texto de hoy, "Las clases de maestros distintos se reservan por separado. Dejé solo «Yoga».", seguido de "Quité: «Twerk» (Clases), «Belleza» (Servicios)." con todo lo que se quitó.

  Con las secciones apagadas, los dos avisos DEBERÁN quedar como hoy. La regla de horario fijo (`canAddService`) no cambia.
- **R3.6** MIENTRAS las secciones estén prendidas, el título del paso DEBERÁ decir el tipo elegido: "Elige tus clases", "Elige tus servicios" o "Elige tus talleres". Con las secciones apagadas, DEBERÁ quedar como hoy.
- **R3.7** Las pestañas DEBERÁN ser botones (`button`) con `aria-pressed` en la elegida, que se puedan usar con el teclado.
- **R3.8** Reagendar una cita y los demás pasos (sucursal, con quién, horario, datos) DEBERÁN funcionar como hoy.

## Requisito 4: sección en el panel

**Historia:** Como dueña de C.A.M.I Interlomas, quiero elegir en cuál sección va cada actividad cuando la agrego o la edito.

- **R4.1** MIENTRAS las secciones estén prendidas, el formulario de Servicios DEBERÁ mostrar el campo "Sección" con tres opciones: Clase, Servicio y Taller, con su etiqueta ligada al campo (`label` con `htmlFor` e `id`, como #23 R1.1). Al agregar una actividad nueva DEBERÁ venir en Clase. Al editar una actividad sin sección, DEBERÁ mostrar Clase.
- **R4.2** CUANDO se guarde una actividad con las secciones prendidas, la app DEBERÁ mandar `activity_type` con lo elegido. CUANDO se edite una actividad que ya es Servicio o Taller y se guarde sin tocar "Sección", DEBERÁ quedar con el mismo tipo. MIENTRAS las secciones estén apagadas, lo que se manda NO DEBERÁ llevar `activity_type`, y el formulario y la lista DEBERÁN verse como hoy.
- **R4.3** MIENTRAS las secciones estén prendidas, cada actividad de la lista del panel DEBERÁ mostrar su sección ("Clase", "Servicio" o "Taller"; las que no tienen, "Clase").
- **R4.4** CUANDO se guarde un cambio de sección, el inicio y Reservar DEBERÁN mostrarlo la siguiente vez que se abran, sin que nadie más haga nada. (Se comprueba después del merge, con el primer cambio que haga Violeta: antes del merge no se guarda nada en Cami.)

## Requisito 5: prender las secciones en C.A.M.I Interlomas

- **R5.1** En `cami-interlomas`, `activity_sections` DEBERÁ quedar en `true`. No se toca ningún otro dato ni otro negocio, y no se cambia la sección de ninguna actividad (las acomoda Violeta).

## Requisito 6: Seguridad (obligatorio)

**Historia:** Como Balam Logic, quiero que este cambio no abra permisos a nadie ni deje que se metan datos raros.

- **R6.1** Solo quien hoy puede cambiar servicios de ese negocio (la política `services_update`, `is_business_admin`) DEBERÁ poder cambiar `activity_type`. El cambio NO DEBERÁ agregar, quitar ni ampliar políticas RLS ni funciones; solo DEBERÁ agregar `activity_type` a la lista de columnas que `authenticated` puede actualizar en `services`.

  Riesgo que ya existía y se acepta: `is_business_admin` no mira el nivel, así que por la API cualquier acceso del negocio (también Recepción y Maestro) puede cambiar servicios, aunque el panel solo se lo deja a Dueño y Gerencia. Con esta columna pasa lo mismo, no más. La prueba SQL DEBERÁ incluir un acceso Recepción para dejarlo comprobado y escrito. Limitarlo por nivel queda fuera de esta spec (como #25 con el nivel Maestro).
- **R6.2** SI un usuario sin sesión (`anon`) o el admin de otro negocio intenta cambiar `activity_type` de una actividad, ENTONCES la base DEBERÁ rechazarlo o no cambiar ninguna fila. SI un usuario `authenticated`, incluido el admin del propio negocio, intenta cambiar `activity_sections`, ENTONCES la base DEBERÁ rechazarlo (sin permiso de columna, sqlstate 42501).
- **R6.3** El tipo que llega en la dirección (`?tipo=`) DEBERÁ compararse contra la lista fija de tres valores y nunca DEBERÁ ponerse en la página, en un enlace ni en una consulta tal como llegó.
- **R6.4** El cambio de R5.1 DEBERÁ:
  - ser un solo `update` con `where slug = 'cami-interlomas'`;
  - correrse con el conector de Supabase, no en `schema.sql`;
  - correr dentro de un bloque que se revierte solo si el `update` no cambia exactamente 1 fila;
  - anotar en el PR el SQL exacto para deshacerlo (`activity_sections = false`).
- **R6.5** Las columnas y el grant DEBERÁN aplicarse en vivo **antes** de probar en la vista previa y antes del merge, y eso DEBERÁ anotarse en el PR. Las columnas solas no cambian nada de lo que se ve (todo queda vacío o en `false`). R5.1 se aplica después, con su propio sí: el código publicado hoy no lee `activity_sections`, así que hasta el merge solo la vista previa lo nota.
- **R6.6** Después de aplicar las columnas en vivo, DEBERÁN correrse los asesores de seguridad de Supabase y anotarse en el PR que no hay alertas nuevas.

## Fuera de alcance

- **Cualquier negocio que no sea C.A.M.I Interlomas.** Prender las secciones en otro negocio sería otro issue.
- **Acomodar las actividades que ya existen.** Lo hace Violeta desde el panel. Ni nosotros ni la revisión de la vista previa guardamos nada en el panel de Cami.
- **Precios por tipo, paquetes y membresías.** Violeta los cambia ella en cada actividad (ver Introducción).
- **Tipos nuevos o nombres propios** (por ejemplo, "Wellness" en vez de "Servicios"). Son tres fijos.
- **Un interruptor en el panel** para prender o apagar las secciones. Lo fija Balam Logic.
- **Plan Básica.** Cami tiene Completa; con Básica las secciones quedan apagadas.
