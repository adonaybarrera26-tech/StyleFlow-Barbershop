# Requisitos: react-router sin alertas y un check que sí falla

Issue: adonaybarrera26-tech/balam-logic#30 (este repo tiene los Issues desactivados) · Cambio chico (solo requisitos)

## Introducción

`react-router` 6.30.3, la biblioteca que maneja las direcciones de la app, tiene una alerta alta (GHSA-x8j4-g9rr-8j87): una dirección hecha a propósito puede trabar la pestaña de quien la abre. No expone datos. El check "Dependencias vulnerables" la lee y aun así pasa, por un error de `audit-ci` 7: se salta el paquete cuando su primera causa en la lista es otro paquete. Se arreglan las dos cosas: primero el check, para que detecte la alerta, y después la biblioteca.

## Requisito 1: un check que detecte las alertas

**Historia:** Como Balam Logic, quiero que el check falle cuando la app tenga una alerta grave, para no publicarla sin saberlo.

### Criterios de aceptación

- **R1.1** SI una dependencia de la app tiene una alerta alta o crítica sin excepción vigente en `audit-ci.jsonc`, ENTONCES el check "Dependencias vulnerables" DEBERÁ fallar y mostrar el número de la alerta.
- **R1.2** SI una herramienta de construcción tiene una alerta crítica, ENTONCES el check DEBERÁ fallar, sin excepciones.
- **R1.3** El flujo DEBERÁ usar una versión exacta de `audit-ci`, no "la más nueva de la rama 7".

## Requisito 2: misma navegación

**Historia:** Como cliente o dueño de un negocio, quiero que la app funcione igual que antes.

### Criterios de aceptación

- **R2.1** CUANDO alguien use los enlaces, abra una dirección directa, recargue o regrese con el botón "atrás", la app DEBERÁ mostrar la misma pantalla que hoy en la portada general (con y sin `?plan=basica`), Inicio, Reservar (con y sin `?tipo=`), ticket, Mis reservas, Info, acceso y panel, también en los negocios de tours.
- **R2.2** CUANDO alguien reserve, reagende o toque "reservar de nuevo", la siguiente pantalla DEBERÁ abrir con los datos de esa cita o de ese cliente.
- **R2.3** MIENTRAS se guarda una reserva o un reagendado, el botón DEBERÁ seguir bloqueado hasta que se vea el ticket.
- **R2.4** CUANDO un dueño abra el enlace de "Nueva contraseña" (`/restablecer` o `/<negocio>/admin/restablecer`), la app DEBERÁ mostrar esa pantalla.
- **R2.5** DONDE el negocio tenga plan Básica, CUANDO alguien abra Reservar, el ticket o Mis reservas, la app DEBERÁ regresarlo al inicio.
- **R2.6** CUANDO alguien abra una dirección o un negocio que no existe, la app DEBERÁ mostrar el mismo aviso que hoy.
- **R2.7** DONDE la app se publique con `#` en la dirección (GitHub Pages), la navegación DEBERÁ funcionar igual.

## Requisito 3: Seguridad (obligatorio)

**Historia:** Como dueño de Balam Logic, quiero quitar la alerta sin abrir otro problema.

### Criterios de aceptación

- **R3.1** Las dependencias de la app NO DEBERÁN tener alertas altas ni críticas, fuera de las dos excepciones de `xlsx` que ya existen y vencen el 31/01/2027. NO DEBERÁ agregarse ninguna excepción en ningún archivo de `audit-ci`.
- **R3.2** CUANDO alguien sin sesión abra la dirección del panel, la app DEBERÁ llevarlo a la pantalla de acceso sin mostrar datos del negocio.
- **R3.3** De las dependencias de la app, SOLO DEBERÁN cambiar `react-router-dom`, `react-router` y lo que instalan.

## Cómo se hará

