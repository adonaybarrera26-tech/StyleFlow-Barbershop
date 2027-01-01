# StyleFlow Citas 📅

Tarjeta Link de citas en línea (antes web app) para negocios de servicios: barberías, spas, estéticas, dentistas, nutriólogos, consultorios y cualquier negocio que atienda con cita. En español (México) y con precios en pesos (MXN). Hecha con React, TypeScript y Vite.

La barbería que viene de ejemplo (`demo-barberia`) es solo la demo: el mismo código sirve para cualquier giro. Cada negocio tiene su propia dirección (`.../nombre-del-negocio`), sus servicios, su horario y su administrador, todo en **una sola base de datos**.

> Sin base de datos (modo demo) solo existe el negocio de ejemplo y los datos se guardan en el navegador de cada persona (LocalStorage).

## ✨ Qué incluye

- **Reserva en 3 pasos:** elegir servicios → elegir fecha y hora → confirmar
- **Varios negocios en una sola app:** cada uno en su dirección (`/<nombre-del-negocio>`), con su nombre, giro, WhatsApp, dirección, redes, etiquetas y promociones, y sin ver los datos de los demás
- **Giros listos:** barbería, spa, estética, dentista, nutriólogo, médico y "otro". Cada giro trae su propio look (colores, letra, formas y una ilustración en la portada), sus frases de la cinta superior y servicios de ejemplo al darlo de alta
- **Ticket de la cita:** al reservar, el cliente ve su ticket con un **folio de 4 letras** (ej. RDRY), "te esperamos mañana", y botones para agregarlo a su calendario (archivo .ics), guardarlo como imagen, confirmar por WhatsApp, **reagendar** y **cancelar**. El folio también aparece en el panel y en los avisos de Telegram
- **Mis reservas:** el cliente escribe su celular, ve sus próximas citas (con su folio) y desde ahí abre el ticket, las reagenda o las cancela (con botón para avisar al negocio por WhatsApp). Con Supabase no muestra nombres ni teléfonos de otras personas
- **Panel de administración por negocio:** citas, servicios, horarios y días de descanso. Cada administrador solo entra al panel de su negocio
- **Avisos por Telegram (opcional):** llega un mensaje con el nombre del negocio por cada cita nueva, cada cita reagendada y cada cancelación del cliente. Es gratis; los pasos están en la sección 8 de `supabase/schema.sql`. El token del bot se guarda en Supabase Vault, nunca en el código
- **Niveles de acceso al panel (una cadena):** cada nivel da acceso, desde *Configuración › Accesos* (o *Cuenta y accesos*), a los niveles de abajo, con el correo de la persona. **Dueño** (todo; agrega a cualquiera), **Gerencia** (la agenda y también servicios, precios, horarios, equipo y avisos; agrega Recepción, y en los estudios también Maestros), **Recepción** (atiende la agenda y los clientes: citas, recordatorios y reagendar; no cambia la configuración ni ve los ingresos del Resumen; en los estudios agrega Maestros) y, solo en los estudios de pole, yoga o baile, **Maestro** (ve solo su propia agenda y, en *Mi horario*, cambia su puesto, foto, horas y días de descanso; no agrega a nadie). Fuera de los estudios el panel no ofrece ni explica el nivel Maestro, la base de datos no deja darlo, y Recepción solo ve *Mi cuenta*. Cada Maestro está ligado a una ficha de Equipo, que se crea al darle acceso (con su nombre y disciplina) o se elige una que ya existe. A la persona le llega un correo para crear su propia contraseña. Máximo 30 accesos por negocio y nadie cambia ni quita el suyo, así que siempre queda un Dueño. Los permisos los hace cumplir la base de datos (no solo el panel). Requiere, una sola vez por proyecto de Supabase, publicar la función `supabase/functions/invite-admin` (sin verificación JWT; no necesita secretos) y haber corrido las secciones 17 y 18 de `supabase/schema.sql`. Lo que el panel esconde (ingresos del Resumen, total gastado por cliente) es solo de pantalla: las citas sí traen el precio porque Recepción lo necesita para cobrar. **Pendiente (fase 2):** que cada Maestro ponga sus propios servicios y precios, y que al reservar se filtre por maestro. El cupo ya se puede poner por clase (*Lugares por clase*, sección 19).
- **Conectar Telegram desde el panel:** en *Configuración › Avisos por Telegram* el dueño toca **Activar avisos de Telegram**, se abre el bot con un código de un solo uso (vale 15 minutos), toca *Iniciar* y listo; ahí mismo puede mandar un aviso de prueba, conectar otro Telegram o quitar uno. Requiere, una sola vez por proyecto de Supabase, publicar la función `supabase/functions/telegram-webhook` (sin verificación JWT) y seguir los pasos de la sección 8b de `supabase/schema.sql` (secreto del webhook y nombre del bot en Vault, y `set_telegram_webhook`). Mientras eso no esté hecho, la sección no aparece en el panel
- **Límite de citas por celular:** por defecto 3 citas próximas por número, para que nadie bloquee la agenda. Se cambia en el panel, en Configuración → Citas por cliente
- **CAPTCHA anti-bots (opcional):** frena las citas falsas hechas por scripts con Cloudflare Turnstile. Casi nadie ve la casilla; solo aparece si Cloudflare duda. Requiere, una sola vez por proyecto: crear el widget en Cloudflare, guardar su secreto como `TURNSTILE_SECRET_KEY` en Supabase (Edge Functions › Secrets), publicar la función `supabase/functions/reservar` (sin verificación JWT), poner la llave del sitio en `TURNSTILE_SITE_KEY` de `constants.ts` y, al final, cerrar la reserva directa con los pasos de la sección 13 de `supabase/schema.sql`. Con la llave del sitio vacía, la app reserva como siempre
- **Conectar con una IA (demo de MCP):** la función `supabase/functions/mcp-demo` es un servidor MCP que deja a Claude o ChatGPT consultar la agenda, las ventas, los clientes y los horarios libres de `demo-barberia`, y de ningún otro negocio (está fijo en el código). También puede cancelar y reagendar citas por folio (`cancelar_cita` y `reagendar_cita`) con las mismas funciones de la base que el panel (`cancel_booking_core` y `reschedule_booking_core`, sección 15 de `schema.sql`); van marcadas como acciones para que la IA pida permiso y mandan aviso de Telegram "desde la IA". Los teléfonos salen ocultos. Como la dirección es pública, solo se cambian las citas de ejemplo (folios IA01 a IA41), las de quien probó la demo salen como "Visitante" y hay un máximo de 10 cambios de horario cada 10 minutos. Se publica sin verificación JWT y en la IA se agrega como conector personalizado con la dirección `https://<proyecto>.supabase.co/functions/v1/mcp-demo`. Para que la demo tenga citas alrededor de hoy, correr `supabase/demo-mcp-citas.sql` en el SQL Editor: borra y vuelve a crear las citas de ejemplo (folios IA01 a IA41) sin mandar avisos de Telegram. La versión para clientes reales es la siguiente
- **Conectar con una IA (clientes reales, solo consulta):** la función `supabase/functions/mcp-negocio` deja que el Dueño o Gerencia de un negocio (plan Completa) le pregunte a su Claude por su agenda, clases, lugares libres, clientas e ingresos estimados. No puede cambiar nada. Si algún día cambia lo que la IA ve o puede hacer, primero se actualiza el aviso de privacidad de balamlogic.com, que hoy lo promete así. La persona pega en Claude el enlace `https://<proyecto>.supabase.co/functions/v1/mcp-negocio/<slug>` y el ID de `services/iaCliente.ts` (es público), y autoriza en `/conectar-ia` con su correo y contraseña del panel. Cada negocio se enciende por un año con `supabase/activar-ia.sql` y se apaga con `supabase/desactivar-ia.sql`. Requiere, una sola vez por proyecto: correr los bloques `39-conectar-ia` de `supabase/schema.sql`; en Supabase, encender Authentication › OAuth Server con la ruta `/conectar-ia` y el registro automático **apagado**; crear en OAuth Apps una app pública con regreso a `https://claude.ai/api/mcp/auth_callback`; guardar su ID en `services/iaCliente.ts`; correr `npm run mcp` y publicar los archivos de `dist-mcp` (entrada `index.js`) como `mcp-negocio` **sin verificación JWT** (la función revisa el pase en cada petición). El bloque de la puerta va siempre primero: sin él, el pase de la IA serviría para entrar a toda la base
- **Vista previa al compartir el enlace:** al mandar `app.balamlogic.com/<negocio>` por WhatsApp, Instagram o Facebook sale una tarjeta con el nombre, el logo y los colores de ese negocio (y Google lee su título y descripción). Lo hace el Worker de `worker/index.js`, que lee el negocio de Supabase y cambia las etiquetas de `index.html` (entre `<!--vista-previa-->` y `<!--/vista-previa-->`); si algo falla, la página sale normal. Las imágenes están en `public/og/<slug>.png`: para un negocio nuevo, o si cambia su nombre, logo o color, se corre `node scripts/generar-vista-previa.mjs --solo <slug>` (necesita Playwright y esbuild) y se sube la imagen. En la portada de cada negocio real (los `demo-...` no, porque sus direcciones son de ejemplo) también agrega los datos para Google (tipo de negocio, dirección, teléfono, redes y mapa) con lo que el negocio ya tiene en su ficha. Las pruebas son `node worker/probar.mjs`
- **Exportar a Excel e imprimir** la agenda del día o de todas las citas
- **Portada con botones de acción:** llamar, cómo llegar, Instagram, Facebook y TikTok, más etiquetas de detalles y promociones (lo que el negocio no capture, no se muestra)
- **4 looks listos** que se asignan solos según el giro: *barbería* (oro y negro, cartel de disco), *spa* (ciruela y rosa cuarzo), *clínica* (porcelana y azul agua) y *natural* (avena y verde hoja). Cada negocio puede poner su logo y el color de su marca (ver abajo)
- **Funciona bien en celular y en computadora**

