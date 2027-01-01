# Diseño

- **Base:** bloque `seguridad-busquedas` al final de `supabase/schema.sql`. Tabla `phone_lookup_misses`, función interna `phone_lookup_guard(origen, registrar)`, y nuevas versiones de `get_my_tickets`, `get_my_loyalty` y `get_booked_slots`.
- **Conexión:** sale de `cf-connecting-ip`, que pone Cloudflare y el visitante no puede falsificar. En IPv6 cuenta la red /64. Si no viene ese dato se usa `x-forwarded-for`; si no hay ninguno, no se limita, para no bloquear a todos.
- **40 fallos:** los celulares de una misma compañía comparten conexión, así que el límite es holgado para personas e inútil para probar millones de números.
- **Función mcp-demo 0.4.0:** los datos se limpian al leerlos, así que ninguna herramienta puede olvidarlo.
- **Huella:** quien tuviera acceso completo a la base podría adivinar una IPv4 probándolas todas; por eso se borra pronto. El público no puede leer la tabla.
- **Límite aceptado:** peticiones separadas y simultáneas a la demo pueden pasar un poco de 10 cambios; las frena el tope de 40 citas de la base.
- **Volver atrás:** las versiones anteriores de las funciones están más arriba en `schema.sql`.

| Riesgo | Cómo lo evitamos | Requisito |
|---|---|---|
| Probar celulares hasta dar con clientes | Límite por conexión | R1.1 |
| Medir las ventas de un negocio por sus citas pasadas | Solo de hoy en adelante | R2.1 |
| Un extraño lee nombres o mueve citas en la demo | Solo citas de ejemplo | R4.1, R4.2 |
| Un nombre con instrucciones engaña a la IA | Datos limpios y aviso a la IA | R4.4 |
