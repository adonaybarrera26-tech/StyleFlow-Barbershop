# Tareas: conectar la app de un cliente a su Claude

Cada tarea empieza con su prueba que falla, sigue con el código mínimo y termina con un commit. Tres PRs: la puerta, las reglas de horarios y el conector.

- [ ] 0. Prueba previa. El 28 dic Adonay autorizó hacerla en la app en vivo, solo con `demo-pole`, con la puerta ya encendida (el plan gratis no permite otro proyecto)
  - Con una cuenta de prueba que solo tiene acceso a `demo-pole` y que se borra al final, como dice el issue #39. No se crean tablas ni archivos: en producción Realtime no publica ninguna tabla, Storage está vacío y GraphQL no está instalado, así que R1.6 se comprueba viendo que con el pase no regresan nada.
  - Se hace como parte de la tarea 8, antes de unir el PR 3 y de encender a cualquier cliente.
  - Con el pase y con su token de renovación, intentar cada camino de R1.5 (incluye pedir una sesión por `/auth/v1/token`) y R1.6.
  - Confirmar: direcciones para ver, permitir y no permitir; que `GET /auth/v1/oauth/userinfo` acepta el pase y lo rechaza al cerrar la sesión; que Claude acepta el ID sin secreto; si la dirección de regreso es solo la de `claude.ai` o también la de `claude.com` (si es así, se ajustan R2.4 y R5.6); y que cerrar la sesión usada para autorizar no corta la de Claude.
  - Borrar la fila de `auth.sessions` por `oauth_client_id` como lo hará `desactivar-ia.sql`: que haya permiso, que el pase y su renovación mueran, y qué pantalla sale al volver a conectar.
  - Resultado anotado en `design.md`. Si R1.5 o R1.6 fallan, se detiene.
  - _Requisitos: R1.5, R1.6, y supuestos de R2 y R3_

**PR 1: la puerta**

- [x] 1. Puerta para los pases de IA
  - Prueba: `supabase/pruebas/39-conectar-ia.sql` y `tests/ia-base.test.ts`
  - Código: migración `ia_puerta`. En vivo, con Adonay presente: aplicar, y en el mismo minuto revisar portada, horarios, reserva de prueba y panel de `demo-pole`. Si algo falla, regreso.
  - _Requisitos: R1.1–R1.3_

- [x] 2. Encender OAuth en Supabase (Adonay, con guía; solo con la tarea 1 en vivo y su prueba SQL en verde): registro automático apagado y cliente "Claude" creado. Su ID se usa en el PR 3.
  - Mientras no se una el PR 3, autorizar no lleva a ninguna pantalla útil y no hay conexiones encendidas.
  - _Requisitos: R1.4, R5.6_

**PR 2: reglas de horarios, sin cambiar lo que ve nadie**

- [x] 2b. Sacar las reglas de `BookingPage.tsx` a `services/disponibilidad.ts`, pasar las pruebas existentes a la función y revisar reservar y reagendar en la vista previa. _Base de R4.2 y R4.3_

**PR 3: el conector**

- [x] 3. Tablas, funciones, límite, registro, encender y apagar. _R3.2, R5.3–R5.5, R6.1, R6.2, R6.4_
- [x] 4. Entrada del conector: metadata, 401, 403, 503, nivel y conexión. _R2.1, R3.1–R3.7, R5.7_
- [x] 5. Horarios del conector con `services/disponibilidad.ts`. _R4.2, R4.3_
- [x] 6. Las 10 herramientas. _R4.1, R4.4–R4.8, R5.1, R5.2_
- [x] 7. Pantalla `/conectar-ia`, Worker y slug reservado. _R2.2–R2.7_
- [ ] 8. Prueba en la vista previa, antes de unir, solo con `demo-pole` y con permiso escrito en el issue
  - Publicar la función (sin conexiones encendidas no da datos), encender `demo-pole`, poner clases fijas y citas de ejemplo sin Telegram y quitarlas al final.
  - Conectar desde Claude: Supabase abre `app.balamlogic.com/conectar-ia?...`; se cambia el dominio por el de la vista previa y se sigue ahí.
  - Comparar 10 preguntas con el panel, repetir los ataques de R1.1, R1.3, R1.5 y R1.6 con el pase real, quitar el acceso y apagar la conexión.
  - Si algo falla: apagar la conexión y el servidor OAuth.
  - _Requisitos: todos_
- [ ] 9. Cierre: `npm run checar`, asesores de seguridad, `mcp-demo` sin cambios, revisión en frío del PR. Adonay une y se repite la conexión de `demo-pole` ya sin cambiar el dominio. _R6.3_
- [ ] 10. Cami (solo con el sí de Adonay y el aviso de privacidad ya publicado): encender, actualizar la guía PDF con el ID de cliente y acompañar a Violeta la primera vez. _R5.8, R5.9, R6.1_