## 🏪 Dar de alta un negocio nuevo

Con la base de datos activa (siguiente sección), cada negocio nuevo toma un minuto:

1. En Supabase, **Authentication → Users**, crea el usuario del administrador (correo y contraseña).
2. En el **SQL Editor** ejecuta (cambia los datos):

   ```sql
   select public.create_business(
     'sereno-spa',            -- dirección: minúsculas, números y guiones
     'Sereno Spa',            -- nombre
     'spa',                   -- giro: barberia, spa, estetica, dentista, nutriologo, medico u otro
     '5215512345678',         -- WhatsApp: 52 + 10 dígitos
     'duena@ejemplo.com',     -- correo del administrador (el del paso 1)
     'Av. Jardines 45, Col. Roma, CDMX'
   );
   ```

   Crea el negocio, su horario inicial, unos servicios de ejemplo del giro y su administrador. Ya queda en `.../sereno-spa`.
3. El administrador entra a `.../sereno-spa/admin`, cambia sus servicios y precios, y ajusta el horario. Ese administrador queda como **Dueño**: si necesita dar acceso a su gerente, a su recepción o (en un estudio) a sus maestros, lo hace él mismo en **Configuración → Accesos** (y la gerencia y la recepción dan acceso a los niveles de abajo), sin pasar por Balam Logic.
4. Contraseña: el administrador la cambia solo en **Configuración → Mi cuenta** (pide la actual). Si la olvida, usa **¿Olvidaste tu contraseña?** en el acceso y recibe un correo con un enlace. Para que ese correo llegue a cualquier persona hay que configurar en Supabase:
   - **Authentication → URL Configuration:** en *Site URL* la dirección de la app (por ejemplo `https://adonaybarrera26-tech.github.io/StyleFlow-Barbershop/`) y en *Redirect URLs* la misma con `**` al final.
   - **Authentication → Emails → SMTP Settings:** un servicio de correo propio (Resend, Brevo, etc.). Sin eso Supabase solo manda correos a los miembros de tu organización y con límite muy bajo.
