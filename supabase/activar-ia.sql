-- Enciende por un año la conexión de un negocio con su IA (Claude). Spec: .kiro/specs/39-conectar-ia/ (R6.1)
-- Cambia <slug> por el del negocio. Se corre en Supabase › SQL Editor.
-- Antes, si es un cliente real: su aviso de privacidad debe mencionar la IA (R5.9).
-- Debe regresar una fila. Si no regresa nada, el negocio no existe, está inactivo, es de tours o es plan Básica.
insert into public.ai_connections (business_id, enabled, starts_at, expires_at)
select id, true, now(), now() + interval '1 year'
from public.businesses
where slug = '<slug>' and active and plan = 'completa' and category <> 'tours'
on conflict (business_id) do update set enabled = true, starts_at = excluded.starts_at, expires_at = excluded.expires_at
returning business_id, starts_at, expires_at;
