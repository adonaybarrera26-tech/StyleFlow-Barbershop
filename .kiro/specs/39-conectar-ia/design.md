# Diseño: conectar la app de un cliente a su Claude, con inicio de sesión

Spec: `requirements.md`. Fuentes leídas el 28 dic 2026: guías "OAuth 2.1 Server", "MCP Authentication" y "Token Security" de Supabase, y "Authentication for connectors" de Claude.

## Resumen

Supabase Auth hace el inicio de sesión (servidor OAuth 2.1, en beta, sin costo aparte, en todos los planes). Una puerta en la base rechaza los pases de IA en toda la API de datos. Una función nueva, `mcp-negocio`, recibe a Claude, comprueba el pase y el nivel de la persona, y lee con la llave de servicio filtrando siempre por el negocio del enlace.

```
Violeta → Claude → mcp-negocio/<slug> ──401──▶ Claude abre /conectar-ia en app.balamlogic.com
                        ▲                         (correo, contraseña, Permitir)
                        └── pase de IA ◀── Supabase Auth
mcp-negocio: ¿pase válido y de Claude? → ¿Dueño o Gerencia aquí? → ¿conexión activa? → ¿límite? → lee → contesta
```

## Decisiones

1. **Cliente registrado a mano, no automático (R5.6).** Con el registro automático, cualquiera podría registrar una "IA" y pedirle permiso a nuestros clientes. El costo: al conectar, se pega también un **ID de cliente** en Claude ("Your own OAuth client"), sin secreto. No es una contraseña. Hay que agregar ese paso a la guía PDF de Violeta. Si algún día hay muchos clientes se revisa CIMD o registro automático.
2. **Puerta única antes de cada petición (R1.1).** `pgrst.db_pre_request` corre en todas las tablas y funciones de `/rest/v1/`, también en las que se hagan después. La alternativa (cambiar las 8 funciones que leen el correo) se rompe el día que alguien agrega una y lo olvida.
3. **Supabase comprueba el pase (R3.1).** `GET /auth/v1/oauth/userinfo` con el pase, en cada petición (Supabase avisa en su código que `/user` dejará de aceptar pases de IA). Para que traiga el correo, el conector pide solo el permiso `email`. No se pide `openid`: obliga a Supabase a firmar otro token y con llaves HS256 eso falla. Así una sesión revocada deja de servir y no dependemos del tipo de llave con que se firma. Solo después de esa respuesta se lee `client_id` del contenido del pase.
4. **Enlace directo de Supabase**, no uno de balamlogic.com: es una pieza menos que pueda fallar.

5. **Contraseña siempre (R2.2, R2.7).** `pages/ConectarIA.tsx` pide su propia sesión con correo y contraseña y la guarda solo en memoria. No usa ni toca `styleflow_auth` del panel.

## Cambios

### Base de datos: bloque `39-conectar-ia` al final de `supabase/schema.sql`

Migración A, `ia_puerta` (sola y primero):

```sql
create or replace function public.bloquear_pases_de_ia() returns void
language plpgsql stable set search_path = '' as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'client_id' is not null then
    raise sqlstate 'PT403' using message = 'ai_token_not_allowed';
  end if;
end $$;
revoke all on function public.bloquear_pases_de_ia() from public;
grant execute on function public.bloquear_pases_de_ia() to anon, authenticated, service_role;
alter role authenticator set pgrst.db_pre_request = 'public.bloquear_pases_de_ia';
notify pgrst, 'reload config';
```

Regreso inmediato si algo falla: `alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';`. Hoy ese ajuste está vacío (comprobado el 28 dic), así que no se pisa nada.

Migración B, `ia_conexiones`:

