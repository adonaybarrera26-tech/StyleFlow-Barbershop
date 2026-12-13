# Requisitos: <nombre de la función>

Issue: #<N> · Sprint: <milestone>

## Introducción

Qué problema resuelve y para quién, en 2 o 3 líneas.

## Requisito 1: <nombre corto>

**Historia:** Como <dueño del negocio | cliente final | Balam Logic>, quiero <acción>, para <beneficio>.

### Criterios de aceptación

- **R1.1** CUANDO <evento>, el sistema DEBERÁ <respuesta observable>.
- **R1.2** SI <condición no deseada>, ENTONCES el sistema DEBERÁ <respuesta>.

## Requisito <N>: Seguridad (obligatorio)

**Historia:** Como dueño del negocio, quiero que mis datos y los de mis clientes estén protegidos.

### Criterios de aceptación

- **R<N>.1** El sistema DEBERÁ permitir <ver o cambiar qué dato> solo a <quién>, con una política RLS o una verificación en el servidor.
- **R<N>.2** SI llega <entrada inválida o maliciosa>, ENTONCES el sistema DEBERÁ rechazarla en el servidor sin guardar nada.
- **R<N>.3** El sistema NO DEBERÁ guardar, registrar ni mostrar <dato sensible>.

---

## Guía rápida de EARS (borra esta sección en tu spec)

| Tipo | Forma |
|---|---|
| Siempre | El sistema DEBERÁ … |
| Evento | CUANDO <evento>, el sistema DEBERÁ … |
| Estado | MIENTRAS <estado>, el sistema DEBERÁ … |
| No deseado | SI <condición>, ENTONCES el sistema DEBERÁ … |
| Opcional | DONDE <plan o función activa>, el sistema DEBERÁ … |

Ejemplo: **R2.1** DONDE el negocio tenga plan Completa, CUANDO un cliente cancele su cita, el sistema DEBERÁ liberar ese horario en menos de un minuto.