4. Para lo demás (teléfono visible, frase de portada, Instagram, Facebook, TikTok, mapa, etiquetas y promociones), abre **Table Editor → businesses** y llena las columnas del negocio.
   - Reglas de reserva (opcionales, solo las cambia Balam Logic): `allow_reschedule` en `false` quita el botón "Reagendar" al cliente y la base lo rechaza (el negocio sí reagenda desde su panel); `commits_payment` en `true` avisa al cliente que apartar compromete el pago aunque cancele o no asista (la app no cobra: se acuerda por WhatsApp).

### Varias sucursales, clases con cupo y deslinde

Todo se configura desde el panel de administración del negocio (`.../<negocio>/admin`), sin tocar código:

- **Sucursales** (pestaña *Sucursales*): si el negocio tiene dos o más sucursales, el cliente elige una antes de reservar. Cada sucursal tiene su nombre, dirección y mapa, y puede tener su propio horario, días de descanso y lugares por horario; lo que se deja en blanco usa la configuración general. Las sucursales no se borran, se ocultan. Con una sola sucursal activa (o ninguno) el cliente reserva sin elegir.
- **Equipo** (pestaña *Equipo*): barberos, instructoras, doctores… Cada uno tiene su foto (se sube desde el celular y se achica sola), su puesto, la sucursal donde atiende (o todas) y, si hace falta, su propio horario y días de descanso. El cliente elige con quién reservar (o «Cualquiera disponible») y cada profesional tiene su agenda: dos citas con personas distintas pueden ser a la misma hora, y una cita solo choca con las de ese mismo profesional. Se ocultan, no se borran. Sin nadie en el equipo (o todos ocultos) el cliente reserva sin elegir con quién.
- **Confirmar citas** (pestaña *Citas*): cada cita de hoy en adelante aparece como *Por confirmar*. El botón **Confirmar y avisar** la marca como *Confirmada* y abre WhatsApp con el mensaje ya escrito para el cliente (folio, fecha, hora, servicios, con quién y dónde); solo falta darle enviar. El cliente ve *Confirmada* en su ticket y en Mis reservas. Si reagenda, vuelve a *Por confirmar*. Hay buscador por folio, nombre o celular y un filtro *Por confirmar*. Sin la API de WhatsApp la app no puede leer los mensajes del cliente: el aviso sale con un toque del negocio.
- **Reagendar desde el panel** (pestaña *Citas*): el botón del calendario en cada cita de hoy en adelante abre una ventana para elegir el nuevo día, con quién y una hora libre. Sigue las mismas reglas que una reserva (horario, descanso, días libres y agenda de cada profesional), conserva el folio y los servicios, y la cita vuelve a *Por confirmar*. Al guardar ofrece **Avisar por WhatsApp** con el antes y el ahora. Llega aviso de Telegram "Cita reagendada por el negocio". Usa `admin_reschedule_booking` (sección 15 de `supabase/schema.sql`).
- **Recordatorios** (pestaña *Resumen*): lista las citas de hoy (que aún no pasan) y de mañana. **Recordar** abre WhatsApp con el recordatorio ya escrito y la cita queda como *Recordado* (con *Mandar otra vez* y *Deshacer*). Si el cliente reagenda, vuelve a quedar por mandar.
- **Clientes** (pestaña *Clientes*): sale de las citas, agrupadas por celular (no hay cuentas de cliente). Muestra citas pasadas, próxima cita, última visita y total gastado. Filtros: *Nuevos* (una sola cita), *Frecuentes* (3 o más citas pasadas) y *Sin venir* (ya vinieron, no tienen cita próxima y pasaron 30, 60, 90 o 180 días). Botones **Escribir** e **Invitar a volver** por WhatsApp, buscador y exportar a Excel.
- **Lugares por horario** (pestaña *Configuración*, o por sucursal): cuántas personas pueden reservar al mismo tiempo. En 1 se atiende una persona a la vez; en 6 es una clase con 6 lugares, y el cliente ve cuántos quedan.
- **Lugares por clase** (solo estudios de pole, yoga o baile; pestaña *Servicios*, campo *Lugares por clase*): cada servicio puede tener su propio cupo (de 1 a 50), y se cuentan solo las citas de ese mismo servicio a la misma hora; así varias personas toman la misma clase con el mismo maestro. Si se deja vacío, manda el cupo general de arriba. El servicio muestra sus lugares y cada horario dice cuántos quedan. Si una reserva mezcla un servicio con lugares y uno sin ellos, valen las dos reglas. Requiere la sección 19 de `supabase/schema.sql`.
- **Maestro y WhatsApp por clase** (solo estudios de pole, yoga o baile; pestaña *Servicios*, campos *Maestro que da la clase* y *WhatsApp de la clase*): con maestro, la clase siempre se reserva con él (el cliente ya no elige con quién, y las clases de maestros distintos se reservan por separado); sin maestro, el cliente elige como antes. Con WhatsApp, el botón *Confirmar por WhatsApp* (y los de reagendar, cancelar y preguntar) abre el chat con ese número; sin él, con el del negocio. El mensaje lo manda el cliente al tocar el botón: no es un aviso automático. Si una reserva junta clases con distinto número, se usa el de la primera. Requiere la sección 20 de `supabase/schema.sql`. En los demás giros estos tres campos no salen, salvo en un servicio que ya tenga alguno de esos datos, para poder borrarlo.
- **Avisos de Telegram por maestro:** cada maestro conecta su propio Telegram desde su pestaña *Mi horario* (mismo código de un solo uso) y recibe solo las citas nuevas, reagendadas y canceladas de sus clases, sin el precio; Dueño y Gerencia siguen recibiendo todo. Al reagendar con otro maestro se avisa a los dos. Si se le quita el acceso a un maestro, su Telegram deja de recibir avisos. El límite sube de 10 a 30 chats por negocio. En *Configuración › Avisos por Telegram* cada chat de maestro aparece con su nombre. Requiere la sección 21 de `supabase/schema.sql`.
- **Servicios por sucursal** (pestaña *Servicios*, campo *Disponible en*): un servicio puede ofrecerse en todas las sucursales o solo en una.
- **Deslinde** (pestaña *Configuración*): si se activa, el cliente debe aceptarlo para reservar y queda guardada la fecha en que lo aceptó. En blanco muestra un texto general; conviene que lo revise un abogado.

