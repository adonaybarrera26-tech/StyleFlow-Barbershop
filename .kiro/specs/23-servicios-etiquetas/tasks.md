# Tareas: servicios con etiquetas, y cosas de clases solo en estudios

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

- [ ] 1. Qué es un negocio de clases
  - Prueba en `tests/servicios-clases.test.ts`: `isClassBusiness` da verdadero solo para `estudio`, y falso para `barberia`, `spa`, `tours`, `otro` y un giro desconocido.
  - Código: `isClassBusiness(category)` en `services/words.ts`.
  - _Requisitos: R2.1, R2.2_

- [ ] 2. Etiquetas del formulario
  - Prueba en `tests/servicios-etiquetas.test.ts` (lee `AdminDashboard.tsx`): cada campo del formulario tiene su `label htmlFor` con el texto pedido y su `id`, en servicio y en tour.
  - Código: etiquetas en el formulario de Servicios.
  - _Requisitos: R1.1_

- [ ] 3. Servicios sin cosas de clases fuera de los estudios
  - Pruebas:
    - `serviceBody(service, classBusiness)`, función pura que arma lo que `saveService` manda: sin `capacity`, `professional_id` ni `whatsapp` cuando no es de clases; con ellos cuando sí.
    - En la prueba de archivo: los 3 campos del formulario y las 3 líneas de las tarjetas están dentro de una condición con `isClassBusiness`, y la revisión del WhatsApp de la clase también.
    - En modo demo, guardar un servicio de un negocio que no es de clases conserva esos datos.
  - Código: `serviceBody` en `services/dataService.ts` (lo usa `saveService` con Supabase y en modo demo), y las condiciones en `AdminDashboard.tsx`.
  - _Requisitos: R2.1_

- [ ] 4. Accesos sin Maestro fuera de los estudios
  - Pruebas:
    - `rolesYouCanGrant(role, classBusiness)`, `canManageAccess(role, classBusiness)` y `roleHints(classBusiness)`, para los 4 niveles en los 2 tipos de negocio.
    - En la prueba de archivo: `AdminDashboard.tsx` le pasa el tipo de negocio a `canManageAccess`, y `AdminAccess.tsx` se lo pasa a `rolesYouCanGrant`; la lista de niveles usa los niveles que tocan y no `ROLE_ORDER` completo.
  - Código: `services/access.ts`, `AdminAccess.tsx` y `AdminDashboard.tsx`.
  - _Requisitos: R2.2_

- [ ] 5. Datos de `demo-barberia`
  - Antes: `select` de la fila, con sus valores.
  - Con el conector de Supabase: el `update` de R3.2.
  - Después: `select` de la fila, y un conteo que muestra que ninguna otra fila de `services` cambió (huella md5 de la tabla, sin esa fila, igual antes y después).
  - Todo va en el PR.
  - _Requisitos: R2.3, R3.2_

- [ ] 6. Cierre
  - `npm run checar` (o CI, si en la sesión no se pueden instalar paquetes); el diff no toca `supabase/schema.sql` (R3.1).
  - PR con la plantilla y la revisión en frío.
  - En la vista previa:
    - `demo-barberia` y `demo-spa` no muestran nada de clases ni de Maestro, y el formulario tiene etiquetas;
    - `demo-pole` sí muestra "Lugares por clase", "Maestro que da la clase", "WhatsApp de la clase" y el nivel Maestro.
