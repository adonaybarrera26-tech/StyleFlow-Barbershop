# Requisitos: la app dice Tarjeta Link en vez de "web app"

Issue: adonaybarrera26-tech/balam-logic#44 · Cambio chico (solo requisitos) · Revisada en frío el 28 dic 2026 · Aprobada por Adonay el 28 dic 2026

## Introducción

El sitio balamlogic.com ya llama al producto **Tarjeta Link** (antes "web app"). La portada de app.balamlogic.com, la página "Acerca de" de cada negocio y la demo de reseña de Google todavía dicen "web app". Solo cambian textos y un enlace: los planes se siguen llamando Completa y Básica.

## Requisito 1: nombre del producto

**Historia:** Como dueño de un negocio o cliente que abre la app, quiero ver el producto con su nombre actual, para no confundirme con el sitio.

- **R1.1** La portada (`pages/Welcome.tsx`, sin nombre de negocio) DEBERÁ decir "Tarjeta Link" en el rótulo de arriba (hoy "Web app de citas") y "Tarjeta Link por Balam Logic" en el pie (hoy "Web app de citas por Balam Logic"). SI `PLATFORM.name` está vacío, ENTONCES el pie DEBERÁ decir solo "Tarjeta Link".
- **R1.2** La portada NO DEBERÁ cambiar en lo demás: `Citas <span …>en línea</span>`, "¿Vienes a reservar?", `Plan {p.name}` con los nombres "Completa" y "Básica", y sus subtítulos.
- **R1.3** El pie de "Acerca de" (`pages/AboutProject.tsx`, solo si `PLATFORM.name` tiene valor) DEBERÁ decir, en cada caso, y siempre con el enlace a Balam Logic después:
  - tours en español: "Tarjeta Link de reservas por"
  - tours en inglés: "Tarjeta Link bookings by"
  - negocio con agenda: "Tarjeta Link de citas por"
  - negocio sin agenda: "Tarjeta Link por"
- **R1.4** La demo de reseña de Google (`public/demos/resena-de-ejemplo.html`) DEBERÁ decir "Tarjeta Link" donde hoy dice "web app": la descripción (línea 7), el texto (línea 51) y el mensaje de WhatsApp que se carga al tocar "La quiero para mi negocio" (línea 58), que DEBERÁ quedar "Hola, vi la demo de reseñas en Google y quiero mi Tarjeta Link de citas" (ese mensaje llega al WhatsApp de ventas de Balam Logic, no a un cliente final).
- **R1.5** El botón "Ver planes y precios" de esa demo DEBERÁ enlazar a `https://balamlogic.com/servicios/tarjeta-link/` (hoy `/servicios/web-apps-de-citas/`, que funciona por una redirección del sitio que no se debe quitar).
- **R1.6** (extra a propósito, no está en los criterios del issue) El README DEBERÁ presentar la app como Tarjeta Link en su línea 3 y en la explicación del plan `completa` (línea 112), y decir "antes web app" una sola vez; el título de la línea 1 NO DEBERÁ cambiar.

**Fuera de alcance (a propósito):** `supabase/schema.sql` y el comentario de `mcp-demo/index.ts` (son comentarios, nadie los ve); `mcp-negocio/index.ts` ("la app de citas de Balam Logic": no dice "web app" y cambiarla obliga a republicar la función); las plantillas de correo de Supabase Auth, que se editan en el panel de Supabase.

## Requisito 2: Seguridad (obligatorio)

- **R2.1** El enlace de R1.5 DEBERÁ ser exactamente `https://balamlogic.com/servicios/tarjeta-link/`, sin `?` ni datos de la persona; no abre otra pestaña, así que no necesita `rel`. El enlace de WhatsApp de R1.4 conserva `target="_blank"` y `rel="noreferrer"`, y el mensaje NO DEBERÁ llevar datos de la persona.
- **R2.2** El PR NO DEBERÁ cambiar archivos fuera de: `pages/Welcome.tsx`, `pages/AboutProject.tsx`, `public/demos/resena-de-ejemplo.html`, `README.md`, `tests/nombre-tarjeta-link.test.ts` y esta spec. Es decir, ni base de datos, ni RLS, ni `worker/`, ni `supabase/functions/`, ni CSP, ni dependencias. Se verifica con la lista de archivos del PR, porque node:test no lo puede probar.

## Cómo se comprueba

`tests/nombre-tarjeta-link.test.ts`, con el requisito en el nombre de cada prueba:

- **R1.1, R1.3, R1.4:** `Welcome.tsx`, `AboutProject.tsx` y la demo NO traen `/web[\s%20+_-]*app/i` (en la demo también el `href` ya decodificado con `decodeURIComponent`), y traen los textos nuevos.
- **R1.2:** `Welcome.tsx` conserva el `<span>` de "en línea", "¿Vienes a reservar?" y `Plan {p.name}` con `'Completa'` y `'Básica'`.
- **R1.5, R2.1:** el `href` de "Ver planes y precios" es exactamente el de R1.5.
- **R1.6:** en el README "web app" sale exactamente una vez (sin distinguir mayúsculas) y la línea 1 sigue igual.
- **Barrido:** `pages/`, `components/`, `services/`, `worker/`, `public/`, `index.html` y `supabase/functions/` no traen "web app", salvo el comentario de `mcp-demo/index.ts` que se permite a propósito.

Además, vista previa con la portada y `demo-pole`, solo mirando.