Los clientes **no crean cuenta**: reservan con nombre y celular. Los anticipos y comprobantes de pago se acuerdan por WhatsApp con el negocio, fuera de la app.

La regla de cupo la valida la base de datos (no solo la pantalla), así que dos personas no pueden ocupar el último lugar al mismo tiempo. Si ya tienes la base creada, vuelve a ejecutar [`supabase/schema.sql`](./supabase/schema.sql) para agregar estas funciones.

### Tours y recorridos (salidas con fecha, boletos y botón ES / EN)

Para negocios de recorridos (giro `tours`, look `lente`: ciudad de noche y fotografía). En vez de una agenda con horas libres:

- **Salidas** (pestaña *Salidas*): el dueño da de alta cada fecha de cada tour con su hora, su cupo (hasta 500 lugares), su punto de encuentro y una nota opcional. Puede repetirla varias semanas seguidas. Ve cuántos lugares van ocupados, la **lista de asistentes** de cada salida (con botón de WhatsApp) y la **imprime para pasar lista**. Una salida con reservas no se borra: se oculta.
- **Boletos**: el cliente elige tour → fecha → cuántos adultos y niños → sus datos. Cada boleto ocupa un lugar y la base de datos no deja apartar más lugares de los que quedan (`create_tour_booking`). El precio lo calcula el servidor.
- **Tours** (pestaña *Tours*, antes *Servicios*): precio de adulto y, si se activa, de niño (con "quiénes pagan boleto de niño"), lugares que se visitan (la ruta), foto de portada (se sube desde el celular) y nombre y descripción en inglés.
- **Puntos de encuentro** (pestaña *Puntos de encuentro*, antes *Sucursales*): cada tour tiene el suyo y cada salida lo puede cambiar.
- **Inglés**: con `english = true` en la tabla `businesses`, la página muestra el botón **ES / EN** (la primera vez se abre en el idioma del celular). Se traducen la portada, reservar, el ticket y Mis reservas; lo que el negocio captura usa su versión en inglés si la tiene (`tagline_en`, `title_en`, `description_en`). Los celulares de otros países (con su lada) se aceptan.
- La reserva de un tour no se reagenda: se cancela (los lugares se liberan) y se aparta otra salida. Todo lo demás (folio, ticket, confirmar, recordatorios, Telegram con "👥 2 adultos, 1 niño", Excel) funciona igual.

