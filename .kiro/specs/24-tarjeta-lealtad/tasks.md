# Tareas: tarjeta de lealtad (sellos)

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

- [ ] 1. Tablas, permisos y funciones en la base
  - Pruebas:
    - `tests/lealtad-base.test.ts` (lee `schema.sql`):
      - tablas, `check`, RLS y políticas, con la regla del día en la política `delete`;
      - `revoke all` antes de cada `grant`, y los `grant` exactos (sin `enabled` ni `starts_on` en el `update`);
      - `search_path` fijo en cada función; candado en `redeem_loyalty`;
      - `get_loyalty_balances` y `redeem_loyalty` usan la misma cuenta (`loyalty_counts`);
      - el canje sin nombres;
      - funciones internas sin permiso para nadie;
      - el bloque no trae ningún `slug` de cliente.
    - `supabase/pruebas/24-tarjeta-lealtad.sql`: R1.1 (Básica), R1.2, R1.4, R3.3 a R3.8, R4.2 y R5.1 a R5.6, con sesiones simuladas, casos positivos y negativos, y un negocio `demo-*` creado y borrado dentro del bloque.
  - Código: bloque `24-tarjeta-lealtad` y migración en Supabase.
    - Conteo y huella de `bookings` antes y después: iguales.
    - `select` de `loyalty_programs` después: vacía (nadie activado).
  - Asesores de seguridad sin alertas nuevas.
  - _Requisitos: R1.1, R1.2, R1.4, R3.3, R3.4, R3.5, R3.6, R3.7, R3.8, R4.2, R5.1, R5.2, R5.3, R5.4, R5.5, R5.6_

- [ ] 2. Lógica de la tarjeta
  - Pruebas en `tests/lealtad.test.ts`:
    - `loyaltyProgress`: 0, 1, 7, 9, 10 y 13 de 10; meta 50 en 5 renglones;
    - `loyaltyLine`: los textos exactos de R2.1 a R2.3, "Te faltan" y "Te falta", "clases" y "citas", y en inglés;
    - `buildLoyaltyWhatsApp` con el primer nombre;
    - `isRedemptionUndoable`: hoy sí, ayer no, y de noche en Ciudad de México;
    - `loyaltyErrorMessage`;
    - `customersWithStamps`: por los 10 dígitos, y 0 si el celular no viene en los saldos.
  - Código: `services/loyalty.ts` y tipos.
  - _Requisitos: R2.1, R2.2, R2.3, R3.1, R3.2, R3.5_

- [ ] 3. Datos
  - Pruebas en `tests/lealtad.test.ts`:
    - sin Supabase, todas las funciones de la tarjeta regresan `null` o `[]`;
    - `saveLoyaltySettings` solo manda `goal` y `reward`;
    - `cleanupOldBookings` no borra nada (R5.7).
  - Código: funciones en `dataService.ts` y el comentario de `cleanupOldBookings`.
  - _Requisitos: R1.1, R1.2, R5.7_

- [ ] 4. Pantallas
  - Pruebas en `tests/lealtad-pantallas.test.ts` (leen los `.tsx`):
    - Home (solo con agenda), "Mis reservas", Clientes y Configuración solo pintan la tarjeta con programa activo;
    - en "Mis reservas", un error de `getMyLoyalty` no esconde las citas;
    - "Entregar premio" pide confirmación con `getLoyaltyDates`;
    - "Deshacer" solo para Dueño y Gerencia;
    - el Excel lleva "Sellos" solo con tarjeta;
    - Configuración con meta y premio solo para Dueño y Gerencia.
  - Código: `Home.tsx`, `MyBookingsPage.tsx`, `AdminCustomers.tsx` y `AdminDashboard.tsx`.
  - _Requisitos: R1.1, R2.1, R2.4, R2.5, R3.1, R3.2, R3.3, R3.5, R3.6, R4.1_

- [ ] 5. README
  - Sección nueva "Extras por negocio": qué es la tarjeta de lealtad, el SQL para activarla con `returning`, cómo desactivarla y la advertencia de que cuenta desde el día de activación.
  - _Requisitos: R1.3_

- [ ] 6. Cierre
  - `npm run checar` en verde (o CI, si en la sesión no se pueden instalar paquetes).
  - PR con la plantilla, el resultado del SQL y los asesores, y la revisión en frío.
  - En la vista previa:
    - `demo-barberia` no muestra nada de la tarjeta;
    - se activa en `demo-pole` (estudio, demo) con el paso del README, y ahí se revisan la portada, "Mis reservas", Clientes y Configuración, entregando y deshaciendo un premio con citas de prueba de `demo-pole`;
    - al terminar, se desactiva en `demo-pole`.
  - En `cami-interlomas` no se cambia nada antes del merge.
  - Después de que el usuario una el PR: activar `cami-interlomas` con el paso del README y anotar en el PR la fila que regresa (R1.3).
