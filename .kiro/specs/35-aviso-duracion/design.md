# Diseño: aviso cuando la cita termina después del cierre o cruza el descanso

Issue: adonaybarrera26-tech/balam-logic#35 · Requisitos en `requirements.md`. Revisado en frío el 21 dic 2026 (cambios aplicados).

## Qué cambia y qué no

- Solo cambia la pantalla. La base, `create_booking`, las políticas y la lista de horas que se ofrecen quedan igual (R3.1). Ninguna hora se agrega ni se quita: solo se marca y, con "Cualquiera disponible", puede cambiar a quién se asigna (R1.7).
- No cambian: el panel del dueño (incluido su reagendar, porque el negocio ya sabe su horario), la página de tours, el plan Básica (no tiene agenda), los avisos de Telegram y el conector del demo (MCP).

## Archivos

| Archivo | Qué lleva |
|---|---|
| `services/slots.ts` | `endNotice(...)`: el cálculo (función pura). |
| `services/avisoDuracion.ts` (nuevo) | Funciones puras que regresan los textos como strings: `endNoticeLabel` (botón), `endNoticeText` (aviso) y `endNoticeWhatsAppLine` (WhatsApp). Pasan por `w()` y manejan "a la"/"a las". |
| `components/EndNoticeBox.tsx` (nuevo) | La caja del aviso. Recibe el texto ya armado y lo pinta como texto de React, con colores que se leen en todos los temas (`slate-200` para el texto, `amber-500` para el ícono) y `role="status"`. La usan `BookingPage` y `SuccessPage`. |
| `pages/user/BookingPage.tsx` | Línea en los botones, aviso bajo las horas y en el resumen, asignación de R1.7 y `endNotice` en el estado del ticket. |
| `pages/user/SuccessPage.tsx` | Aviso en el ticket y línea en los dos mensajes de WhatsApp. |
| `services/ticket.ts` | `buildConfirmMessage` y `buildRescheduleMessage` aceptan el aviso opcional. |
| `types.ts` | `EndNotice` y el campo opcional `endNotice` en `TicketState`. |

## Cálculo (`services/slots.ts`)

```ts
export interface EndNotice {
  end: string;            // hora de fin del reloj, "20:30" (con fin % 1440)
  nextDay: boolean;       // true si la hora de fin pasa de medianoche
  closeTime: string | null;                          // cierre o salida que rige, si termina tarde
  proName: string | null;                            // primer nombre del profesional, siempre que la cita es con alguien
  breakRange: { start: string; end: string } | null; // descanso, si lo cruza
}

export const endNotice = (start: string, durationMinutes: number, schedule: Schedule, proName?: string | null): EndNotice | null
```

- `fin = toMinutes(start) + durationMinutes`.
- Termina tarde si `fin > toMinutes(schedule.workEndTime)`. Cruza el descanso si hay descanso, `toMinutes(start) < inicio` y `fin > inicio`. Si no pasa ninguna, regresa `null` (R2.4).
- `proName` solo se guarda si hay profesional asignado; el texto dice "salida de <nombre>" en ese caso (R1.2).

**Duración (R2.2):** fuera del efecto se usa `totalDuration` (`BookingPage.tsx`, ya es la suma real). Dentro del efecto, la misma suma. Al reagendar, se toma la duración actual de cada servicio en `services` cuando todavía existe (como ya hace `chosenServices` con los lugares) y la guardada solo si el servicio ya no existe, para que coincida con lo que recalcula `create_booking`.

## Página de reservas (`pages/user/BookingPage.tsx`)

- Con clase fija (`fixedClass`) no se calcula nada (R1.6).
- **Asignación con "Cualquiera disponible" (R1.7):** hoy, al juntar los horarios de cada profesional, una hora se queda con el primero que la tiene libre. Cambia a: si ese primero tiene aviso y otro profesional que también la tiene libre no tiene aviso, se asigna a ese otro (el primero en el orden de hoy que cumpla). El conjunto de horas no cambia; el servidor ya valida el profesional que se manda.
- **Botón (R1.1):** debajo de la hora, en ámbar y letra chica, `endNoticeLabel`: "termina 8:30 p.m.".
- **Aviso (R1.2, R1.3):** `EndNoticeBox` debajo de la cuadrícula cuando la hora elegida tiene aviso, y otra vez en el resumen debajo de "Fecha y hora" (R2.1). Al reagendar, por cualquiera de las dos entradas, es la misma pantalla (R2.2). No cambia ningún `disabled` (R1.4).
- Al navegar a `/success` (al reservar y al reagendar) se manda `endNotice` en el estado solo si hay aviso.