[`supabase/tours-lente.sql`](./supabase/tours-lente.sql) da de alta *México a través de una lente* con sus seis recorridos, puntos de encuentro y salidas de ejemplo (`.../mexico-a-traves-de-una-lente`). Se ejecuta después de `schema.sql`.

### Look del negocio: tema, color de marca y logo

Se cambian en **Table Editor → businesses** (todas son opcionales):

| Columna | Qué hace | Ejemplo |
|---------|----------|---------|
| `theme` | Look completo. En blanco usa el de su giro (barbería→`barberia`, spa y estética→`spa`, dentista, médico y otro→`clinica`, nutriólogo→`natural`, estudio de pole/yoga/baile→`esencia`, salón de belleza (`salon`)→`oro`, estudio de tatuajes→`tinta`, tours→`lente`). También existe `ambar` (cacao, vino y luz ámbar, hecho para C.A.M.I Interlomas) que se elige a mano | `natural` |
| `brand_color` | Color principal de su marca. La app calcula sola los tonos y cuida que el texto se lea bien | `#1A8F6B` |
| `logo_url` | Logo junto al nombre: un link `https://...` o un archivo de la carpeta `public/` | `demos/sereno-spa.svg` |

Lo que el cliente aparta se llama "cita" en casi todos los giros y "clase" en el estudio de pole, yoga o baile (`noun` en `services/categories.ts`; `services/words.ts` cambia la palabra en pantallas, WhatsApp, calendario y ticket). El panel de administración todavía dice "citas".

