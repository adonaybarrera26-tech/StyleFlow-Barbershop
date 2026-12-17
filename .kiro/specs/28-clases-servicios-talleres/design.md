# Diseño: Clases, Servicios y Talleres

Spec: `requirements.md` de esta carpeta.

## Resumen

Una columna nueva `services.activity_type` ('clase' | 'servicio' | 'taller', por defecto 'clase'). Toda la lógica de secciones vive en un archivo nuevo sin dependencias de pantalla (`services/activityTypes.ts`), con funciones puras que se prueban con `node:test`. El inicio pinta un botón por tipo que lleva a `/booking?tipo=<tipo>`; Reservar filtra la lista con pestañas y conserva lo elegido; el panel agrega el campo "Sección". La columna se aplica en vivo antes de publicar el código (R6.5).

## Cambios

- **Lógica:** `services/activityTypes.ts` (nuevo). Solo importa tipos y `services/classes.ts` (sin pantallas), así se prueba con `node:test`. `services/serviceForm.ts` pasa a importar `toActivityType` de ahí; se corrige su comentario de la línea 2.
  - `ACTIVITY_TYPES = ['clase', 'servicio', 'taller'] as const`, `type ActivityType`.
  - `toActivityType(value: unknown): ActivityType`: 'clase' si no es uno de los tres (R1.3).
  - `parseTypeParam(value: string | null): ActivityType | null`: solo uno de los tres, tal cual (sin pasar a minúsculas ni recortar); si no, `null` (R6.3).
  - `typesInBusiness(services, activeLocationIds: string[]): ActivityType[]`: tipos con al menos una actividad sin sucursal o de una sucursal activa, en orden fijo (inicio, R2.1). `activeLocationIds` sale de `locations` del contexto, que ya son solo las activas.
  - `typesAt(services, locationId: string | null): ActivityType[]`: igual, pero solo lo que se ofrece en esa sucursal (`!s.locationId || s.locationId === locationId`, igual que `visibleServices`) (R3.1).
  - `sectionsBusiness(category, plan, tours): boolean`: negocio de clases (`isClassBusiness`), `plan !== 'basica'` (la misma regla que `hasAgenda`) y no tours. Decide si el inicio pide la lista con Completa (R2.4), si Reservar usa pestañas y si el panel muestra el campo (R4.1).
  - `typeCountLabel(type, n)`: "1 clase", "11 clases", "1 servicio", "2 servicios", "1 taller", "2 talleres" (R2.1).
  - `servicesForTab(services, locationId, tab: ActivityType | null)`: las de esa sucursal y, si hay `tab`, de ese tipo (R3.1).
  - `startTab(param, available): ActivityType | null`: `null` si `available` tiene menos de dos (sin pestañas); si no, `param` si está en `available`; si no, el primero (R3.1, R3.2).
  - `tabAfterLocation(current, available)`: `null` si `available` tiene menos de dos; si no, `current` si está en `available`; si no, el primero (R3.3).
  - `pickedByType(selected): Record<ActivityType, number>` y `typeTab(type, n)`: "Clases", "Clases · 1" (R3.4).
  - `typeTitle(type)`: "Elige tus clases" / "Elige tus servicios" / "Elige tus talleres" (R3.6).
  - `typeName(type)` ("Clase") y `typePlural(type)` ("Clases").
  - `chosenNote(selected)`: "Ya elegiste: «A» (Clases), «B» (Servicios)." y `removedNote(removed)`: "Quité: «A» (Clases)." (cadena vacía si no hay nada); se agregan, con un espacio, al final de los dos avisos de hoy (R3.5).
- **Tipos:** `types.ts`: `Service.activityType?: ActivityType`.
- **Datos:** `services/dataService.ts`
  - `mapService` agrega `activityType: toActivityType(row.activity_type)` (R1.3). Si faltara, todo saldría como Clase y editar "Servicio SPA" lo regresaría a Clase, así que tiene su propia prueba de lectura de código (`dataService.ts` no se puede cargar en node:test porque importa `constants.ts`).
  - `saveService(businessId, service, classFields, sectionField)`: el cuarto argumento es nuevo y sin valor por defecto, como `classFields`. Llama a `serviceBody(service, classFields, sectionField)`.
