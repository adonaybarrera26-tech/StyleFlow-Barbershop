# Requisitos: token de release-please

Issue: adonaybarrera26-tech/balam-logic#17 (este repo tiene los Issues desactivados) · Cambio chico (solo requisitos)

## Introducción

release-please abre sus PRs de versión con el token automático de GitHub, y GitHub no corre flujos en PRs creados con ese token. La regla "Proteger main" de este repo exige 5 checks, así que esos PRs nunca se podrían unir. Se cambia a un token personal guardado como secreto de un ambiente que solo existe para main.

## Requisito 1: PRs de versión que se puedan unir

**Historia:** Como dueño de Balam Logic, quiero unir los PRs de versión como cualquier otro PR, para publicar cada versión con su CHANGELOG.

### Criterios de aceptación

- **R1.1** CUANDO el flujo de release-please corra en main, el flujo DEBERÁ autenticarse con el secreto `RELEASE_PLEASE_TOKEN`.
- **R1.2** CUANDO release-please abra o actualice su PR de versión (solo pasa con commits feat, fix, perf o revert), GitHub DEBERÁ correr en ese PR los 5 checks obligatorios de main.

## Requisito 2: Seguridad (obligatorio)

**Historia:** Como dueño de Balam Logic, quiero que el token no se filtre y que solo sirva para lo necesario.

### Criterios de aceptación

- **R2.1** El token NO DEBERÁ aparecer en el código, en los commits ni en el chat; solo en GitHub.
- **R2.2** El token DEBERÁ tener acceso solo a StyleFlow-Barbershop, con Contents, Pull requests e Issues en lectura y escritura y ningún otro permiso (ni Workflows, Administration, Secrets ni Actions), y vencer a más tardar el 13/12/2027.
- **R2.3** SI el secreto falta o el token venció, ENTONCES el flujo de release-please DEBERÁ fallar con un error visible en Actions, sin seguir en silencio con otro token.
- **R2.4** El secreto SOLO DEBERÁ estar disponible para flujos que corren en main: vive en el ambiente `versiones`, limitado a la rama main, y no como secreto del repo. Así una rama que cambie un flujo no puede leerlo.

## Riesgo que queda

Quien consiga el token puede abrir y unir PRs en este repo como el dueño, porque la regla de main pide 0 aprobaciones, y unir a main publica la app. Lo limitan: el secreto solo existe en el ambiente `versiones` (solo main), main solo cambia por PR con los 5 checks, el token no sirve para otros repos ni para cambiar flujos, secretos o ajustes, y vence el 13/12/2027.

## Cómo se comprueba

| Requisito | Prueba |
|---|---|
| R1.1, R2.3 | `tests/flujos.test.ts`: "R1.1, R2.3 — …" (solo el secreto, sin respaldo, sin `continue-on-error`, token automático en solo lectura) y, en operación, la corrida de "Versiones (release-please)" en main sale en verde al unir este PR |
| R2.1 | `tests/flujos.test.ts`: "R2.1 — …" (ningún flujo trae un token escrito) + gitleaks en CI |
| R2.4 | `tests/flujos.test.ts`: "R2.4 — …" (el job usa el ambiente `versiones`) + revisar en Settings → Environments que `versiones` solo acepte main y que no exista el secreto a nivel repo |
| R1.2 | En operación: el siguiente PR de versión muestra los 5 checks |
| R2.2 | En la configuración del token |