Los looks están en [`services/themes.ts`](./services/themes.ts) y las ilustraciones de portada en [`components/HeroArt.tsx`](./components/HeroArt.tsx).

### Demos para enseñar a clientes

[`supabase/demos.sql`](./supabase/demos.sql) crea cuatro negocios de ejemplo (spa, dentista, nutriólogo y estudio de pole) con sus servicios, horarios, promoción y logo; el estudio de pole trae dos sucursales, clases con cupo y deslinde. Cambia el correo del inicio por el tuyo, pégalo en el SQL Editor y ejecútalo (se puede repetir). Quedan en `.../demo-spa`, `.../demo-dentista`, `.../demo-nutriologo` y `.../demo-pole`; la barbería de ejemplo es `.../demo-barberia`.

### Plan Básica (sin agenda) y plan Completa

Cada negocio tiene un plan (columna `plan` de la tabla `businesses`, solo se cambia desde el SQL Editor):

- **`completa`** (por defecto): la Tarjeta Link con agenda; los clientes eligen servicio, día y hora y apartan solos.
- **`basica`**: una página con los datos de contacto (WhatsApp, llamada, redes y mapa), los servicios con precios, las promociones y el link con código QR. No hay reservas: el botón principal abre WhatsApp, el menú no muestra "Reservar" ni "Mis reservas" y el panel solo trae Servicios, Mi QR y Configuración (horario de atención).

Para pasar un negocio de plan: `update public.businesses set plan = 'basica' where slug = 'mi-negocio';` (o `'completa'`).

[`supabase/demos-tatuajes.sql`](./supabase/demos-tatuajes.sql) crea el estudio de tatuajes de ejemplo (look `tinta`: negro, hueso y rojo) con tres tatuadores con agenda propia, deslinde y su versión Básica: `.../demo-tattoo` y `.../demo-tattoo-basica`. Se ejecuta después de `schema.sql` (cambia el correo del inicio por el tuyo; se puede repetir).

[`supabase/demos-basica.sql`](./supabase/demos-basica.sql) crea los mismos cinco negocios de ejemplo en plan Básica, copiando los datos de los demos con agenda: `.../demo-barberia-basica`, `.../demo-spa-basica`, `.../demo-dentista-basica`, `.../demo-nutriologo-basica` y `.../demo-pole-basica`. Se ejecuta después de `demos.sql` (cambia el correo del inicio por el tuyo; se puede repetir).

El código QR lo genera la propia app (`services/qr.ts`, sin paquetes): el negocio lo ve y lo baja como imagen en su panel, pestaña "Mi QR".

Las direcciones `admin`, `api`, `app` y `assets` están reservadas. Los negocios con `active = false` dejan de mostrarse.

> **Salud (dentistas, nutriólogos, médicos):** la app guarda solo nombre y celular de quien reserva. No captures datos médicos en la app. Pídele al negocio su aviso de privacidad y, si quiere, su cédula profesional para mostrarla en la portada.

## 🎁 Extras por negocio

Algunos extras solo los tiene el negocio que los contrata. Se activan desde la base con el conector de Supabase: nadie del panel del negocio los puede prender.

### Tarjeta de lealtad (sellos)

Cada cita que ya pasó le da un sello al celular del cliente. Al juntar la meta (10 por omisión) se gana el premio ("1 clase gratis"). El cliente ve su avance en "Mis reservas", y el negocio, en Clientes, donde también entrega el premio. Dueño y Gerencia cambian la meta y el premio en Configuración. Spec: `.kiro/specs/24-tarjeta-lealtad/`.

