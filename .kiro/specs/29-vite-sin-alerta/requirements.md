# Requisitos: vite sin la alerta crítica

Issue: adonaybarrera26-tech/balam-logic#29 (este repo tiene los Issues desactivados) · Cambio chico (solo requisitos)

## Introducción

`vite` 5 tiene una alerta crítica (GHSA-p4f5-76q4-ffq7: ejecución de código a través del servidor de desarrollo cuando está expuesto a la red). Afecta a quien programa con `npm run dev`, no a la app publicada, que son archivos estáticos. El CI falla con alertas críticas en las herramientas de construcción, así que hoy ningún PR pasa el check "Dependencias vulnerables". La primera versión sin la alerta es la 6.4.6; la rama 5 no tiene arreglo.

## Requisito 1: mismo resultado

**Historia:** Como Balam Logic, quiero cambiar la herramienta que construye la app sin que cambie la app.

- **R1.1** CUANDO se corra `npm run checar` con la versión nueva, la app DEBERÁ compilar y pasar todas las pruebas.
- **R1.2** La app construida DEBERÁ verse y funcionar como antes.

## Requisito 2: Seguridad (obligatorio)

- **R2.1** CUANDO el CI corra "Dependencias vulnerables", las herramientas de construcción NO DEBERÁN tener alertas críticas, sin agregar excepciones en `audit-ci.jsonc`.
- **R2.2** El cambio DEBERÁ tocar solo `vite` y lo que `vite` instala; NO DEBERÁ agregar paquetes a `package.json` ni cambiar las dependencias de la app.

## Cómo se comprueba

| Requisito | Prueba |
|---|---|
| R1.1 | `npm run checar` en local y el check "build" del CI |
| R1.2 | Vista previa del PR, solo mirando |
| R2.1 | Check "Dependencias vulnerables" del CI |
| R2.2 | Diff de `package.json` y `package-lock.json` |

## Fuera de alcance

Las demás alertas (moderadas y altas) de otras herramientas: las propone Dependabot.