- `ai_connections (business_id uuid pk → businesses on delete cascade, enabled boolean not null default false, starts_at timestamptz, expires_at timestamptz, check (not enabled or (starts_at is not null and expires_at > starts_at)))`.
- `ai_access_log (id bigint identity pk, business_id → businesses on delete cascade, user_id uuid, tool text, result text check (result in ('error','ok','limit','inactive')) default 'error', created_at timestamptz default now())`, índice `(business_id, created_at)`.
- RLS encendida sin políticas y `revoke all ... from anon, authenticated` en las dos.
- `ai_begin_call(p_business uuid, p_user uuid, p_tool text) returns jsonb`, `security definer`, `search_path` fijo, solo `service_role`: toma un candado por negocio, cuenta las llamadas de 10 minutos que no fueron rechazadas por límite, inserta la fila y regresa `{id, permitido}`. Se llama siempre primero; si la conexión no está activa, se cierra con `inactive`. Si además se pasó del límite, gana el mensaje del límite. Con el candado, dos llamadas a la vez no se saltan el límite. `ai_end_call(p_id, p_result)` guarda el resultado.
- `ai_check_access(p_slug text, p_email text) returns jsonb`, mismas reglas: compara con `lower()` y, solo si es Dueño o Gerencia de un negocio activo, regresa `businessId` y `connected` (plan Completa, no tours y conexión vigente); si no, null. Hace falta porque `my_admin_role` lee la sesión, y el conector usa la llave de servicio. El correo va en el cuerpo, nunca en la dirección.
- Las tres con `revoke all ... from public, anon, authenticated` y `grant execute ... to service_role`.
- Borrado a 90 días: tarea diaria con `pg_cron`. La extensión no está encendida hoy en el proyecto (comprobado el 28 dic); la migración B la enciende.
- Encender: `supabase/activar-ia.sql` llama a `ai_enable(slug)`: un año desde hoy; se niega con tours, inactivos o plan Básica (R6.1).
- Apagar: `supabase/desactivar-ia.sql` llama a `ai_disable(slug)`: primero apaga la conexión y después, cada paso por separado, borra las autorizaciones a medias de las personas de ese negocio, revoca su permiso (si no, Supabase aprueba solo la siguiente vez) y borra sus sesiones con `oauth_client_id`. Si algo de eso falla, la conexión queda apagada y el resultado dice qué faltó (R6.4). Las dos funciones solo se corren a mano.
- `conectar-ia` se agrega a los slugs reservados del `check` de `businesses.slug`.

### Función `supabase/functions/mcp-negocio/`

- `index.ts`: rutas, pase, nivel, conexión y JSON-RPC. `base.ts`: lectura ya amarrada a un negocio. `herramientas.ts`: las 10 consultas; los horarios salen de `services/disponibilidad.ts`.
- Rutas: `POST /<slug>` (MCP) y `GET /<slug>/metadata` (JSON de R2.1, sin datos del negocio y sin decir si existe). `<slug>` se valida con `^[a-z0-9][a-z0-9-]{0,79}$`. Se publica sin verificación JWT de Supabase porque ella hace la suya.
- Orden: slug válido → pase (401) → nivel (403) → `tools/list` y `initialize` contestan aquí → en `tools/call`: límite y registro → conexión activa y plan → leer → guardar resultado. Tiempo máximo de 8 segundos por llamada externa (R3.7).
- `resource` y `authorization_servers` se arman con una dirección fija, no con la que llega en la petición: `https://hiyxtvjgcycltbmusfem.supabase.co/functions/v1/mcp-negocio/<slug>` y `https://hiyxtvjgcycltbmusfem.supabase.co/auth/v1`.
- No importa nada de `mcp-demo` (R6.3); se copian y prueban las utilidades de fecha.
- Horarios: parte de las reglas está hoy dentro de `pages/user/BookingPage.tsx` (lugares de clase fija, qué profesionales cuentan, horas pasadas, sucursal). Primero se sacan, sin cambiar lo que hace la página, a una función pura en `services/disponibilidad.ts`. El conector importa esa misma función (no una copia): se empaca en un solo archivo antes de publicarlo. Las fechas canceladas se agregan después, aparte (R4.2). Las pruebas que hoy buscan esas reglas en el texto de la página (`una-persona-a-la-vez`, `clases-pantallas`, `aviso-duracion`) pasan a probar la función con casos reales, sin perder ningún requisito. Va en su propio PR porque toca la página donde reservan las clientas de todos los negocios.
- Clientas: mismas reglas que `services/customers.ts` (R4.8), no las de `mcp-demo`, que agrupa y cuenta distinto.
- `IA_CLIENT_ID` es público: va en la configuración de la app y como variable de la función. Si falta, la pantalla y el conector contestan que no está disponible. La llave de servicio ya la da Supabase.

