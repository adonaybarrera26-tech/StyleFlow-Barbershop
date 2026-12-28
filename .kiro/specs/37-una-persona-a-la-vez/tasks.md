# Tareas: una persona del equipo no tiene dos citas a la misma hora

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

- [x] 1. Base de datos
  - Prueba: `supabase/pruebas/37-una-persona-a-la-vez.sql` (casos de `design.md`). Se corre en vivo antes del parche (debe reportar fallos, empezando por el caso 2, lo que demuestra que detecta el problema) y después (todos dan "Después"). Todo se revierte.
  - Código: respaldo `supabase/respaldos/37-antes.sql` (con md5), bloque `37-una-persona-a-la-vez` al final de `supabase/schema.sql`, y la migración `una_persona_a_la_vez_37` aplicada en vivo **solo después de que Adonay apruebe la spec**. Después: aplicar el parche otra vez (mismo md5), probar que falla sin cambiar nada sobre una función distinta (dentro de una transacción que se revierte), volver a correr `supabase/pruebas/22-clases-fijas.sql` y los asesores de seguridad de Supabase.
  - Prueba en CI: `tests/una-persona-base.test.ts` (lo que dice `design.md`, "Prueba en CI").
  - Después de la revisión en frío del PR #82: segunda migración `una_persona_a_la_vez_37_sucursal` (segundo `do`, `$p37b$`) para que "misma clase" pida la misma sucursal; casos 0 y 17c en la prueba de la base; pruebas R1.5, R3.1, R3.2 ("base nueva y base en vivo terminan con la misma función") y R3.4 en `tests/una-persona-base.test.ts`.
  - _Requisitos: R1.1–R1.8, R3.1–R3.4_

- [x] 2. Pantalla
  - Prueba en `tests/una-persona-a-la-vez.test.ts`: con `onePerson`, otra cita de otro servicio que se cruza da 0; una que empezó antes y sigue da 0; la que termina justo al empezar (o empieza justo al terminar) no cierra; el mismo servicio a la misma hora con 4 lugares y 1 apartado sigue dando 3 (R2.4); el mismo servicio a otra hora que se encima da 0; sin `onePerson` todo igual que hoy; una cita sin ids cierra; el orden de los servicios no importa. Pruebas que leen el código: `BookingPage` pasa `Boolean(pro)` y `AdminReschedule` pasa `Boolean(selectedPro)` (R2.1, R2.2); los dos siguen quitando la cita que se mueve (`own` en `BookingPage`, `b.id !== booking.id` en `AdminReschedule`) (R2.3); y el camino de clase fija de los dos no usa `freeSpotsForServices` (R2.5).
  - Código: `services/slots.ts`, `pages/user/BookingPage.tsx`, `pages/admin/AdminReschedule.tsx`.
  - _Requisitos: R2.1–R2.5_

- [x] 3. Cierre
  - `npm run checar` en verde, PR con la plantilla y revisión en frío.
  - Vista previa (lo autoriza el issue): poner temporalmente "1 lugar" en "Corte de cabello" y "Arreglo de barba" de `demo-barberia` y una cita de prueba de Corte con Luis a las 12:00 de un día próximo; comprobar que "Arreglo de barba" con Luis ya no ofrece las 12:00 y sí las 12:30, y con "Cualquiera disponible" sí la ofrece con otro barbero. Después quitar la cita y los lugares (dejar los servicios como estaban). Nunca se crean citas en Cami; si Violeta quiere probar en su app, lo hace ella.
