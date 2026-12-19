# Diseño: Clases, Servicios y Talleres (solo C.A.M.I Interlomas)

Spec: `requirements.md` de esta carpeta.

## Resumen

Dos columnas nuevas: `services.activity_type` (vacía, 'clase', 'servicio' o 'taller', sin valor por defecto) y `businesses.activity_sections` (false por defecto). Ningún dato existente cambia: todas las actividades quedan vacías y todos los negocios en `false`. Balam Logic prende `activity_sections` solo en `cami-interlomas`. Toda la lógica de secciones vive en un archivo nuevo sin dependencias de pantalla (`services/activityTypes.ts`), con funciones puras que se prueban con `node:test`. Una sola función, `sectionsOn`, decide si el inicio, Reservar y el panel cambian; si da `false`, cada pantalla sigue por el mismo camino de hoy. Las columnas se aplican en vivo antes de publicar el código (R6.5).

## Cambios

- **Lógica:** `services/activityTypes.ts` (nuevo). Solo importa tipos, así se prueba con `node:test`.
  - `ACTIVITY_TYPES = ['clase', 'servicio', 'taller'] as const`, `type ActivityType`.
  - `toActivityType(value: unknown): ActivityType`: 'clase' si no es uno de los tres, incluido `null` (R1.4).
  - `parseTypeParam(value: string | null): ActivityType | null`: solo uno de los tres, tal cual (sin pasar a minúsculas ni recortar); si no, `null` (R6.3).
  - `sectionsOn(business: Pick<Business, 'activitySections' | 'plan'>, tours: boolean): boolean`: `activitySections === true`, `plan !== 'basica'` (la misma regla que `hasAgenda`) y no tours. Es la definición de "secciones prendidas" de la spec.
  - `countByType(services, activeLocationIds: string[]): Record<ActivityType, number>`: cuántas actividades de cada tipo tienen sucursal vacía o activa (inicio, R2.1). `activeLocationIds` sale de `locations` del contexto, que ya son solo las activas.
  - `typesAt(services, locationId: string | null): ActivityType[]`: tipos con al menos una actividad que se ofrece en esa sucursal (`!s.locationId || s.locationId === locationId`, igual que `visibleServices`), en orden fijo (R3.1).
  - `typeCountLabel(type, n)`: "Pronto" si `n` es 0; si no "1 clase", "11 clases", "1 servicio", "2 servicios", "1 taller", "2 talleres" (R2.1, R2.3).
  - `servicesForTab(services, locationId, tab: ActivityType | null)`: las de esa sucursal y, si hay `tab`, de ese tipo (R3.1).
  - `pickTab(preferred: ActivityType | null, available: ActivityType[]): ActivityType`: `preferred` si está en `available`; si no, el primero de `available`; si `available` está vacío, `'clase'` (R3.2, R3.3).
  - `pickedByType(selected): Record<ActivityType, number>` (R3.4).
  - `typeTab(type, picked: number, hasActivities: boolean)`: "Clases", "Clases · 1", "Talleres · pronto" (R3.1, R3.4).
  - `typeTitle(type)`: "Elige tus clases" / "Elige tus servicios" / "Elige tus talleres" (R3.6).
  - `typeName(type)` ("Clase") y `typePlural(type)` ("Clases").
  - `chosenNote(selected)`: "Ya elegiste: «A» (Clases), «B» (Servicios)." y `removedNote(removed)`: "Quité: «A» (Clases)." (cadena vacía si no hay nada); se agregan, con un espacio, al final de los dos avisos de hoy (R3.5).
- **Tipos:** `types.ts`: `Service.activityType?: ActivityType | null` y `Business.activitySections?: boolean` (con su comentario, como `commitsPayment`).
- **Datos:** `services/dataService.ts`
  - `mapBusiness` agrega `activitySections: row.activity_sections === true` (R1.4).
  - `mapService` agrega `activityType: row.activity_type == null ? null : toActivityType(row.activity_type)`: una actividad sin sección sigue vacía hasta que Violeta la guarde, un valor desconocido se lee como Clase, y la pantalla usa `toActivityType` para mostrar la vacía como Clase (R1.4, R4.1). `dataService.ts` no se puede cargar en node:test (importa `constants.ts`), así que estas dos líneas tienen su prueba de lectura de código.
  - `saveService(businessId, service, classFields, sectionField)`: el cuarto argumento es nuevo y sin valor por defecto, como `classFields`. Llama a `serviceBody(service, classFields, sectionField)`.
