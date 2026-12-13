# Tareas: <nombre de la función>

Cada tarea empieza con su prueba (que debe fallar), sigue con el código mínimo para que pase y termina con un commit.

- [ ] 1. <Tarea>
  - Prueba en `tests/<archivo>.test.ts`, con el requisito en el nombre: `test('R1.1 — …')`
  - Código en `<archivo>`
  - _Requisitos: R1.1, R1.2_

- [ ] 2. Seguridad
  - Pruebas de los criterios R<N>.x (acceso negado, entrada inválida rechazada)
  - Si se tocó la base: RLS en tablas nuevas y asesores de seguridad de Supabase sin alertas nuevas
  - _Requisitos: R<N>.1, R<N>.2, R<N>.3_

- [ ] 3. Cierre
  - `npm run checar` en verde
  - PR con la plantilla y revisión en frío
  - Criterios de aceptación probados en la vista previa con un negocio `demo-*`
