# Tareas: el nivel Maestro, solo en negocios de clases

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

- [ ] 1. Revisión en `add_business_admin`
  - Prueba en `tests/accesos-base.test.ts`: la revisión completa del giro está en `add_business_admin`, después de `can_grant_role` y antes del primer `insert`; `can_grant_role`, `list_business_admins` y `remove_business_admin` no miran el giro. `schema.sql` define dos veces varias de estas funciones: la prueba lee siempre la última (`lastIndexOf`)
  - Prueba en `tests/invitar.test.ts`: con `invalid_role`, `invite-admin` responde 400 y no crea cuenta ni manda correo
  - Prueba SQL en `supabase/pruebas/25-maestro-solo-estudios.sql`, con negocios propios (`demo-prueba-25-*`) y todo revertido al final. En un Postgres local: con la función de hoy deben fallar solo los casos de R1.1 y R1.2; con la nueva, ninguno
  - Código en `supabase/schema.sql`; textos de `README.md`, `services/classes.ts` y el comentario de la sección 18
  - _Requisitos: R1.1, R1.2, R1.3, R2.1, R2.2, R3.1, R4.1, R4.2_

- [ ] 2. Aplicar en vivo (con el sí de Adonay)
  - Antes: `npm run checar` y prueba SQL local en verde, y el SQL para deshacer listo
  - Huella de la función (si no coincide, no se aplica) y huella de las tres tablas antes y después
  - Migración `maestro_solo_estudios_25`, prueba SQL en Supabase (si falla un caso, se deshace) y asesores de seguridad
  - _Requisitos: R4.2, R4.3_

- [ ] 3. Cierre
  - PR con la plantilla, el SQL para deshacer, las huellas, el resultado de los asesores y la diferencia con el issue (`can_grant_role`); revisión en frío
  - Vista previa, solo mirando: la página de Cami y la de `demo-barberia` cargan igual. El panel con sesión no se prueba ahí, porque las pantallas no cambian
