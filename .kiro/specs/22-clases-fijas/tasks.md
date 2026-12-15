# Tareas: clases con horario fijo semanal

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit. Se empieza cuando #21 esté unido (rama nueva desde main).

- [ ] 1. Tablas, permisos y disparadores en la base
  - Pruebas en `tests/clases-base.test.ts` (lee `supabase/schema.sql`):
    - las 2 tablas, sus `check` y `unique`
    - RLS activada y las políticas por nivel
    - `grant` exactos y `search_path` fijo
    - límites de 300 y 500
    - sin columnas de clientes
  - Código: bloque `22-clases-fijas` en `schema.sql` y migración en Supabase
  - En Supabase: `supabase/pruebas/22-clases-fijas.sql`, con todo revertido. Usa sesiones simuladas de Dueño, Recepción, Maestro y alguien de otro negocio, sobre negocios `demo-*`. Cubre:
    - R1.4 (repetida) y R1.5 (cruce)
    - R2.3 (Maestro con clase ajena o con otro maestro)
    - R3.2 (fecha pasada o de otro día)
    - R5.4, R5.5 y R5.7
  - Asesores de seguridad sin alertas nuevas
  - _Requisitos: R1.4, R1.5, R2.2, R2.3, R3.1, R3.2, R5.4, R5.5, R5.6, R5.7_

- [ ] 2. Reservas y reagendado de clases fijas en el servidor
  - Pruebas en `supabase/pruebas/22-clases-fijas.sql`:
    - `create_booking` rechaza `not_a_class_time` (hora que no es clase fija, fecha cancelada) y `class_alone`
    - acepta la clase fija con su maestro aunque el pedido traiga otro
    - acepta una clase fija fuera del horario general
    - un servicio normal se aparta igual que antes
    - `reschedule_my_booking` solo acepta otra clase fija
  - Prueba en `tests/clases-base.test.ts`: las nuevas `create_booking` y `reschedule_booking_core` conservan sus pasos actuales (CAPTCHA, límite por celular, cupo) y traen el paso de clases fijas
  - Código: las 2 funciones dentro del bloque
  - _Requisitos: R4.5, R4.7, R5.1, R5.2, R5.3_

- [ ] 3. Lógica de clases fijas
  - Pruebas en `tests/clases.test.ts`:
    - `hasFixedTimes`
    - `classSlotsFor`: días sin clase, horas en orden, cancelada fuera, maestro de cada día
    - `classTimesFromForm` (varios días)
    - `fixedClassOverlap` (se cruza / no se cruza / otro maestro)
    - `cancelDateError` (pasada, otro día, hoy)
    - `affectedBookings`
    - `sortClassTimes`
  - Código: `services/classes.ts` y tipos en `types.ts`
  - _Requisitos: R1.2, R1.5, R1.6, R3.2, R3.3, R4.1, R4.3, R4.5, R4.6_

- [ ] 4. Datos y mensajes
  - Prueba en `tests/clases.test.ts`: los códigos `not_a_class_time`, `class_alone`, `class_overlap` e `invalid_cancel_date` tienen su mensaje en español
  - Código: funciones de `dataService.ts` y mensajes
  - _Requisitos: R1.4, R1.5, R3.2, R5.1, R5.2_

- [ ] 5. Pestaña "Clases" y "Mi horario"
  - Prueba en `tests/clases-pantallas.test.ts` (lee los `.tsx`):
    - la pestaña "Clases" se muestra a Dueño, Gerencia y Recepción, y no a Maestro, tours ni plan Básica
    - "Mi horario" del Maestro filtra por su ficha
    - el formulario usa `HourSelect`
  - Código: `AdminClasses.tsx`, pestaña en `AdminDashboard.tsx`, sección en "Mi horario"
  - _Requisitos: R1.1, R1.2, R1.3, R1.6, R2.1, R2.2, R3.1, R3.3, R3.4, R3.5_

- [ ] 6. Página de reservas y reagendado en pantalla
  - Prueba en `tests/clases-pantallas.test.ts`:
    - `BookingPage` usa `classSlotsFor` cuando la clase tiene clases fijas
    - `toggleService` no junta una clase fija con otra cosa
    - existen los textos "Sin clase este día" y "Esta clase se aparta sola."
  - Código: `BookingPage.tsx`, `AdminReschedule.tsx`
  - _Requisitos: R4.1, R4.2, R4.3, R4.4, R4.6, R4.7_

- [ ] 7. Cierre
  - `npm run checar` en verde (o CI, si en la sesión no se pueden instalar paquetes)
  - PR con la plantilla y revisión en frío
  - En la vista previa, con un negocio `demo-*`:
    - una clase con 2 clases fijas (lunes 7:00 y miércoles 7:30 p.m., con maestros distintos) solo se ofrece esos días
    - cancelar un lunes la quita ese día
    - un Maestro solo ve y cambia las suyas
    - un servicio normal sigue igual