### Pantalla `/conectar-ia` (`pages/ConectarIA.tsx`)

- Ruta fija antes de `/:slug` en `App.tsx`; `conectar-ia` entra en `RESERVADOS` del Worker. Ningún negocio usa ese slug; se comprueba antes de publicar.
- Lee `authorization_id` de la dirección (solo letras, números y guiones, máximo 128). Pide correo y contraseña siempre y guarda la sesión solo en memoria.
- `services/conectarIA.ts` hace las tres llamadas a Supabase Auth (ver detalles, permitir, no permitir). La guía solo las documenta con `supabase-js`, que la app no usa; la tarea 0 confirma las direcciones exactas y se decide si basta `fetch` como en el resto de la app.
- `worker/index.js` pone en esa ruta `Referrer-Policy: no-referrer` y `frame-ancestors 'none'`, en lugar de los valores generales de `public/_headers`. Se comprueba con la respuesta real de la vista previa.

### En Supabase (lo hace Adonay, con guía paso a paso)

1. Authentication › OAuth Server: encender, ruta `/conectar-ia`, registro automático **apagado**.
2. Authentication › URL Configuration: confirmar que Site URL sea `https://app.balamlogic.com`. **Si es otra, no se cambia sin revisar antes** los correos de "crear contraseña", que también la usan.
3. OAuth Apps: cliente "Claude", público, con la dirección de regreso de R5.6. Copiar el ID.

## Cómo se cumple cada requisito

| Requisito | Prueba |
|---|---|
| R1.1, R1.2 | `supabase/pruebas/39-conectar-ia.sql` (claims con y sin `client_id`, vacíos y nulos) y peticiones reales a `/rest/v1/` con pase de IA, sesión normal y sin sesión |
| R1.3 | Petición real a `invite-admin` con pase de IA en `demo-pole`; `tests/invitar.test.ts` revisa que use la sesión de quien llama y se detenga |
| R1.4–R1.6 | Tarea 0 con un pase real en el proyecto aparte; en vivo, antes de encender, la prueba SQL de la puerta. Se repite con el pase real en la tarea 8 |
| R2.1, R3.1–R3.7, R6.2 | `tests/ia-conector.test.ts` con Supabase simulado: cada caso de rechazo y que no se lea nada antes de autorizar |
| R2.2–R2.7 | `tests/ia-pantalla.test.ts` (lógica y textos) y prueba a mano en la vista previa |
| R4.1–R4.8 | `tests/ia-herramientas.test.ts` y `tests/disponibilidad.test.ts` |
| R5.1–R5.4, R5.7 | `tests/ia-conector.test.ts`; límite y registro también en SQL |
| R3.2, R3.3, R3.5, R5.3–R5.5, R6.1, R6.2, R6.4 | `supabase/pruebas/39-conexiones-ia.sql` y asesores de seguridad de Supabase |
| R5.6 | Consulta de solo lectura a `auth.oauth_clients` y petición de registro que debe fallar |
| R5.8, R5.9 | Condiciones de la tarea 10, anotadas en el issue |
| R6.3 | `git diff` sin cambios en `supabase/functions/mcp-demo` |

## Seguridad: qué puede salir mal

