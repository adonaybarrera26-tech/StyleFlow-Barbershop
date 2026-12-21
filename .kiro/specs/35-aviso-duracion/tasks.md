# Tareas: aviso cuando la cita termina después del cierre o cruza el descanso

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit. Todas las pruebas van en `tests/aviso-duracion.test.ts`.

- [ ] 1. Calcular el aviso
  - Pruebas de `endNotice`: termina a tiempo (null), justo al cierre (null), tarde, justo al empezar el descanso (null), cruza el descanso, las dos cosas, pasa de medianoche (`nextDay`), horario de profesional distinto al del negocio (usa su salida y su nombre).
  - Prueba de `freeSpots` que protege lo que ya funciona: una cita a las 09:00 de 180 min deja 0 lugares a las 10:00 y a las 11:00, y 1 lugar a las 12:00.
  - Código: `endNotice` en `services/slots.ts`; `EndNotice` en `types.ts`.
  - _Requisitos: R1.1, R1.3, R1.5, R2.4, R3.1_

- [ ] 2. Textos
  - Pruebas de `services/avisoDuracion.ts`: los cinco textos del aviso, la segunda frase, "a la 1:30 p.m." contra "a las 2:30 p.m.", "del día siguiente", el texto del botón, "clase" en vez de "cita" con `withNoun`, y las variantes de la línea de WhatsApp (cierre, salida del profesional, descanso, las dos).
  - Pruebas de `services/ticket.ts`: `buildConfirmMessage` y `buildRescheduleMessage` agregan la línea con aviso y quedan idénticos sin él.
  - Código: `services/avisoDuracion.ts` (nuevo), `services/ticket.ts`.
  - _Requisitos: R1.2, R1.3, R1.5, R1.8, R2.3, R2.4, R3.2_

- [ ] 3. Asignación con "Cualquiera disponible"
  - Pruebas: con dos profesionales libres a la misma hora, si el primero tendría aviso y el segundo no, la hora se asigna al segundo; si los dos tendrían aviso, al primero; el conjunto de horas es el mismo que antes. Para probarlo sin React, la mezcla de horarios sale a una función pura en `services/slots.ts`.
  - Código: `services/slots.ts` y `pages/user/BookingPage.tsx`.
  - _Requisitos: R1.7_

- [ ] 4. Página de reservas, resumen y reagendar
  - Pruebas que revisan el código de la página (como las de `tests/horas-pantallas.test.ts`): la línea "termina" en el botón, `EndNoticeBox` bajo las horas y en el resumen, nada con clase fija, sin cambios en `disabled`, duración actual de los servicios al reagendar, y `endNotice` en el estado al ir a `/success` al reservar y al reagendar.
  - Código: `components/EndNoticeBox.tsx` (nuevo), `pages/user/BookingPage.tsx`.
  - _Requisitos: R1.1, R1.2, R1.4, R1.6, R2.1, R2.2_

- [ ] 5. Ticket
  - Pruebas que revisan el código de `SuccessPage`: muestra `EndNoticeBox` solo cuando viene `endNotice`, y lo pasa a los dos mensajes de WhatsApp.
  - Código: `pages/user/SuccessPage.tsx`.
  - _Requisitos: R2.3, R2.4, R1.8_

- [ ] 6. Seguridad
  - Pruebas: no hay `dangerouslySetInnerHTML` en `EndNoticeBox`, `BookingPage` ni `SuccessPage`; el armado de horas (`generateTimeSlots` y `freeSpotsForServices`) no usa `endNotice`.
  - En el PR: salida vacía de `git diff --stat origin/main...HEAD -- supabase/`.
  - _Requisitos: R3.1, R3.2, R3.3_

- [ ] 7. Cierre
  - `npm run checar` en verde.
  - PR con la plantilla y revisión en frío.
  - En la vista previa, en un día sin citas de ejemplo: en `demo-spa` (cierra 8:00 p.m.) con "Circuito de spa" a las 7:00 p.m. sale la línea y el aviso, y a las 10:00 a.m. no sale nada; en `demo-barberia` con Marco y "Paquete novio" sale el aviso a las 7:00 p.m. (salida) y a las 2:00 p.m. (descanso de 3:00 a 4:00 p.m.); con "Cualquiera disponible" la hora se asigna a quien sí alcanza.