- **Formulario:** `services/serviceForm.ts` importa `toActivityType` de `services/activityTypes.ts`; su comentario de la línea 2 ("Solo importa tipos") se corrige a "Solo importa tipos y services/activityTypes.ts, que no depende de pantallas". `serviceBody(service, classFields, sectionField: boolean)`, con el tercer argumento obligatorio (las llamadas de `tests/servicios-clases.test.ts:53, 62, 69, 70, 93` se actualizan con `false`), agrega `activity_type: toActivityType(service.activityType)` solo con `sectionField` (R4.2). Con `false`, el cuerpo es idéntico al de hoy. Para la alta nueva no hace falta otro grant: `insert` en `services` ya está dado a toda la tabla.
- **Pruebas que cambian:** `tests/servicios-clases.test.ts:104`, `:106` y `:116` fijan con expresiones regulares las firmas de `saveService`, `serviceBody` y la llamada del panel. Se actualizan al nuevo argumento, sin quitar lo que comprueban.
- **Pantallas:**
  - `pages/Home.tsx`:
    - `const sections = sectionsOn(business, isTours(business.category))`.
    - La lectura de servicios se hace en Básica (como hoy) o si `sections`. Con Completa y `sections` en `false`, no se pide nada nuevo (R2.4).
    - Si `sections` y `sectionServices !== null`, pinta "¿Qué buscas?" debajo de los botones de reservar y WhatsApp, con un elemento por cada `tipo` de `ACTIVITY_TYPES` (R2.1). Con `countByType(sectionServices, ...)[tipo] > 0`, es un `Link` a `path('/booking?tipo=' + tipo)` con `typePlural(tipo)` y abajo `typeCountLabel(tipo, n)` (R2.2). Con 0, es un `div` sin rol interactivo, apagado, que dice el nombre y "Pronto" (R2.3). `tipo` sale de `ACTIVITY_TYPES`, nunca de la dirección (R6.3).
    - Para las secciones se guarda la lista en un estado aparte, `sectionServices: Service[] | null`, que empieza en `null` y solo se llena cuando la lectura termina bien; en el `catch` se queda en `null`. La sección se pinta solo con `sectionServices !== null`, así no sale mientras carga ni si falla (R2.5). La lista de precios de Básica sigue con su estado de hoy. El botón grande no cambia (R2.6).
  - `pages/user/BookingPage.tsx`:
    - `const tipoParam = parseTypeParam(useSearchParams()[0].get('tipo'))` (R6.3).
    - `const sections = sectionsOn(business, false)` (los tours ya van a otra página por `BookingSwitch`).
    - `available = sections ? typesAt(services, selectedLocation?.id ?? null) : []`.
    - Estado `tab` (la última pestaña que tocó la persona) y `tabTouched`. La pestaña que se usa se calcula en cada render: `const activeTab = sections ? pickTab(tabTouched ? tab : tipoParam, available) : null`. Así el tipo de la dirección sobrevive al paso de sucursal (R3.2), un cambio de sucursal pasa al primer tipo que tenga actividades ahí (R3.3), y si los servicios se vuelven a leer (por ejemplo, tras `invalid_services`) y ya no hay de ese tipo, la pestaña se corrige sola. `chooseLocation` no toca la pestaña. La lista, el título y las pestañas usan `activeTab`.
    - `visibleServices = servicesForTab(services, selectedLocation?.id ?? null, activeTab)` (R3.1). Con `activeTab` en `null` es la misma lista de hoy.
    - Con `sections`, tres pestañas `button type="button"` con `aria-pressed={t === activeTab}` y `disabled={!available.includes(t)}`, con texto `typeTab(t, pickedByType(selectedServices)[t], available.includes(t))` (R3.1, R3.4, R3.7).
    - `toggleService` no cambia sus reglas ni `canAddService`. Con `sections`, el aviso de horario fijo agrega `chosenNote(selectedServices)` y el de maestros distintos agrega `removedNote(lo que se quitó)` (R3.5). `selectedServices` no se toca al cambiar de pestaña (R3.4).
    - Título con `typeTitle(activeTab)` si `activeTab`; si no, sigue "Elige tus servicios" (R3.6). Reagendar sigue empezando en `'time'` (R3.8).
  - `pages/admin/AdminDashboard.tsx`:
    - `const sectionField = sectionsOn(business, tours)`.
    - Solo con `sectionField`: campo `<select id="servicio-seccion" value={toActivityType(editingService.activityType)}>` con `<label htmlFor="servicio-seccion">Sección</label>` (R4.1). El botón "Agregar servicio" no cambia (`setEditingService({})` como hoy): una alta nueva no trae sección y `toActivityType` la muestra y la manda como Clase.
    - En `handleSaveService`, `newService` lleva `activityType: editingService.activityType` **solo con `sectionField`** (`...(sectionField ? { activityType: editingService.activityType } : {})`). Sin esto, editar el precio de una actividad de Servicio la regresaría a Clase (R4.2); con la condición, el objeto que guardan los demás negocios (también en modo demo, en localStorage) queda igual que hoy.
    - `saveService(business.id, newService, classFields, sectionField)`; chip con `typeName(toActivityType(service.activityType))` (la variable de la lista es `service`, AdminDashboard.tsx:1471) en cada tarjeta de la lista, solo con `sectionField` (no con `classFields` ni `classBusiness`, que `tests/servicios-clases.test.ts:140` prohíbe ahí) (R4.3).
