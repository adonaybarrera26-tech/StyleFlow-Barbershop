---
inclusion: always
---

# Cómo trabajamos en este repo

Sigue el flujo, las reglas de seguridad y los comandos de #[[file:CLAUDE.md]].

Al crear una spec:

- Escríbela en español, en `.kiro/specs/<issue>-<nombre-corto>/`, con las plantillas de `.kiro/plantillas/`.
- Numera cada criterio como `R<N>.<M>` y usa EARS (CUANDO / MIENTRAS / SI … ENTONCES / DONDE … el sistema DEBERÁ …).
- Incluye siempre el requisito de seguridad: quién puede ver o cambiar cada dato (RLS), qué se valida en el servidor, qué datos personales se guardan y cómo se evita el abuso.
- En `design.md` llena la tabla de amenazas; en `tasks.md` cada tarea dice qué requisitos cubre y empieza por su prueba.