> **Cuenta desde el día en que se activa.** Las citas de antes no dan sellos, para que no salgan premios de golpe. Al volver a activarla, la tarjeta empieza de cero.

Para activarla (cambia `<slug>`):

```sql
insert into public.loyalty_programs (business_id, enabled, goal, reward, starts_at)
select id, true, 10, '1 clase gratis', now()
from public.businesses
where slug = '<slug>'
returning business_id;
```

`returning` sirve para comprobarla: si no regresa una fila, el slug estaba mal.

Para desactivarla (los sellos y los premios entregados se quedan guardados, pero no se ven):

```sql
update public.loyalty_programs set enabled = false
where business_id = (select id from public.businesses where slug = '<slug>')
returning business_id;
```

Para volver a activarla, la tarjeta empieza de cero ese día:

```sql
update public.loyalty_programs
set enabled = true, starts_at = now()
where business_id = (select id from public.businesses where slug = '<slug>')
returning business_id, starts_at;
```

Solo funciona con plan Completa: en plan Básica no hay agenda y la tarjeta no se muestra.

## ⚙️ Personalizar el modo demo

Sin base de datos, el negocio de ejemplo y sus valores iniciales están en [`constants.ts`](./constants.ts):

| Qué cambiar | Dónde |
|-------------|-------|
| Nombre, giro, frase, dirección, teléfono, WhatsApp, redes, etiquetas y promociones del negocio de ejemplo | `DEMO_BUSINESS` |
| Quién ofrece el servicio (se ve al pie de "Acerca de"; en blanco se oculta) | `PLATFORM` |
| Usuario y contraseña del panel en modo demo | `ADMIN_CREDENTIALS` |
| Servicios y precios iniciales | `INITIAL_SERVICES` |
| Horario y días de descanso iniciales | `DEFAULT_SETTINGS` |
| Ícono, frases de la cinta, look e ilustración por giro (o un giro nuevo) | [`services/categories.ts`](./services/categories.ts) |
| Colores, letras y formas de cada look | [`services/themes.ts`](./services/themes.ts) |

> ⚠️ En **modo demo** cada celular guarda sus propias citas y la contraseña del panel es solo una barrera básica. Para un negocio real activa la base de datos en línea.

## 🗄️ Base de datos en línea (Supabase, gratis)

Con la base de datos activada, **todas las citas se guardan en un solo lugar**: el dueño las ve desde cualquier celular y los clientes solo ven qué horarios están ocupados (nunca nombres ni teléfonos de otras personas).