- **Base de datos:** `supabase/schema.sql`, bloque nuevo `-- 28-clases-servicios-talleres: inicio` … `fin`, al final del archivo, después de `-- 24-tarjeta-lealtad: fin`. Así queda después del `revoke all on public.businesses, public.services, ...` (`schema.sql:488`) y correr el archivo completo no borra su grant:
  ```sql
  -- Sección de cada actividad: vacía (cuenta como Clase), clase, servicio o taller. Sin valor por defecto.
  alter table public.services add column if not exists activity_type text;
  -- check con nombre, agregado solo si no existe (mismo patrón que services_whatsapp_check).
  -- Un check deja pasar null, así que las filas vacías siguen siendo válidas.
  --   services_activity_type_check: check (activity_type in ('clase', 'servicio', 'taller'))
  grant update (activity_type) on public.services to authenticated;

  -- Interruptor por negocio. Lo fija Balam Logic (Table Editor › businesses), como commits_payment.
  -- authenticated no tiene ningún grant de update en businesses, así que el dueño no lo cambia.
  alter table public.businesses add column if not exists activity_sections boolean not null default false;
  ```
  - En vivo, migración `clases_servicios_talleres_28` con el conector, con el sí de Adonay, **antes** de subir el código a la vista previa (R6.5). Antes y después se cuenta: filas de `services` con `activity_type` no vacío (debe ser 0) y negocios con `activity_sections` en `true` (debe ser 0).
  - Prueba en `supabase/pruebas/28-clases-servicios-talleres.sql` (negocios `demo-prueba-28-*`, se revierte al final), con el formato de `24-tarjeta-lealtad.sql`. Casos: una alta sin el dato queda vacía, un negocio nuevo queda en `false`, valor inválido (23514), admin cambia lo suyo, anon no cambia nada, admin de otro negocio no cambia nada (0 filas), Recepción del mismo negocio no cambia nada (0 filas, R6.1), admin del propio negocio no puede cambiar `activity_sections` (42501).
  - Prender en Cami (R5.1, R6.4), con otro sí de Adonay, ya con la vista previa lista:
    ```sql
    do $$ declare n int; begin
      update public.businesses set activity_sections = true where slug = 'cami-interlomas';
      get diagnostics n = row_count;
      if n <> 1 then raise exception 'se esperaba 1 fila y fueron %', n; end if;
    end $$;
    -- Para deshacer: update public.businesses set activity_sections = false where slug = 'cami-interlomas';
    ```
