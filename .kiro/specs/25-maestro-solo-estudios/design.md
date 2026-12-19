# Diseño: el nivel Maestro, solo en negocios de clases

Spec: `requirements.md` de esta carpeta.

## Resumen

La única forma de dar el nivel Maestro es la función `add_business_admin`: `anon` y `authenticated` no tienen ningún permiso sobre la tabla `admins`, y `set_business_admin_role` ya rechaza `teacher`. Se le agrega una revisión: si el nivel es Maestro y el negocio no es estudio, responde `invalid_role`. No cambian las pantallas ni las funciones de Supabase (`invite-admin` ya conoce ese error).

## Cambios

- **Base de datos:** `supabase/schema.sql`, sección 18, dentro de `add_business_admin`, justo después de revisar `can_grant_role`:

  ```sql
  -- El Maestro es solo de los negocios de clases (spec #25; el panel usa isClassBusiness)
  if p_role = 'teacher' and not exists (
    select 1 from public.businesses where id = p_business and category = 'estudio'
  ) then
    raise exception 'invalid_role';
  end if;
  ```

- **Textos que dejan de ser ciertos:** `README.md` (línea 18) y `services/classes.ts` (línea 4) dicen que la base todavía no distingue giros. El comentario de la sección 18 de `schema.sql` debe aclarar que el Maestro es solo de los estudios.
- **Pantallas, Worker y `invite-admin`:** nada.

## En qué nos apartamos del issue

El issue pide que **`can_grant_role` y `add_business_admin`** rechacen el nivel Maestro fuera de los estudios. Solo lo hará `add_business_admin`, y el resultado es el mismo: nadie puede darlo. `can_grant_role` no se toca porque también decide a quién se puede **ver y quitar** (`list_business_admins` y `remove_business_admin`). Si ahí se quitara el Maestro fuera de los estudios, un Maestro de un negocio que cambió de giro quedaría escondido y sin forma de quitarlo (R3.1). Por eso la revisión va solo donde se agrega. Adonay lo aprueba junto con esta spec y queda anotado en el PR.

## Por qué `invalid_role` y no un error nuevo

`invite-admin` y el panel ya lo conocen. Un código nuevo obligaría a publicar otra vez `invite-admin` para un caso que el panel nunca ofrece.

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1 | Revisión nueva, después de `can_grant_role` y antes de tocar `professionals` y `admins` | SQL: Dueño, Gerencia y Recepción de una barbería de prueba, con ficha nueva y con una que ya existe. `tests/accesos-base.test.ts`: la revisión completa (`p_role = 'teacher' and not exists … category = 'estudio' … invalid_role`) está en la última definición de la función y va antes del primer `insert` |
| R1.2 | `raise exception` deshace todo; `invite-admin` crea la cuenta y manda el correo solo si el paso anterior salió bien | SQL: los conteos de accesos y fichas no cambian. `tests/invitar.test.ts`: se ejecuta `invite-admin` con `Deno` y `fetch` simulados; responde 400 `invalid_role` y solo hace la llamada a `add_business_admin` |
| R1.3 | La revisión solo mira `p_role = 'teacher'` | SQL: en la barbería, Dueño da Dueño, Gerencia y Recepción; Gerencia da Recepción, y con Dueño o Gerencia recibe `forbidden`; Recepción recibe `forbidden` con los tres |
| R2.1 | `category = 'estudio'` pasa | SQL: los tres niveles dan Maestro en un estudio Completa y en uno Básica, con ficha nueva y con una que ya existe |
| R2.2 | El resto de la función no cambia | SQL: un caso por cada error |
| R3.1 | `can_grant_role`, `list_business_admins` y `remove_business_admin` no cambian | SQL: un estudio de prueba con Maestro pasa a `barberia`; Dueño y Gerencia lo ven y lo quitan |
| R4.1 | `forbidden` se revisa antes que el giro | SQL: sin sesión, Maestro y Dueño de otro negocio, en estudio y en barbería |
| R4.2 | `create or replace` conserva dueño y permisos; el bloque de `revoke` y `grant` no cambia | SQL: permisos y `search_path` de la función. Asesores de seguridad de Supabase |
| R4.3 | Solo cambia la función | La migración solo trae el `create or replace`. Huella del contenido de `admins`, `professionals` y `businesses` (`md5` de todas sus filas) justo antes y justo después; si cambia, se revisa si fue un cliente usando su panel |

## Cómo se aplica

1. **Antes, sin tocar producción:** `npm run checar` y la prueba SQL completa en un Postgres local, las dos en verde. El SQL para deshacer, listo: es la función de `schema.sql` en `main`.
2. **Revisar la base en vivo:** la función debe seguir igual a la del repo (`md5` de su definición: `4abce27a515859f94e300b5956fcc843`, comprobado el 19/12/2026). **Si no coincide, no se aplica** y se averigua por qué.
3. **Migración `maestro_solo_estudios_25`** con el conector de Supabase, con el sí de Adonay. Se puede aplicar antes del merge: el panel publicado ya no ofrece Maestro fuera de los estudios.
4. **Prueba SQL en Supabase** (`supabase/pruebas/25-maestro-solo-estudios.sql`). Crea sus propios negocios (`demo-prueba-25-*`) y al final revierte todo. **Si falla un caso, se deshace en ese momento.**
5. **Asesores de seguridad**, sin alertas nuevas.

**Para deshacer:** volver a crear la función con su versión anterior. Conserva los permisos y regresa a la misma huella (comprobado en local).

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Crear una ficha de Equipo en un negocio que no es de clases | Recepción o Gerencia, llamando directo a la API | Revisión en la base de datos | R1.1 |
| Que un estudio no pueda dar acceso a sus maestros | Un error en la revisión | Pruebas con los tres niveles antes y después de aplicar | R2.1 |
| Un Maestro que nadie puede ver ni quitar | Un negocio que cambia de giro | La revisión va solo al agregar | R3.1 |
| Perder o abrir permisos de la función | `create or replace` mal hecho | Misma firma y prueba de permisos | R4.2 |

## Fuera de alcance

- Quitar Maestros cuando un negocio cambia de giro: hoy no hay ninguno, y el giro solo lo cambia Balam Logic.
- Exigir plan Completa para dar el nivel Maestro.
- Cambiar textos o pantallas del panel.
