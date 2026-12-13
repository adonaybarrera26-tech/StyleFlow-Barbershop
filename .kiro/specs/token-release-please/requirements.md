# Requisitos: token de release-please

Issue: adonaybarrera26-tech/balam-logic#17 (este repo tiene los Issues desactivados) · Cambio chico (solo requisitos)

## Introducción

release-please abre sus PRs de versión con el token automático de GitHub, y GitHub no corre flujos en PRs creados con ese token. La regla de `main` exige 5 checks, así que esos PRs nunca se podrían unir. Se cambia a un token personal guardado como secreto.

## Requisito 1: PRs de versión que se puedan unir

**Historia:** Como dueño de Balam Logic, quiero unir los PRs de versión como cualquier otro PR, para publicar cada versión con su CHANGELOG.

### Criterios de aceptación

- **R1.1** CUANDO se una un commit a main, el flujo de release-please DEBERÁ abrir o actualizar su PR de versión usando el secreto `RELEASE_PLEASE_TOKEN`.
- **R1.2** CUANDO release-please abra o actualice su PR de versión, GitHub DEBERÁ correr en ese PR los checks obligatorios de main.

## Requisito 2: Seguridad (obligatorio)

**Historia:** Como dueño de Balam Logic, quiero que el token no se filtre y que solo sirva para lo necesario.

### Criterios de aceptación

- **R2.1** El token NO DEBERÁ aparecer en el código, en los commits ni en el chat; solo en los secretos de GitHub Actions.
- **R2.2** El token DEBERÁ tener acceso solo a balam-logic y StyleFlow-Barbershop, con Contents, Pull requests e Issues en lectura y escritura, y vencer a más tardar el 13/12/2027.
- **R2.3** SI el secreto falta o el token venció, ENTONCES el flujo de release-please DEBERÁ fallar con un error visible en Actions, sin seguir en silencio con otro token.

## Cómo se comprueba

| Requisito | Prueba |
|---|---|
| R1.1, R2.3 | `tests/flujos.test.ts`: "R1.1 — …" (usa solo el secreto, sin token de respaldo) |
| R2.1 | `tests/flujos.test.ts`: "R2.1 — …" (ningún flujo trae un token escrito) + gitleaks en CI |
| R1.2 | En operación: el siguiente PR de versión muestra los 5 checks |
| R2.2 | Revisado al crear el token (13/12/2026) |