- **Formulario:** `services/serviceForm.ts`: `serviceBody(service, classFields, sectionField: boolean)`, con el tercer argumento obligatorio (las llamadas de `tests/servicios-clases.test.ts:53, 62, 69, 70, 93` se actualizan con `false`), agrega `activity_type: toActivityType(service.activityType)` solo con `sectionField` (R4.2). Para la alta nueva no hace falta otro grant: `insert` en `services` ya está dado a toda la tabla (`schema.sql:492`).
- **Pruebas que cambian:** `tests/servicios-clases.test.ts:104`, `:106` y `:116` fijan con expresiones regulares las firmas de `saveService`, `serviceBody` y la llamada del panel. Se actualizan al nuevo argumento, sin quitar lo que comprueban.
- **Pantallas:**
  - `pages/Home.tsx`: la lectura de servicios se hace en Básica (como hoy) o si `sectionsBusiness(...)`; las barberías con Completa siguen sin pedirla (R2.4). En `Home.tsx` el argumento de tours es `isTours(business.category)`. Si `sectionsBusiness(...)` y `typesInBusiness(services, locations.map(l => l.id))` tiene dos o más, pinta la sección "¿Qué buscas?" debajo de los botones de reservar y WhatsApp, con un `Link` por tipo que dice su nombre (`typePlural`, "Clases") y abajo su conteo (`typeCountLabel`, "11 clases") a `path('/booking?tipo=' + tipo)`, donde `tipo` sale de `ACTIVITY_TYPES`, nunca de la dirección (R2.1, R2.2, R6.3). Si la lectura falla, la lista queda vacía y no se pinta nada (R2.5). El botón grande no cambia (R2.6).
  - `pages/user/BookingPage.tsx`:
    - `const tipoParam = parseTypeParam(useSearchParams()[0].get('tipo'))` (R6.3).
    - `const sections = sectionsBusiness(business.category, business.plan, false)` (los tours ya van a otra página por `BookingSwitch`).
    - `available = sections ? typesAt(services, selectedLocation?.id ?? null) : []`.
    - Estado `tab` (la última pestaña que tocó la persona) y `tabTouched`. La pestaña que se usa se calcula en cada render: `const activeTab = tabTouched ? tabAfterLocation(tab, available) : startTab(tipoParam, available)`. Así el tipo de la dirección sobrevive al paso de sucursal (R3.2), un cambio de sucursal pasa al primer tipo que tenga actividades ahí (R3.3), y si los servicios se vuelven a leer (por ejemplo, tras `invalid_services`) y ya no hay de ese tipo, la pestaña se corrige sola. `chooseLocation` no toca la pestaña. La lista, el título y las pestañas usan `activeTab`.
    - `visibleServices = servicesForTab(services, selectedLocation?.id ?? null, activeTab)` (R3.1).
    - Las pestañas son `button type="button"` con `aria-pressed` (R3.7), con `typeTab(t, pickedByType(selectedServices)[t])` (R3.4).
    - `toggleService` no cambia sus reglas ni `canAddService`. Con pestañas, el aviso de horario fijo agrega `chosenNote(selectedServices)` y el de maestros distintos agrega `removedNote(lo que se quitó)` (R3.5). `selectedServices` no se toca al cambiar de pestaña (R3.4).
    - Título con `typeTitle(activeTab)` si hay pestaña; sin pestañas sigue "Elige tus servicios" (R3.6). Reagendar sigue empezando en `'time'` (R3.8).
  - `pages/admin/AdminDashboard.tsx`:
    - `const sectionField = sectionsBusiness(business.category, business.plan, tours)`.
    - Campo `<select id="servicio-seccion" value={toActivityType(editingService.activityType)}>` con `<label htmlFor="servicio-seccion">Sección</label>` (R4.1). El botón "Agregar servicio" abre el borrador con `activityType: 'clase'`.
    - En `handleSaveService`, `newService` lleva `activityType: toActivityType(editingService.activityType)`. Sin esto, editar el precio de "Servicio SPA" lo regresaría a Clase (R4.2).
    - `saveService(business.id, newService, classFields, sectionField)`; chip con `typeName` en cada tarjeta de la lista, solo con `sectionField` (no con `classFields` ni `classBusiness`, que `tests/servicios-clases.test.ts:140` prohíbe ahí) (R4.3).
- **Base de datos:** `supabase/schema.sql`, bloque nuevo `-- 28-clases-servicios-talleres: inicio` … `fin`, al final del archivo, después de `-- 24-tarjeta-lealtad: fin`. Así queda después del `revoke all on public.services` (`schema.sql:488`) y correr el archivo completo no borra su grant:
  ```sql
  alter table public.services add column if not exists activity_type text not null default 'clase';
  -- check con nombre, agregado solo si no existe (mismo patrón que services_whatsapp_check)
  --   services_activity_type_check: check (activity_type in ('clase', 'servicio', 'taller'))
  grant update (activity_type) on public.services to authenticated;
  ```
  - En vivo, migración `clases_servicios_talleres_28` con el conector, con el sí de Adonay, **antes** de subir el código que la usa a la vista previa (R6.5).
  - Prueba en `supabase/pruebas/28-clases-servicios-talleres.sql` (negocios `demo-prueba-28-*`, se revierte al final), con el formato de `24-tarjeta-lealtad.sql`. Casos: default 'clase' en una alta sin el dato, valor inválido (23514), admin cambia lo suyo, anon no cambia nada, admin de otro negocio no cambia nada (0 filas), Recepción del mismo negocio sí cambia (riesgo aceptado de R6.1).
  - Clasificación de Cami (R5.1, R6.4), con otro sí de Adonay:
    ```sql
    do $$ declare n int; begin
      update public.services set activity_type = 'servicio'
       where business_id = (select id from public.businesses where slug = 'cami-interlomas')
         and id in ('23a33267-7d98-4d57-9e54-9e032d4a1f90', '4cf9b905-5990-4572-ab31-af67648fcc87');
      get diagnostics n = row_count;
      if n <> 2 then raise exception 'se esperaban 2 filas y fueron %', n; end if;
    end $$;
    -- Para deshacer: el mismo update con activity_type = 'clase'.
    ```
