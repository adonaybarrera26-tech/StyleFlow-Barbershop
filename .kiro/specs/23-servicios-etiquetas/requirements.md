# Requisitos: servicios con etiquetas, y cosas de clases solo en estudios

Issue: adonaybarrera26-tech/balam-logic#23 (este repo tiene los Issues desactivados) · Cambio chico: spec solo con requisitos.

## Introducción

**Las etiquetas.** El formulario de Servicios tiene campos sin etiqueta: en cuanto tienen un valor ("Corte de cabello", "150", "30"), ya no se sabe qué es cada uno.

**Las clases.** Lo que se hizo para C.A.M.I Interlomas (secciones 18 a 21 de `schema.sql`, PRs #62 y #63) quedó a la vista de todos los giros:
- en Servicios: "Lugares por clase", "Maestro que da la clase" y "WhatsApp de la clase";
- en Accesos: el nivel "Maestro".

Una barbería no tiene clases ni maestros.

**Qué es "negocio de clases".** El que tiene giro "Estudio de pole, yoga o baile", que hoy son los que dicen "clase" en vez de "cita": `nounFor(category) === 'clase'` (`services/words.ts`). Los demás giros son negocios de citas.

## Requisito 1: etiquetas en Servicios (todos los negocios)

- **R1.1** El formulario de Servicios DEBERÁ mostrar arriba de cada campo una etiqueta visible, aunque el campo tenga valor:
  - en un servicio: "Nombre del servicio", "Precio (MXN)", "Duración (minutos)" (solo con agenda) y "Descripción (opcional)";
  - en un tour: "Nombre del tour" y "Precio por adulto (MXN)".

  Cada etiqueta DEBERÁ estar ligada a su campo (`label` con `htmlFor` e `id`), para lectores de pantalla.

## Requisito 2: cosas de clases solo en negocios de clases

- **R2.1** MIENTRAS el negocio no sea de clases, el formulario de Servicios NO DEBERÁ mostrar "Lugares por clase", "Maestro que da la clase" ni "WhatsApp de la clase". Al guardar, el servicio NO DEBERÁ mandar ni cambiar esos tres datos. En los negocios de clases se ven y funcionan igual que hoy.
- **R2.2** MIENTRAS el negocio no sea de clases, Accesos NO DEBERÁ ofrecer el nivel "Maestro" al dar acceso. Si con eso alguien no tiene ningún nivel que dar (Recepción), NO DEBERÁ ver la pestaña Accesos. En los negocios de clases queda igual que hoy.
- **R2.3** Los datos de `demo-barberia` DEBERÁN quedar como estaban antes de las cosas de clases: el servicio "Corte de cabello" sin "Lugares por clase" y sin "Maestro que da la clase" (`capacity` y `professional_id` en `null`). No se toca ningún otro negocio, solo ese servicio de ese negocio.

## Requisito 3: Seguridad (obligatorio)

- **R3.1** El cambio NO DEBERÁ agregar, quitar ni ampliar políticas RLS, permisos (`grant`) ni funciones. Esconder campos y niveles es solo de pantalla: no le quita permisos a nadie ni le da de más.
- **R3.2** La corrección de datos de R2.3 DEBERÁ ser un `update` con `where` por el `id` de ese servicio y por el `business_id` de `demo-barberia`. Antes se guardan los valores que tenía, para poder regresarlos, y se anotan en el PR.

## Fuera de alcance

- **Servidor:** no se cambia. Un dueño de barbería que llame directo a la API todavía podría crear un acceso "Maestro" o un cupo por clase. No le da permisos de más a nadie, así que se queda así.
- **Otros formularios:** solo se trabaja el de Servicios. Si otros formularios tienen el mismo problema de etiquetas, irá en otro issue.

## Cómo se prueba

| Requisito | Prueba |
|---|---|
| R1.1 | `tests/servicios-etiquetas.test.ts` lee `AdminDashboard.tsx`: cada campo del formulario tiene su `label htmlFor` con el texto pedido y su `id` |
| R2.1 | Función pura `isClassBusiness(category)` en `services/words.ts`, con su prueba para cada giro. En la misma prueba de archivo: los tres campos están dentro de una condición con `isClassBusiness`, y lo que se guarda no lleva esos datos fuera de un negocio de clases |
| R2.2 | `rolesYouCanGrant(role, classBusiness)` y `canManageAccess(role, classBusiness)` en `services/access.ts`, con pruebas para los 4 niveles y los dos tipos de negocio |
| R2.3, R3.2 | Valores de antes y de después en el PR; `select` que muestra que solo cambió esa fila |
| R3.1 | El diff no toca `supabase/schema.sql`. Lo revisa la revisión en frío |
