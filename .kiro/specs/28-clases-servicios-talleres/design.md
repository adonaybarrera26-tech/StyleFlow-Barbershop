# Diseño: Clases, Servicios y Talleres

Spec: `requirements.md` de esta carpeta.

## Resumen

Una columna nueva `services.activity_type` ('clase' | 'servicio' | 'taller', por defecto 'clase'). La lógica vive en un archivo nuevo sin dependencias de pantalla (`services/activityTypes.ts`), así se prueba con `node:test`. El inicio pinta un botón por tipo que lleva a `/booking?tipo=<tipo>`; Reservar filtra la lista con pestañas y conserva lo elegido; el panel agrega el campo "Sección".

## Cambios

- **Lógica:** `services/activityTypes.ts` (nuevo)
  - `ACTIVITY_TYPES = ['clase', 'servicio', 'taller'] as const`, `type ActivityType`.
  - `toActivityType(value: unknown): ActivityType`: 'clase' si no es uno de los tres (R1.3, R6.3).
  - `parseTypeParam(value: string | null): ActivityType | null`: solo uno de los tres, si no `null` (R6.3).
  - `typesWithActivities(services): ActivityType[]`: tipos con al menos una actividad, en orden fijo (R2.1, R3.1).
  - `usesActivitySections(category, plan, tours, services): boolean`: negocio de clases, Completa, no tours y 2 o más tipos (R2.1, R2.3).
  - `typeCountLabel(type, n)`: "1 clase", "11 clases", "1 servicio", "2 talleres" (R2.1).
  - `typeTitle(type)`: "Elige tus clases" / "Elige tus servicios" / "Elige tus talleres" (R3.4).
  - `typeName(type)`: "Clase", "Servicio", "Taller" (R4.1, R4.3); `typeTab(type, picked)`: "Clases", "Clases · 1" (R3.3).
  - `startType(param, available)`: el de la dirección si está disponible, si no el primero (R3.2).
- **Tipos:** `types.ts`: `Service.activityType?: ActivityType`.
- **Datos:** `services/dataService.ts`: `mapService` lee `row.activity_type` con `toActivityType` (R1.3).
- **Formulario:** `services/serviceForm.ts`: `serviceBody(service, classFields, sectionField)` agrega `activity_type` solo con `sectionField` (R4.2). El tercer argumento es nuevo; las llamadas actuales pasan `false` fuera de los estudios.
- **Pantallas:**
  - `pages/Home.tsx`: con agenda, lee las actividades también (hoy solo en Básica). Si `usesActivitySections`, pinta la sección "¿Qué buscas?" con un `Link` por tipo a `path('/booking?tipo=' + tipo)`, donde `tipo` sale de `ACTIVITY_TYPES`, nunca de la dirección (R2.1, R2.2, R6.3). Si la lectura falla, no pinta nada (R2.4).
  - `pages/user/BookingPage.tsx`: lee `?tipo=` con `useSearchParams` y `parseTypeParam`; guarda la pestaña en estado. `visibleServices` se filtra además por pestaña solo si hay secciones en la sucursal elegida (R3.1). `selectedServices` no se toca al cambiar de pestaña (R3.3). Reagendar no pasa por este paso (R3.5).
  - `pages/admin/AdminDashboard.tsx`: `sectionField = hasAgenda && !tours && classBusiness`. Campo `<select id="servicio-seccion">` con etiqueta "Sección" (R4.1); nuevo servicio con `activityType: 'clase'`; chip en cada tarjeta de la lista (R4.3).
- **Base de datos:** `supabase/schema.sql`, bloque nuevo `-- 28-clases-servicios-talleres: inicio` … `fin`:
  ```sql
  alter table public.services add column if not exists activity_type text not null default 'clase';
  -- check con nombre, agregado solo si no existe (mismo patrón que services_whatsapp_check)
  services_activity_type_check: check (activity_type in ('clase', 'servicio', 'taller'))
  grant update (activity_type) on public.services to authenticated;
  ```
  Migración en vivo `clases_servicios_talleres_28` con el conector, con el sí de Adonay. Prueba en `supabase/pruebas/28-clases-servicios-talleres.sql` (negocios `demo-prueba-28-*`, se revierte al final), con el mismo formato que `24-tarjeta-lealtad.sql`.
- **Worker:** sin cambios.

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1 | Columna con default y not null | `tests/secciones-base.test.ts` (lee el bloque) + prueba SQL |
| R1.2 | Check `services_activity_type_check` | prueba SQL (23514) + `tests/secciones-base.test.ts` |
| R1.3 | `toActivityType` en `mapService` | `tests/secciones.test.ts` |
| R2.1, R2.3 | `usesActivitySections`, `typesWithActivities`, `typeCountLabel` | `tests/secciones.test.ts` |
| R2.2, R2.5 | Enlaces del inicio a `/booking?tipo=`; botón grande sin cambio | `tests/secciones-pantallas.test.ts` (lee el código de Home) |
| R2.4 | `catch` deja la lista vacía y la sección no se pinta | `tests/secciones-pantallas.test.ts` |
| R3.1, R3.2 | Filtro por pestaña y `startType` | `tests/secciones.test.ts` |
| R3.3 | `selectedServices` independiente; `typeTab` con cuenta | `tests/secciones.test.ts` |
| R3.4 | `typeTitle` | `tests/secciones.test.ts` |
| R3.5 | Reagendar empieza en 'time'; sin cambios en los otros pasos | `tests/secciones-pantallas.test.ts` + pruebas actuales |
| R4.1–R4.3 | Campo "Sección", `serviceBody` con `sectionField`, chip | `tests/secciones.test.ts` (serviceBody) + `tests/secciones-pantallas.test.ts` |
| R4.4 | Inicio y Reservar leen la tabla cada vez | revisión en la vista previa |
| R5.1 | `update` con el conector | `returning` de 2 filas, anotado en el PR |
| R6.1, R6.2 | Solo el grant de columna; RLS sin cambio | prueba SQL (anon y admin de otro negocio) + `tests/secciones-base.test.ts` (sin `create policy` ni `function` en el bloque) |
| R6.3 | `parseTypeParam` y enlaces armados con la lista fija | `tests/secciones.test.ts` (valores raros: `<script>`, `CLASE`, vacío) |
| R6.4, R6.5 | Conector de Supabase y asesores | anotado en el PR |

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Cambiar la sección de actividades de otro negocio | Admin de otro negocio o alguien con la llave pública | `services_update` ya exige `is_business_admin(business_id)`; el grant es solo de columna | R6.1, R6.2 |
| Guardar un tipo inventado que rompa la pantalla | Cualquiera que llame a la API directo | Check en la base; la app además trata lo desconocido como Clase | R1.2, R1.3 |
| Meter texto en la página con `?tipo=` | Quien comparta un enlace armado | Se compara con la lista fija; nunca se pinta ni se usa lo que llegó | R6.3 |
| Cambiar por error datos de otro negocio al clasificar Cami | Nosotros | Un solo `update` con `business_id` e `id`, `returning` de 2 filas | R6.4 |
| Que barberías vean campos de clases | Nosotros | `sectionField` y `usesActivitySections` piden negocio de clases | R2.3, R4.2 |

## Fuera de alcance

Lo dice `requirements.md`.
