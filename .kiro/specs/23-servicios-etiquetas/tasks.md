# Tareas: servicios con etiquetas, y cosas de clases solo en estudios

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit. Las pruebas que importan código solo importan los módulos nuevos sin imports (`classes.ts`, `roles.ts`, `serviceForm.ts`). Las demás leen los archivos como texto.

- [ ] 1. Qué es un negocio de clases
  - Prueba en `tests/servicios-clases.test.ts`:
    - recorre todas las llaves de `CATEGORIES`, leídas del texto de `services/categories.ts`: `isClassBusiness` da verdadero solo para `estudio`;
    - también da falso para un giro desconocido, `''` y `null`;
    - los giros con `noun: 'clase'` son justo `CLASS_CATEGORIES`.
  - Código: `services/classes.ts`.
  - _Requisitos: R2.1, R2.2_

- [ ] 2. Etiquetas del formulario
  - Prueba en `tests/servicios-etiquetas.test.ts` (lee `AdminDashboard.tsx`), como dice la tabla del diseño: el texto va dentro de su `<label htmlFor>`, el campo que sigue tiene el `id`, y la duración va dentro de `hasAgenda &&`.
  - Código: etiquetas en el formulario de Servicios.
  - _Requisitos: R1.1_

- [ ] 3. Servicios sin cosas de clases fuera de los estudios
  - Pruebas:
    - `serviceBody` y `showClassFields`, como dice la tabla del diseño, con el caso del borrador vacío;
    - de archivo:
      - `saveService` recibe `classFields` sin valor por defecto y arma lo que manda con `serviceBody`;
      - `AdminDashboard` la llama con `classFields`, y `showClassFields` recibe el servicio guardado y no `editingService`;
      - los 3 campos y la revisión del WhatsApp están dentro de `classFields`;
      - las tarjetas de la lista no cambian.
  - Código: `services/serviceForm.ts`, `saveService` en `dataService.ts` y `AdminDashboard.tsx`.
  - _Requisitos: R2.1_

- [ ] 4. Accesos sin Maestro fuera de los estudios
  - Pruebas:
    - en `tests/accesos-clases.test.ts`: `rolesYouCanGrant`, `canManageAccess`, `rolesToExplain` y `roleHints`, para los 4 niveles en los 2 tipos de negocio, con los textos exactos de R2.2;
    - de archivo:
      - `AdminDashboard` pasa `classBusiness` a `canManageAccess` y a `AdminAccess`;
      - `AdminAccess` no usa `ROLE_HINTS[` ni `ROLE_ORDER.map`, usa `roleHints(` y `rolesToExplain(`, y no filtra la lista de accesos.
  - Código: `services/roles.ts`, `access.ts` (con `export * from './roles'` y el `import` de lo que usa), `AdminAccess.tsx` y `AdminDashboard.tsx`.
  - README: quitar que Gerencia y Recepción "agregan Maestros" en todos los negocios, y decir que "Lugares por clase" y "Maestro y WhatsApp por clase" son de los estudios.
  - _Requisitos: R2.2_

- [ ] 5. Datos de `demo-barberia`
  - Antes:
    - `select` de la fila, con sus valores;
    - los asesores de seguridad.
  - Con el conector de Supabase: el `update` de R3.2, con `returning`, que debe dar exactamente 1 fila.
  - Después: los asesores otra vez, sin alertas nuevas.
  - Todo va en el PR.
  - _Requisitos: R2.3, R3.2_

- [ ] 6. Cierre
  - Comprobaciones:
    - `npm ci` y `npm run checar`. Si en la sesión no se pueden instalar paquetes, el PR lo dice claramente y CI es el que lo comprueba;
    - el diff no toca `supabase/` ni `worker/` (R3.1).
  - PR con la plantilla y la revisión en frío.
  - En la vista previa:
    - `demo-barberia` y `demo-spa` no muestran nada de clases ni de Maestro, y el formulario tiene etiquetas;
    - en la página de reservas de `demo-barberia`, "Corte de cabello" ya no dice "2 lugares" ni "Con Luis Hernández";
    - `demo-pole` sí muestra "Lugares por clase", "Maestro que da la clase", "WhatsApp de la clase" y el nivel Maestro.