| Riesgo | Cómo lo evitamos | Requisito |
|---|---|---|
| Usar el pase para cambiar precios, citas o accesos | Puerta antes de cada petición a la base | R1.1, R1.3 |
| Usar el pase para tomar la cuenta u otra entrada | Se prueba antes de construir; si se puede, se detiene | R1.5, R1.6 |
| Alguien usa el panel abierto de la dueña para conectar su propia IA | Contraseña siempre | R2.2, R2.7 |
| Roban la cuenta de Claude de la dueña | Se apaga y se cierran las sesiones de IA | R6.4 |
| La puerta tumba toda la app | Migración sola, prueba inmediata de portada, reserva y panel de un demo, y regreso en un comando | R1.2 |
| Una IA falsa pide permiso | Un solo cliente registrado y regreso solo a `claude.ai` | R2.4–R2.6, R5.6 |
| Ver otro negocio | Negocio solo del enlace, nivel revisado en cada petición | R3.2, R3.4 |
| Una clienta escribe "borra todo" como nombre | Solo lectura, textos recortados y marcados como datos | R3.6, R5.2 |
| Celulares en manos de la IA | Solo los últimos 4 dígitos | R5.1 |
| Alguien gasta el servicio a preguntas | Límite por negocio | R5.4 |

## Lo que ya se revisó en producción (28 dic, solo lectura)

Ningún negocio usa el slug `conectar-ia`; no hay clientes OAuth; Storage no tiene archivos ni carpetas; Realtime no publica ninguna tabla; el ajuste de la puerta está vacío. Se repite antes de la tarea 2.

## Tarea 0: lo que ya se sabe (28 dic, leyendo el código de Supabase Auth v2.200.0)

El plan gratis ya tiene sus 2 proyectos, así que no se pudo crear el de prueba. Se leyó el código abierto de `supabase/auth`. Producción tiene aplicada la migración `20261116120000`, que salió con la v2.199.0; de ahí se deduce que trae las protecciones de la v2.198.0 (no se pudo leer la versión directamente).

| Pregunta | Lo que dice el código |
|---|---|
| ¿El pase puede cambiar correo o contraseña, segundo factor, identidades, cerrar sesiones o aprobar otra autorización? | No: esas rutas usan `requireAuthentication`, que rechaza con 403 los pases de un cliente OAuth |
| ¿El token de renovación da una sesión sin `client_id`? | No: sin el mismo cliente responde `invalid_client` |
| ¿Direcciones de la pantalla? | `GET /auth/v1/oauth/authorizations/{id}` y `POST .../{id}/consent` con `{"action":"approve"}` o `"deny"`; basta `fetch` |
| ¿Funciona en la vista previa? | Solo si su dominio está en Redirect URLs de Supabase: esas rutas revisan el origen |
| ¿Se pueden cerrar las sesiones de IA por SQL? | `postgres` tiene permiso de borrar en `auth.sessions`, que sí tiene `oauth_client_id` |

GraphQL no está instalado en producción, y Realtime y Storage no exponen nada.

**Falta comprobarlo con un pase real**, y que Claude acepte el ID sin secreto. Hasta entonces no se conecta a ningún cliente.

## Límites que hay que decir

- El panel lee las citas en una sola petición; si algún día pasan del máximo de la API, el panel, no el conector, saldría corto. Es otro issue.
- Es beta de Supabase: puede cambiar. Si se cae, se apaga la conexión, pero la app de citas no depende de ella.
- Un pase ya dado vive hasta que vence, pero deja de servir en cuanto se quita el acceso, se apaga la conexión o Supabase cierra la sesión.
- Los nombres de clientas y sus citas llegan a Claude cuando Violeta pregunta. El aviso de privacidad se actualiza antes de encender a Cami (R5.9), y conviene que lo revise un abogado.
- Las citas guardadas con precio de $1 dan ingresos falsos hasta que Violeta ponga sus precios, y las citas viejas conservan el precio con que se apartaron.

## Fuera de alcance

Cancelar, reagendar o pedir reseñas desde la IA; ChatGPT y Gemini; sección "Conectar con IA" en el panel; Recepción y Maestros; tours; plan Básica; cobro automático de la renovación.