## Textos (R1.2, R1.3, R1.5, R1.8)

Se arman en `services/avisoDuracion.ts` y pasan por `w()`. "a la" con la 1, "a las" con las demás. Con hora de fin después de medianoche, el aviso agrega "del día siguiente".

Primera frase del aviso, según el caso:

1. Termina tarde, sin profesional: "Tu cita terminaría a las 8:30 p.m., después de la hora de cierre (7:00 p.m.)."
2. Termina tarde, con profesional: "Tu cita terminaría a las 8:30 p.m., después de la hora de salida de Marco (8:00 p.m.)."
3. Cruza el descanso: "Tu cita terminaría a las 2:30 p.m. y se cruza con el descanso (2:00 p.m. a 3:00 p.m.)."
4. Las dos, sin profesional: "Tu cita terminaría a las 8:30 p.m., se cruza con el descanso (2:00 p.m. a 3:00 p.m.) y pasa de la hora de cierre (7:00 p.m.)."
5. Las dos, con profesional: "Tu cita terminaría a las 8:30 p.m., se cruza con el descanso (2:00 p.m. a 3:00 p.m.) y pasa de la hora de salida de Marco (8:00 p.m.)."

Segunda frase, siempre: "Si se puede o no depende del negocio: escríbele por WhatsApp con el botón «Confirmar por WhatsApp» de tu ticket para acordarlo (pueden aceptarla, proponerte otra hora o cobrar un extra)." Al reagendar, el botón se llama «Avisar por WhatsApp» y la frase lo nombra así; en el ticket de un negocio con inglés activo nombra «Confirm on WhatsApp», como se ve el botón (cambios hechos después de la aprobación, avisados en el PR).

Botón: "termina 8:30 p.m." (sin "del día siguiente", por espacio).

Línea de WhatsApp, antes de "Quedo atento…":

- "• Termina: 8:30 p.m. (después del cierre). ¿Se puede?"
- "• Termina: 8:30 p.m. (después de la salida de Marco). ¿Se puede?"
- "• Termina: 2:30 p.m. (se cruza con el descanso). ¿Se puede?"
- "• Termina: 8:30 p.m. (se cruza con el descanso y pasa del cierre). ¿Se puede?" (o "…y pasa de la salida de Marco")

Los textos nuevos solo van en español, también en el ticket de un negocio con inglés activo (la página de reservas solo está en español).

## Ticket y WhatsApp

- `SuccessPage` muestra `EndNoticeBox` cuando `endNotice` viene en el estado (R2.3) y no lo muestra cuando no viene (R2.4). Si se abre el ticket después desde "Mis reservas", no viene: es aceptable, porque el mensaje de WhatsApp ya salió con la línea.
- `buildConfirmMessage` y `buildRescheduleMessage` reciben `endNotice` opcional; sin él los mensajes quedan idénticos (R2.4). El enlace sigue saliendo de `buildWhatsAppLink`, que ya codifica el mensaje (R3.2).
- `endNotice` viaja en el estado de la navegación, como el resto del ticket: no se guarda en ningún lado (R3.2).

## Qué puede salir mal y qué lo evita

| Riesgo | Requisito y cómo se comprueba |
|---|---|
| El aviso cambia lo que se puede apartar | R3.1: en el PR va la salida vacía de `git diff --stat origin/main...HEAD -- supabase/`; una prueba revisa que el armado de horas no use `endNotice` y otra que una cita de 3 h a las 9:00 sigue bloqueando 10:00 y 11:00 |
| Con "Cualquiera", se avisa aunque otro profesional sí alcanza | R1.7 |
| La clienta no escribe y el negocio no se entera | Texto de R1.2 que le pide escribir con el botón del ticket; avisar al negocio por Telegram queda fuera (abajo) |
| El nombre del profesional trae HTML o un script | R3.3: texto de React, sin `dangerouslySetInnerHTML` |
| El mensaje de WhatsApp rompe el enlace o mete datos de más | R3.2: misma función de enlace, solo agrega la hora de fin y el motivo |
| Una cita larga de noche hace fallar la hora | R1.5 |

## Fuera de este issue (pendiente de que Adonay decida si se abre)

- Avisar al negocio por Telegram que la cita termina tarde (necesita cambiar la función de la base `notify_new_booking`) y mostrar la hora de fin en el panel de Citas.
- Mostrar el aviso en el ticket abierto desde "Mis reservas".