- **Worker:** sin cambios.

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1, R1.2 | Columna con default y not null; check con nombre | `tests/secciones-base.test.ts` (lee el bloque y comprueba que va después del `revoke`) + prueba SQL |
| R1.3 | `toActivityType` en `mapService` | `tests/secciones.test.ts` (`toActivityType`) + `tests/secciones-pantallas.test.ts` (`mapService` lleva `activityType: toActivityType(row.activity_type)`) |
| R2.1, R2.3 | `typesInBusiness` con dos o más, `typeCountLabel` | `tests/secciones.test.ts` (también una actividad de una sucursal oculta, que no cuenta) |
| R2.2, R2.6 | Enlaces del inicio armados con `ACTIVITY_TYPES`; botón grande sin cambio | `tests/secciones-pantallas.test.ts` (lee el código de Home) |
| R2.4 | `sectionsBusiness` decide la lectura | `tests/secciones.test.ts` (giros, planes, tours) + `tests/secciones-pantallas.test.ts` |
| R2.5 | `catch` deja la lista vacía | `tests/secciones-pantallas.test.ts` |
| R3.1 | `typesAt` y `servicesForTab` | `tests/secciones.test.ts` (sucursal con un solo tipo, actividad sin sucursal, otra sucursal) |
| R3.2 | `startTab`, también en `chooseLocation` mientras no se toque una pestaña | `tests/secciones.test.ts` (tipo válido, desconocido, sin actividades, ninguno; dos sucursales con `?tipo=servicio` y servicios solo en B: al elegir B empieza en Servicio) + `tests/secciones-pantallas.test.ts` |
| R3.3 | `activeTab` con `tabAfterLocation` en cada render | `tests/secciones.test.ts` (pestaña sin actividades en la sucursal nueva; sucursal con un solo tipo da `null`) + `tests/secciones-pantallas.test.ts` (`activeTab` se calcula con `available` y se usa en la lista) |
| R3.4 | `pickedByType` y `typeTab`; `selectedServices` no se toca | `tests/secciones.test.ts` + `tests/secciones-pantallas.test.ts` |
| R3.5 | `chosenNote` y `removedNote` en los dos avisos | `tests/secciones.test.ts` (textos exactos, una y varias actividades, vacío) + `tests/secciones-pantallas.test.ts` |
| R3.6 | `typeTitle(activeTab)` | `tests/secciones.test.ts` + `tests/secciones-pantallas.test.ts` (título con pestañas y sin ellas) |
| R3.7 | `button` con `aria-pressed` | `tests/secciones-pantallas.test.ts` |
| R3.8 | Reagendar empieza en 'time'; los otros pasos sin cambio | `tests/secciones-pantallas.test.ts` + pruebas actuales |
| R4.1–R4.3 | Campo "Sección", `newService` con `activityType`, `serviceBody` con `sectionField`, chip | `tests/secciones.test.ts` (serviceBody) + `tests/secciones-pantallas.test.ts` + `tests/servicios-clases.test.ts` actualizado |
| R4.4 | Inicio y Reservar leen la tabla cada vez | revisión en la vista previa |
| R5.1 | `update` de arriba con el conector | 2 filas, anotado en el PR |
| R6.1, R6.2 | Solo el grant de columna; RLS sin cambio | prueba SQL + `tests/secciones-base.test.ts` (sin `create policy` ni `function` en el bloque) |
| R6.3 | `parseTypeParam` y enlaces con la lista fija | `tests/secciones.test.ts` (`<script>`, `CLASE`, `clase `, vacío, `null`) |
| R6.4–R6.6 | Bloque que se revierte, orden de aplicación, asesores | anotado en el PR |

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Cambiar la sección de actividades de otro negocio | Admin de otro negocio o alguien con la llave pública | `services_update` ya exige `is_business_admin(business_id)`; el grant es solo de columna | R6.1, R6.2 |
| Recepción o Maestro cambian la sección por la API | Un acceso del mismo negocio | Ya pasaba con todos los campos de servicios; riesgo aceptado y probado | R6.1 |
| Guardar un tipo inventado que rompa la pantalla | Cualquiera que llame a la API directo | Check en la base; la app además trata lo desconocido como Clase | R1.2, R1.3 |
| Meter texto en la página con `?tipo=` | Quien comparta un enlace armado | Se compara con la lista fija; nunca se pinta ni se usa lo que llegó | R6.3 |
| Cambiar por error datos de otro negocio al clasificar Cami | Nosotros | `update` con `business_id` e `id`, se revierte si no son 2 filas | R6.4 |
| Estudios que no pueden guardar servicios porque falta la columna | Nosotros, al publicar en desorden | La columna se aplica antes de la vista previa y del merge | R6.5 |
| Barberías que ven campos de clases o hacen consultas de más | Nosotros | `sectionsBusiness` pide negocio de clases | R2.3, R2.4, R4.2 |

## Fuera de alcance

Lo dice `requirements.md`.