1. Crea un proyecto gratis en [supabase.com](https://supabase.com).
2. En **SQL Editor** pega y ejecuta el contenido de [`supabase/schema.sql`](./supabase/schema.sql). Crea las tablas, las reglas de seguridad y el negocio de ejemplo `demo-barberia`. Es seguro repetirlo: si ya tenías la versión de una sola barbería, la convierte a varios negocios sin perder datos.
3. Da de alta tus negocios como se explica arriba.
4. En **Project Settings → API** copia la **URL** y la llave **anon / publishable** y pégalas en `SUPABASE_CONFIG`, dentro de `constants.ts`. Esa llave es pública y es seguro publicarla: la protegen las reglas del paso 2.

Con la base de datos activa, el panel entra con **correo y contraseña** y tiene una pestaña **Resumen** con las citas de hoy, los ingresos del mes, el ticket promedio y gráficas. Si `SUPABASE_CONFIG` queda vacío, la app vuelve al modo demo.

**Seguridad:** las reglas de la base de datos (RLS) separan los negocios. Un administrador solo puede leer y cambiar lo de su negocio, y una cita solo puede reservar servicios del negocio al que pertenece.

### Cuando todos los celulares ya usan esta versión

La sección 10 de `schema.sql` deja unas funciones de compatibilidad (`is_admin()`, `get_taken_slots(date)`, `create_booking` de 5 datos, etc.) para que la página publicada antes del cambio siguiera funcionando. Cuando ya no haga falta, se pueden borrar junto con la columna `settings.id`.

## 🚀 Publicarla con GitHub Pages (la demo)

1. En tu repositorio ve a **Settings → Pages** y en **Source** elige **GitHub Actions**.
2. Cada vez que se guarden cambios en la rama `main`, la app se publica sola en `https://TU-USUARIO.github.io/StyleFlow-Barbershop/`.

El flujo define `VITE_ROUTER=hash` (GitHub Pages no sabe abrir direcciones como `/negocio/booking`, así que usa `#`) y `VITE_DEFAULT_BUSINESS=demo-barberia` (la dirección raíz abre la demo).

## 🌐 Publicarla con tu propio dominio (Cloudflare)

Cloudflare recomienda publicar las páginas nuevas con **Workers** (archivos estáticos); este repositorio ya trae el archivo [`wrangler.jsonc`](./wrangler.jsonc) con lo necesario.

1. En [Cloudflare](https://dash.cloudflare.com) entra a **Workers & Pages → Create** y elige **Import a repository** (conectar con GitHub). Elige este repositorio.
2. El nombre del proyecto debe ser igual al `name` de `wrangler.jsonc` (`balamlogic-app`). Rama de producción: `main`.
3. Comando de construcción: `npm run build`. Comando de despliegue: `npx wrangler deploy`.
4. No definas `VITE_BASE` ni `VITE_ROUTER`: así la página vive en la raíz (`/`) y usa direcciones limpias (`tudominio.com/nombre-del-negocio`). `wrangler.jsonc` hace que las direcciones que no son archivos abran `index.html`.
5. Opcional: `VITE_DEFAULT_BUSINESS` (como variable de construcción) con el nombre de un negocio para que la raíz lo abra. En blanco, la raíz muestra una portada general con los negocios de ejemplo de `DEMO_BUSINESSES` (en `constants.ts`).
6. En el proyecto, **Settings → Domains & Routes → Add → Custom domain**, escribe tu dominio (por ejemplo `app.tudominio.com`). Si el dominio está en Cloudflare, se configura solo.
7. En Supabase, **Authentication → URL Configuration**: pon la dirección nueva como **Site URL** y agrégala (terminada en `/**`) a **Redirect URLs**, para que el enlace de "¿Olvidaste tu contraseña?" regrese a ella.

## ⏰ Aviso diario para que Supabase no se pause

En el plan gratis, Supabase pausa el proyecto si pasa una semana con muy poca actividad. El flujo [`.github/workflows/mantener-activo.yml`](./.github/workflows/mantener-activo.yml) hace una consulta a la base una vez al día y falla (y GitHub te avisa por correo) si la base no responde. GitHub desactiva los flujos programados de los repositorios públicos que pasan 60 días sin actividad; si eso pasa, actívalo de nuevo en la pestaña **Actions**.

## 💻 Correrla en tu computadora

```bash
npm install
npm run dev
```

Antes de abrir un PR: `npm run checar` (compila, revisa tipos y corre las pruebas).

## 🔁 Cómo trabajamos (flujo de desarrollo)

Cada cambio sigue el mismo camino; el detalle está en [`CLAUDE.md`](./CLAUDE.md):

1. **Issue** en GitHub con la plantilla "Tarea del backlog" y el milestone del sprint.
2. **Spec** en `.kiro/specs/` (requisitos EARS, diseño y tareas), revisada por el agente `revisor-frio` y aprobada por ti.
3. **Construcción con pruebas primero** en una rama `feat/...` o `fix/...`.
4. **PR** con la plantilla. CI revisa que compile, las pruebas, secretos, dependencias vulnerables y análisis estático.
5. **Revisión en frío del PR** y prueba en la **vista previa** de Cloudflare.
6. **Merge** a main (lo haces tú). release-please arma la versión y el CHANGELOG; Dependabot propone actualizaciones cada lunes.

## 🧰 Tecnologías

React 18, TypeScript, Vite 5, Tailwind CSS (se compila al construir la app), React Router, Motion, Lucide React y xlsx.

## 📄 Licencia y créditos

Basado en [StyleFlow Barbershop](https://github.com/erpycode/StyleFlow-Barbershop) de **ErPyCode**, bajo la [licencia MIT](./LICENSE). Esta versión está traducida al español de México, adaptada con precios en pesos y confirmación por WhatsApp, y generalizada para varios negocios y giros. Si no quieres mostrar el crédito de la plataforma al pie de "Acerca de", deja `PLATFORM.name` en blanco en `constants.ts`; el aviso de la licencia MIT debe conservarse: por eso el pie de "Info" enlaza a `LICENSE.txt` (copia de `LICENSE` dentro de `public/`) y ambos archivos deben mantenerse con el aviso de derechos de autor original.
