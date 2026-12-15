# Diseño: servicios con etiquetas, y cosas de clases solo en estudios

Spec: `requirements.md` de esta carpeta.

## Resumen

- **Etiquetas:** se agregan al formulario de Servicios para todos.
- **Cosas de clases:** se esconden fuera de los estudios con una sola regla, `isClassBusiness(category)`, que se pasa a todas las piezas como parámetro obligatorio. Así `tsc` marca a quien no la pase.
- **Datos:** `demo-barberia` se corrige con un `update` de una fila.
- **Lo que no se toca:** la base (permisos y funciones) y el servidor.

Las funciones nuevas van en módulos **sin imports**. Hoy `services/access.ts` y `services/dataService.ts` llegan a `constants.ts`, que lee `import.meta.env` al cargar. Con `tsx` y `node:test` ese valor no existe y la prueba truena. Por eso ninguna prueba actual los importa.

## Cambios

### Lógica (módulos nuevos, sin imports)

- **`services/classes.ts`**
  - `CLASS_CATEGORIES = ['estudio']`.
  - `isClassBusiness(category: string | null | undefined): boolean`.
  - Comentario: "Hoy la base no distingue giros (issue #25). #22 la va a usar también en sus disparadores."
- **`services/roles.ts`**: lo que hoy está arriba de `access.ts` se mueve aquí:
  - `AdminRole`, `ROLE_ORDER`, `ROLE_LABELS`, `isAdminRole` y `canManageBusiness`.
  - Funciones que ahora reciben el tipo de negocio:
    - `rolesYouCanGrant(role, classBusiness: boolean)`: fuera de los estudios, sin `'teacher'`;
    - `canManageAccess(role, classBusiness: boolean)`;
    - `rolesToExplain(classBusiness: boolean)`: los niveles de la lista que explica, sin el Maestro fuera de los estudios;
    - `roleHints(classBusiness: boolean)`: las ayudas, con los textos de R2.2 fuera de los estudios.
  - `ROLE_HINTS` deja de exportarse.
  - `access.ts` hace `export * from './roles'`, así `AdminDashboard` y `AdminAccess` siguen importando de `access.ts`. Como `access.ts` también usa esos nombres, además los importa: `import { isAdminRole, type AdminRole } from './roles'`.
- **`services/serviceForm.ts`** (importa solo tipos, con `import type`):
  - `showClassFields(classBusiness: boolean, saved: Partial<Service> | undefined): boolean`: verdadero en un estudio, o si el servicio **guardado** tiene `capacity`, `professionalId` o `whatsapp` (R2.1). Un servicio nuevo no tiene guardado, así que fuera de los estudios da falso.
  - `serviceBody(service: Service, classFields: boolean): Record<string, unknown>`: lo que se manda a la base. Con `classFields = false` no trae las llaves `capacity`, `professional_id` ni `whatsapp`. Lo de tours queda igual, con la misma condición de hoy (`stops !== undefined`).

### Datos

- `saveService(businessId, service, classFields: boolean)`: el tercer parámetro es obligatorio y no tiene valor por defecto. Arma lo que manda con `serviceBody(service, classFields)`.

### Pantallas

- **`pages/admin/AdminDashboard.tsx`**
  - `const classBusiness = isClassBusiness(business.category)`.
  - `canAccess = role !== null && canManageAccess(role, classBusiness)`.
  - Formulario de Servicios:
    - etiquetas con `label htmlFor` e `id` (`servicio-nombre`, `servicio-precio`, `servicio-duracion` y `servicio-descripcion`), con los textos de R1.1;
    - `const savedService = services.find(s => s.id === editingService?.id)`: el servicio como estaba al abrirlo, no el borrador;
    - `const classFields = hasAgenda && !tours && showClassFields(classBusiness, savedService)`. No cambia mientras se edita, así que vaciar un campo no lo esconde;
    - los tres campos de clase solo con `classFields`. "Maestro que da la clase" sigue pidiendo además `professionals.length > 0`.
  - `handleSaveService`:
    - revisa el WhatsApp de la clase solo con `classFields`;
    - llama `saveService(business.id, newService, classFields)`.
  - Las tarjetas de la lista no cambian.
  - Le pasa `classBusiness` a `AdminAccess`.
- **`pages/admin/AdminAccess.tsx`**
  - Recibe `classBusiness: boolean` (prop obligatoria).
  - Usa `rolesYouCanGrant(myRole, classBusiness)`, `rolesToExplain(classBusiness)` en la lista que explica los niveles y `roleHints(classBusiness)[role]` debajo del selector.
  - La lista de accesos (`entries`) no se filtra.

### Base de datos

