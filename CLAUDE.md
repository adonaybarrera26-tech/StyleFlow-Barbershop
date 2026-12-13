# StyleFlow Citas (Balam Logic): instrucciones para Claude

App de citas multi-negocio de Balam Logic: React + Vite + TypeScript, Supabase (base de datos y login) y un Worker de Cloudflare (`worker/index.js`) que la publica en app.balamlogic.com. Todos los clientes viven en esta misma app, cada uno en `/<slug>`. El README explica cada parte; lee solo la sección que necesites.

## Flujo de trabajo (no te saltes pasos)

1. **Backlog.** Toda tarea empieza en un issue de GitHub (plantilla "Tarea del backlog"). El sprint es el milestone del issue. Sin issue no hay rama.
2. **Spec.** En `.kiro/specs/<issue>-<nombre-corto>/` escribe `requirements.md`, `design.md` y `tasks.md` partiendo de `.kiro/plantillas/`. Requisitos en formato EARS, numerados `R<N>.<M>`, y siempre con el requisito de seguridad. Si el usuario ya hizo la spec en Kiro, úsala tal cual.
3. **Revisión de la spec.** Pide al agente `revisor-frio` que la revise, corrige lo que marque y enséñale al usuario el resultado. **No escribas código hasta que el usuario apruebe la spec.**
4. **Construcción con TDD.** Rama `feat/<issue>-<nombre-corto>` (o `fix/...`) desde main. Por cada tarea de `tasks.md`: primero la prueba que falla (en `tests/`, con el requisito en el nombre: `test('R2.1 — ...')`), luego el código mínimo para que pase, luego limpiar. Un commit por tarea con título convencional en español: `feat: avisa por Telegram al cancelar (R2.1)`.
5. **Checks locales.** `npm run checar` tiene que pasar antes de abrir el PR.
6. **PR + CI.** Abre el PR con la plantilla, con `Closes #<issue>` y la ruta de la spec. El título del PR es convencional (`feat: …`, `fix: …`, `chore: …`) porque así queda el commit en main y de ahí sale la versión. CI corre build, pruebas, escaneo de secretos, de dependencias y análisis estático.
7. **Revisión en frío del PR.** Pide a `revisor-frio` que revise el PR completo. Si marca algo, regresa al paso 4 en la misma rama. Pega su veredicto en el PR.
8. **Merge.** Lo une **el usuario** (squash). Tú nunca unes PRs ni empujas a main. release-please abre solo el PR de versión con el CHANGELOG; Dependabot abre los de dependencias y pasan por el mismo CI.
9. **Staging y cierre.** Cloudflare crea una vista previa de cada PR y deja el enlace en el PR. Ahí se prueban los criterios de aceptación **antes** del merge. Al unir, el issue se cierra solo por el `Closes #`.

Un cambio chico (un texto, un color) también lleva issue y PR, pero su spec puede ser solo `requirements.md` con 1 a 3 requisitos.

Para dar de alta a un cliente nuevo usa el skill `balam-logic-new-client`: es carga de datos, no desarrollo. Su PR (logo o imagen de vista previa) no necesita issue ni spec, pero sí título convencional (`chore: logo de <negocio>`) y CI en verde.

## Seguridad (va en cada paso, no al final)

- **Datos de los clientes finales:** solo nombre y celular. Nunca datos médicos, aunque el negocio sea de salud.
- **Supabase:** toda tabla nueva lleva RLS y políticas explícitas. La `anonKey` es pública, así que lo que no cuiden las políticas está expuesto. Las funciones `security definer` llevan `search_path` fijo, como las de `supabase/schema.sql`. Si el cambio toca la base, corre los asesores de seguridad de Supabase antes de abrir el PR y anota el resultado en él.
- **Secretos:** nunca en el código ni en commits (token de Telegram, secreto de Turnstile, llaves de servicio). Viven en la bóveda de Supabase o en las variables de Cloudflare. No leas ni imprimas `.env` ni `.dev.vars`.
- **Entradas:** valida en el servidor (función o política), no solo en el formulario. El Worker escapa todo lo que mete en el HTML. Los enlaces que capturan los negocios deben ser `https://` (nunca `javascript:`).
- **Dependencias:** no agregues paquetes sin explicarlo en el PR. Las de la app (`dependencies`) no pueden tener vulnerabilidades altas ni críticas; las excepciones van en `audit-ci.jsonc` con motivo y fecha de vencimiento. Las herramientas de construcción (`devDependencies`) no pueden tener críticas, y las altas se arreglan con los PRs de Dependabot.
- **Acciones de GitHub:** fijadas por SHA de commit con la versión en un comentario; Dependabot las actualiza.
- La sección de seguridad de cada spec dice qué puede salir mal y qué requisito lo evita.

## Vista previa (staging)

La vista previa usa **la misma base de Supabase que producción**. Prueba solo con negocios `demo-*`; nunca crees, borres ni cambies datos de clientes reales. Si el negocio de prueba tiene CAPTCHA, el dominio de la vista previa debe estar permitido en Turnstile; si no, usa un demo sin CAPTCHA.

## Comandos

- `npm run checar`: compila, revisa tipos y corre todas las pruebas. Es el check local antes del PR.
- `npm run build`: revisa tipos (tsc) y construye con Vite.
- `npm test`: pruebas de `tests/*.test.ts` (node:test con tsx) y la del Worker (`worker/probar.mjs`). Corre `npm run build` antes para que la del Worker use la página construida.

## Reglas

- Todo lo que ve el cliente final va en español de México y con precios en pesos.
- Nunca empujes a main, nunca hagas force push, nunca unas tus propios PRs.
- Nada de SQL destructivo sin `where` por `business_id` o `slug`. No toques negocios `demo-*` ni de otros clientes salvo que el issue lo pida.