- **Worker:** sin cambios.

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1, R1.2, R1.3 | Columnas sin default / con false; check con nombre | `tests/secciones-base.test.ts` (lee el bloque: sin `default` en `activity_type`, `default false` en `activity_sections`, va después del `revoke`) + prueba SQL |
| R1.4 | `mapBusiness`, `mapService`, `toActivityType`, `sectionsOn` | `tests/secciones.test.ts` + `tests/secciones-pantallas.test.ts` (las dos líneas de `dataService.ts`) |
| R2.1, R2.3 | `countByType`, `typeCountLabel`; elemento apagado con 0 | `tests/secciones.test.ts` (también una actividad de una sucursal oculta, que no cuenta; actividades vacías cuentan como clase) + `tests/secciones-pantallas.test.ts` |
| R2.2, R2.6 | Enlaces armados con `ACTIVITY_TYPES`; botón grande sin cambio | `tests/secciones-pantallas.test.ts` (lee el código de Home) |
| R2.4 | `sectionsOn` decide la lectura | `tests/secciones.test.ts` (`sectionsOn`: false sin el interruptor, con Básica, con tours; true solo con los tres) + `tests/secciones-pantallas.test.ts` |
| R2.5 | `sectionServices` empieza en `null` y solo se llena si la lectura sale bien | `tests/secciones-pantallas.test.ts` (estado inicial `null`, el `catch` no lo llena, la sección se pinta solo con `!== null`) |
| R3.1 | `typesAt`, `servicesForTab`, pestañas `disabled` | `tests/secciones.test.ts` + `tests/secciones-pantallas.test.ts` |
| R3.2, R3.3 | `activeTab` con `pickTab` en cada render | `tests/secciones.test.ts` (tipo válido, desconocido, sin actividades, ninguno, nada disponible; pestaña tocada sin actividades en la sucursal nueva) + `tests/secciones-pantallas.test.ts` |
| R3.4 | `pickedByType` y `typeTab`; `selectedServices` no se toca | `tests/secciones.test.ts` + `tests/secciones-pantallas.test.ts` |
| R3.5 | `chosenNote` y `removedNote` en los dos avisos, solo con `sections` | `tests/secciones.test.ts` (textos exactos, una y varias actividades, vacío) + `tests/secciones-pantallas.test.ts` |
| R3.6 | `typeTitle(activeTab)` | `tests/secciones.test.ts` + `tests/secciones-pantallas.test.ts` (título con y sin secciones) |
| R3.7 | `button` con `aria-pressed` | `tests/secciones-pantallas.test.ts` |
| R3.8 | Reagendar empieza en 'time'; los otros pasos sin cambio | `tests/secciones-pantallas.test.ts` + pruebas actuales |
| R4.1–R4.3 | Campo "Sección" solo con `sectionField`, `activityType` en `newService` solo con `sectionField`, `serviceBody` con `sectionField`, chip | `tests/secciones.test.ts` (`serviceBody`: con `true`, `null` da 'clase', 'servicio' y 'taller' se conservan, uno desconocido da 'clase'; con `false` y un servicio con `activityType: 'servicio'`, `deepEqual` contra un objeto literal escrito en la prueba con las llaves de hoy (`title`, `price`, `duration_minutes`, `description`, `location_id`, y las de clase si el segundo argumento es `true`), sin `activity_type`) + `tests/secciones-pantallas.test.ts` (el botón de alta sigue con `setEditingService({})`; `activityType` entra a `newService` solo con `sectionField`) + `tests/servicios-clases.test.ts` actualizado |
| R4.4 | Inicio y Reservar leen la tabla cada vez que se abren | después del merge, con el primer cambio de Violeta (no se guarda nada en Cami antes) |
| R5.1 | `update` de arriba con el conector | 1 fila, anotado en el PR |
| R6.1, R6.2 | Solo el grant de columna en `services`; ninguno en `businesses`; RLS sin cambio | prueba SQL + `tests/secciones-base.test.ts` (sin `create policy`, `function` ni `grant ... on public.businesses` en el bloque) |
| R6.3 | `parseTypeParam` y enlaces con la lista fija | `tests/secciones.test.ts` (`<script>`, `CLASE`, `clase `, vacío, `null`) |
| R6.4–R6.6 | Bloque que se revierte, orden de aplicación, conteos, asesores | anotado en el PR |

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Que otro negocio o demo cambie | Nosotros | Columnas vacías y en `false`; `sectionsOn` exige el interruptor; con `false` cada pantalla sigue su camino de hoy y no hace consultas nuevas | R1.1, R1.3, R2.4, R4.2 |
| El dueño de otro negocio prende las secciones | Cualquier admin | `authenticated` no tiene grant de `update` en `businesses` | R1.3, R6.2 |
| Cambiar la sección de actividades de otro negocio | Admin de otro negocio o alguien con la llave pública | `services_update` ya exige `can_manage_business(business_id)`; el grant es solo de columna | R6.1, R6.2 |
| Recepción o Maestro cambian la sección por la API | Un acceso del mismo negocio | `can_manage_business` solo deja a Dueño y Gerencia; probado con un acceso Recepción (0 filas) | R6.1 |
| Guardar un tipo inventado que rompa la pantalla | Cualquiera que llame a la API directo | Check en la base; la app además trata lo desconocido como Clase | R1.2, R1.4 |
| Meter texto en la página con `?tipo=` | Quien comparta un enlace armado | Se compara con la lista fija; nunca se pinta ni se usa lo que llegó | R6.3 |
| Prender las secciones en otro negocio por error | Nosotros | `update` por slug, se revierte si no es 1 fila | R6.4 |
| Código que manda `activity_type` sin la columna | Nosotros, al publicar en desorden | Las columnas se aplican antes de la vista previa y del merge; además solo se manda con el interruptor prendido | R6.5 |

## Fuera de alcance

Lo dice `requirements.md`.