No hay cambios en `schema.sql`. El arreglo de datos de R2.3 y R3.2 se corre con el conector de Supabase:

```sql
-- antes (para el PR): select id, capacity, professional_id, whatsapp from services where id = '23bca803-3435-441d-9826-36deafcabf55';
update public.services
set capacity = null, professional_id = null
where id = '23bca803-3435-441d-9826-36deafcabf55'
  and business_id = (select id from public.businesses where slug = 'demo-barberia')
returning id, capacity, professional_id;
```

Lo que prueba que solo cambió esa fila es el `where` por `id` y `business_id` y que `returning` dé exactamente 1 fila. No se usa una huella de toda la tabla: la base es la de producción, y un cliente puede editar sus servicios al mismo tiempo. Luego se corren los asesores de seguridad.

### Worker

No aplica.

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1 | Etiquetas con `htmlFor` e `id` | `tests/servicios-etiquetas.test.ts` (lee `AdminDashboard.tsx`): recorta cada `<label htmlFor="servicio-…">…</label>` y busca el texto de R1.1 adentro, en servicio y en tour; el campo que sigue tiene el `id` igual; "Duración (minutos)" queda dentro de `hasAgenda &&`. Los ternarios van en su orden (`tours ? 'Nombre del tour' : 'Nombre del servicio'`, y lo mismo con el precio). Los placeholders no cuentan |
| R2.1 | `showClassFields`, `serviceBody` y `saveService` con parámetro obligatorio | `tests/servicios-clases.test.ts`: `serviceBody(…, false)` no trae las 3 llaves y `serviceBody(…, true)` sí; `showClassFields` en estudio, barbería sin datos, servicio nuevo, y barbería con cada dato por separado (solo cupo, solo maestro, solo WhatsApp). Caso del borrador: barbería, servicio guardado con cupo y maestro, y borrador con los tres campos vacíos → `classFields` verdadero y el cuerpo lleva las tres llaves en `null`. Prueba de archivo: la expresión completa es `hasAgenda && !tours && showClassFields(classBusiness, savedService)`, con el servicio guardado y no `editingService`; `saveService` usa `serviceBody`; el panel la llama con `classFields`; los 3 campos y la revisión del WhatsApp están dentro de `classFields`; las tarjetas no cambian |
| R2.2 | `rolesYouCanGrant`, `canManageAccess`, `rolesToExplain` y `roleHints` | `tests/accesos-clases.test.ts`: los 4 niveles en los 2 tipos de negocio, y los textos exactos. Prueba de archivo: `AdminDashboard` pasa `classBusiness` a `canManageAccess` y a `AdminAccess`; `AdminAccess` no usa `ROLE_HINTS[` ni `ROLE_ORDER.map`, usa `roleHints(` y `rolesToExplain(`, y no filtra `entries` |
| R2.1, R2.2 | `isClassBusiness` | `tests/servicios-clases.test.ts`: recorre todas las llaves de `CATEGORIES` (leídas del texto de `categories.ts`), solo `estudio` da verdadero, y los giros con `noun: 'clase'` son justo `CLASS_CATEGORIES` |
| R2.3, R3.2 | `update` de una fila | En el PR: fila antes, y `returning` con exactamente 1 fila |
| R3.1 | Sin cambios en la base | `git diff` no toca `supabase/` ni `worker/`; asesores sin alertas nuevas |

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Un estudio pierde sus cosas de clases | Error en la regla | Una sola regla (`estudio`), comprobada en la base para Cami, con prueba sobre todos los giros | R2.1, R2.2 |
| Borrar sin querer el cupo, maestro o WhatsApp de un servicio | Guardar con los campos escondidos | Sin los campos, no se mandan esas llaves; con datos, los campos se muestran | R2.1 |
| Que el panel no pase el tipo de negocio | Un cambio futuro | Parámetro obligatorio y prueba de archivo | R2.1, R2.2 |
| El `update` cambia otra fila | Error al escribirlo | `where` por `id` y `business_id`, y `returning` con exactamente 1 fila | R3.2 |
| Que no se pueda borrar un cupo o maestro viejo | Esconder los campos al vaciarlos | La decisión mira el servicio guardado, no el borrador | R2.1 |
| Abrir o cerrar permisos | Mezclar pantalla y servidor | No se tocan RLS, `grant` ni funciones | R3.1 |
| Fichas de Equipo públicas creadas por la API fuera de los estudios | Dueño, Gerencia o Recepción con una llamada directa | Ya existe hoy y no cambia; queda en el issue #25 | Fuera de alcance |

## Fuera de alcance

- Limitar el nivel Maestro en el servidor (issue #25).
- El modo demo sin Supabase.
- Otros formularios sin etiquetas.
