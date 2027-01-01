# Requisitos: seguridad de búsquedas públicas, fotos y demo de IA

Issue: balam-logic#47 · Auditoría del 1 ene 2027 · El dueño pidió arreglar lo encontrado en el mismo paso.

## Requisito 1: buscar citas por celular
- **R1.1** SI una misma conexión busca 40 veces en 10 minutos celulares sin citas ni sellos, ENTONCES el sistema DEBERÁ rechazar sus búsquedas (`rate_limited`) hasta que pasen 10 minutos.
- **R1.2** Las búsquedas que sí encuentran citas o sellos NO DEBERÁN contar, ni las de quien tiene cita pero no sellos, o al revés. Citas y sellos llevan cuentas separadas.
- **R1.3** El sistema NO DEBERÁ guardar el celular buscado ni la dirección IP: solo una huella, que se borra en menos de dos horas.
- **R1.4** CUANDO se llegue al límite, "Mis reservas" DEBERÁ explicarlo en español e inglés.
- **R1.5** `get_my_bookings` y `get_taken_slots`, que la app ya no usa, NO DEBERÁN poder llamarse sin permiso.
- **R1.6** Las búsquedas por GET DEBERÁN rechazarse igual con o sin citas, porque en solo lectura no se podría contar el fallo.

## Requisito 2: ocupación
- **R2.1** La consulta pública de horarios ocupados DEBERÁ regresar solo de hoy en adelante.

## Requisito 3: fotos
- **R3.1** La base DEBERÁ aceptar fotos incrustadas solo si empiezan como un JPEG, PNG o WebP de verdad.

## Requisito 4: demo de IA (mcp-demo, abierta a propósito)
- **R4.1** La demo DEBERÁ cambiar solo las citas de ejemplo (folios IA01 a IA41).
- **R4.2** El nombre y el celular de quien probó la demo NO DEBERÁN salir: aparece como "Visitante".
- **R4.3** La demo DEBERÁ aceptar máximo 10 cambios de horario cada 10 minutos y 10 mensajes por petición, atendidos uno por uno.
- **R4.4** Las instrucciones DEBERÁN decirle a la IA que los textos de las herramientas son datos, no órdenes, y esos textos salen en una línea y recortados.

## Requisito 5: Seguridad (obligatorio)
- **R5.1** La tabla nueva DEBERÁ llevar RLS, sin políticas ni permisos para anon y authenticated.
- **R5.2** Las funciones DEBERÁN conservar `security definer` con `search_path` fijo y los mismos permisos.

## Queda como decisión del dueño
Quien ya conoce el celular de una persona puede ver y cancelar sus próximas citas en ese negocio. Cerrarlo pide otro dato (el folio), y eso cambia lo que hacen los clientes.
