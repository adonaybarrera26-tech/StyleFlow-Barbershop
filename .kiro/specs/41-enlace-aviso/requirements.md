# Requisitos: enlace al aviso de privacidad al reservar

Issue: adonaybarrera26-tech/balam-logic#41 · Cambio chico (solo requisitos) · Aprobado por Adonay el 28 dic 2026

## Introducción

Quien reserva da su nombre y celular, pero la app no enlaza el aviso de privacidad de Balam Logic. Debe poder leerlo antes de confirmar, y antes de que se encienda la conexión con IA de un cliente real (spec 39, R5.9).

## Requisito 1: enlace en los formularios

**Historia:** Como persona que reserva, quiero ver el aviso de privacidad antes de dar mis datos.

- **R1.1** El paso "Tus datos" de una cita y el formulario de un tour DEBERÁN mostrar, antes del botón de confirmar, "Al reservar, tus datos se usan como dice el aviso de privacidad.", con "aviso de privacidad" como enlace.
- **R1.2** DONDE el tour se ve en inglés, la frase DEBERÁ salir en inglés y decir que el aviso está en español.
- **R1.3** El README DEBERÁ decir, en la parte de la conexión con IA, que si cambia lo que la IA ve o puede hacer, primero se actualiza el aviso.

## Requisito 2: Seguridad (obligatorio)

- **R2.1** El enlace DEBERÁ ser `https://balamlogic.com/aviso-de-privacidad/`, abrir en otra pestaña con `rel="noopener noreferrer"` para no perder la reserva, y NO DEBERÁ llevar datos de la persona.

## Cómo se comprueba

`tests/aviso-privacidad.test.ts` cubre todos; además, vista previa con `demo-pole`, solo mirando.
