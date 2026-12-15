# Tareas: tarjeta de lealtad (sellos)

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

- [ ] 1. Tablas, permisos y funciones en la base
  - Pruebas:
    - `tests/lealtad-base.test.ts` (lee `schema.sql`):
      - tablas, `check`, RLS y políticas;
      - `revoke` y `grant` exactos (sin `enabled` en el `update`);
      - `search_path` fijo y candado en `redeem_loyalty`;
      - el canje sin nombres;
      - funciones internas sin permiso para `anon`.
    - `supabase/pruebas/24-tarjeta-lealtad.sql`: R1.2, R1.3, R3.3, R3.4, R3.5, R3.6, R4.2, R5.1 a R5.6, con sesiones simuladas y casos positivos y negativos.
  - Código: bloque `24-tarjeta-lealtad` y migración en Supabase. Conteo de filas de `bookings` antes y después: igual.
  - Asesores de seguridad sin alertas nuevas.
  - _Requisitos: R1.2, R1.3, R3.3, R3.4, R3.5, R3.6, R4.2, R5.1, R5.2, R5.3, R5.4, R5.5, R5.6_

- [ ] 2. Lógica de la tarjeta
  - Pruebas en `tests/lealtad.test.ts`:
    - `loyaltyStamps` (canjes restan; nunca negativo);
    - `loyaltyProgress` (0, 7, 10, 13 de 10);
    - `loyaltyLine` (los 3 textos, singular y plural, "clase" y "cita");
    - `buildLoyaltyWhatsApp`;
    - `isRedemptionUndoable` (hoy sí, ayer no, de noche en Ciudad de México);
    - `loyaltyErrorMessage`.
  - Código: `services/loyalty.ts` y tipos.
  - _Requisitos: R2.1, R2.2, R2.3, R3.1, R3.2, R3.5_

- [ ] 3. Datos
  - Prueba en `tests/lealtad.test.ts`: sin Supabase, `getLoyaltyProgram` y `getMyLoyalty` regresan `null`.
  - Código: funciones en `dataService.ts`.
  - _Requisitos: R1.1_

- [ ] 4. Pantallas
  - Pruebas en `tests/lealtad-pantallas.test.ts` (leen los `.tsx`):
    - Home, "Mis reservas", Clientes y Configuración solo pintan la tarjeta con programa activo;
    - "Deshacer" solo para Dueño y Gerencia;
    - Configuración con meta y premio solo para Dueño y Gerencia.
  - Código: `Home.tsx`, `MyBookingsPage.tsx`, `AdminCustomers.tsx` y `AdminDashboard.tsx`.
  - _Requisitos: R1.1, R2.1, R2.4, R3.1, R3.2, R3.3, R3.5, R3.6, R4.1_

- [ ] 5. Cierre
  - `npm run checar` en verde (o CI, si en la sesión no se pueden instalar paquetes).
  - PR con la plantilla, el resultado del SQL y los asesores, y la revisión en frío.
  - En la vista previa:
    - `demo-barberia` no muestra nada de la tarjeta;
    - en `cami-interlomas` solo se revisa sin cambiar datos: la portada y "Mis reservas" con un celular de prueba que no sea de alumnas.
    - Lo que cambia datos (entregar y deshacer) se prueba con el SQL, no con alumnas reales.