1. **El check:** `audit-ci` pasa a la versión exacta 8.0.1, que ya no tiene el error. Necesita Node 22, así que solo ese trabajo del flujo sube de Node 20 a 22. La 8 ya no acepta `--critical` en el comando, así que ese paso lee un archivo nuevo, `audit-ci-herramientas.jsonc`, con el mismo límite. Se sube este commit solo, se espera el resultado en rojo con GHSA-x8j4-g9rr-8j87, se guarda el enlace en el PR y hasta entonces se sube el segundo (el flujo cancela la corrida anterior si llegan juntos).
2. **La biblioteca:** `react-router-dom` pasa de 6.30.3 a 7.18.7. El check debe volver a verde.
   - La última 6 (6.30.6) sigue con la alerta, y la 8 pide React 19 (la app usa React 18).
   - La 7.18.8 tiene 3 días. La 7.18.7 es del 24/11/2026, tampoco tiene alertas y respeta la espera de 7 días que el repo usa para versiones nuevas.
3. **Un cambio en `App.tsx`:** `useTransitions={false}` en `BrowserRouter` y en `HashRouter`. Sin esa opción, la 7 cambia de pantalla como transición de React y el botón de confirmar puede desbloquearse un instante antes de que salga el ticket; un segundo toque ahí podría guardar otra reserva. Las demás pantallas no cambian.

## Riesgos

| Riesgo | Cómo lo cuidamos | Requisito |
|---|---|---|
| Doble reserva por un botón que se desbloquea antes de tiempo | `useTransitions={false}` en los dos routers, con una prueba que falla si alguien lo quita | R2.3 |
| `audit-ci` 8.0.1 salió el 16/12/2026 y `npx` baja lo que necesita por rango de versiones | Versión exacta; el trabajo del CI solo tiene permiso de lectura y no usa secretos | R1.3 |
| Dependabot no actualiza versiones escritas dentro de un comando del flujo | Se revisa a mano al atender las excepciones de `xlsx`, antes del 31/01/2027 | R1.3 |
| La app pesa un poco más | El archivo principal pasa de 731 a 749 kB antes de comprimir | — |

## Cómo se comprueba

| Requisito | Prueba |
|---|---|
| R1.1 | `tests/flujos.test.ts`: "R1.1 — …" (el flujo usa `audit-ci.jsonc`, con `high: true`) y, en operación, rojo con el primer commit y verde con el segundo |
| R1.2 | `tests/flujos.test.ts`: "R1.2 — …" (el flujo usa `audit-ci-herramientas.jsonc`, con `critical: true`, sin excepciones ni `skip-dev`) y, en local, falla con el `package-lock.json` anterior al PR #74 (tenía `vite` 5) y pasa con el actual |
| R1.3 | `tests/flujos.test.ts`: "R1.3 — …" (ningún flujo usa `audit-ci` sin versión exacta) |
| R2.1, R2.4, R2.5, R2.6, R3.2 | Vista previa comparada con la app publicada: `demo-barberia`, `demo-pole`, `demo-barberia-basica` y la portada. En tours, solo mirar: el único negocio de tours es real |
| R2.2 | Vista previa con un negocio `demo-*`: reservar, reagendar, reservar de nuevo y cancelar |
| R2.3 | `tests/navegacion.test.ts`: "R2.3 — …" (los dos routers llevan `useTransitions={false}`) |
| R2.7 | App construida con las variables de `deploy.yml` (`VITE_BASE`, `VITE_ROUTER=hash`, `VITE_DEFAULT_BUSINESS`) y abierta en local: raíz, Inicio, Reservar, "atrás" y una dirección que no existe |
| R3.1 | `tests/flujos.test.ts`: "R3.1 — …" (solo las dos excepciones de `xlsx`) y el check en verde |
| R3.3 | Diff de `package.json` y `package-lock.json`. Entran `cookie` y `set-cookie-parser`, sale `@remix-run/router`, y `@types/react`, `@types/prop-types` y `csstype` dejan de estar marcados como desarrollo sin cambiar de versión |

## Fuera de alcance

- Subir a React 19 y `react-router` 8.
- Las excepciones de `xlsx`, que vencen el 31/01/2027.
- Las alertas altas de herramientas de construcción: las propone Dependabot.
