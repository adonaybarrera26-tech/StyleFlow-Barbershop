# Requisitos: la app dice Tarjeta Link en vez de "web app"

Issue: adonaybarrera26-tech/balam-logic#44 · Cambio chico (solo requisitos) · Pendiente de aprobación de Adonay

## Introducción

El sitio balamlogic.com ya llama al producto **Tarjeta Link** (antes "web app"). La portada de app.balamlogic.com, la página "Acerca de" de cada negocio y la demo de reseña de Google todavía dicen "web app". Solo cambian textos: no se toca la base, el Worker ni los planes (Completa y Básica se quedan con ese nombre).

## Requisito 1: nombre del producto

**Historia:** Como dueño de un negocio o cliente que abre la app, quiero ver el producto con su nombre actual, para no confundirme con el sitio.

- **R1.1** La portada (sin nombre de negocio) DEBERÁ decir "Tarjeta Link" en el rótulo de arriba (hoy "Web app de citas") y "Tarjeta Link por Balam Logic" en el pie (hoy "Web app de citas por Balam Logic"). El título "Citas en línea", el aviso "¿Vienes a reservar?" y las pestañas "Plan Completa" y "Plan Básica" NO DEBERÁN cambiar.
- **R1.2** La página "Acerca de" de cada negocio DEBERÁ decir "Tarjeta Link por" en el pie, con o sin agenda; DONDE el negocio sea de tours, "Tarjeta Link by" cuando se ve en inglés.
- **R1.3** La demo de reseña de Google (`public/demos/resena-de-ejemplo.html`) DEBERÁ decir "Tarjeta Link" donde hoy dice "web app" (descripción, texto y botón) y su botón "Ver planes y precios" DEBERÁ enlazar a `https://balamlogic.com/servicios/tarjeta-link/`.
- **R1.4** El README DEBERÁ presentar la app como Tarjeta Link (primera línea y la explicación del plan `completa`), diciendo una vez que antes se llamaba "web app".

## Requisito 2: Seguridad (obligatorio)

- **R2.1** El enlace nuevo DEBERÁ ser `https://` y NO DEBERÁ llevar datos de la persona; si abre otra pestaña, DEBERÁ llevar `rel="noopener"`.
- **R2.2** El cambio NO DEBERÁ tocar la base de datos, las políticas RLS, el Worker, la CSP ni las dependencias; solo textos y el enlace de R1.3.

## Cómo se comprueba

`tests/nombre-tarjeta-link.test.ts` falla si "web app" vuelve a aparecer en `pages/Welcome.tsx`, `pages/AboutProject.tsx` o la demo de reseña, y revisa el enlace de R1.3 y la primera línea del README; además, vista previa con `demo-pole` y la portada, solo mirando.
