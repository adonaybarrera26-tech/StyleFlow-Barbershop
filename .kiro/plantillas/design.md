# Diseño: <nombre de la función>

Spec: `requirements.md` de esta carpeta.

## Resumen

Cómo se va a resolver, en 3 a 5 líneas.

## Cambios

- **Pantallas y componentes:** `pages/...`, `components/...`
- **Lógica:** `services/...`
- **Base de datos:** tablas, columnas, políticas RLS y funciones. El SQL va en `supabase/`.
- **Worker:** `worker/index.js`, si aplica.

## Cómo se cumple cada requisito

| Requisito | Cómo | Prueba |
|---|---|---|
| R1.1 | | `tests/<archivo>.test.ts` |

## Seguridad: qué puede salir mal

| Riesgo | Quién lo provocaría | Cómo lo evitamos | Requisito |
|---|---|---|---|
| Ver citas de otro negocio | Usuario con la llave pública | Política RLS por `business_id` | R<N>.1 |

## Fuera de alcance

Lo que esta spec no cubre a propósito.
