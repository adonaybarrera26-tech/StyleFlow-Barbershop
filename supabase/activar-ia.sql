-- Enciende por un año la conexión de un negocio con su IA (Claude). Spec: .kiro/specs/39-conectar-ia/ (R6.1)
-- Cambia <slug> por el del negocio y córrelo en Supabase › SQL Editor. Regresa la fecha en que vence.
-- Antes, si es un cliente real: su aviso de privacidad debe mencionar la IA (R5.9).
select public.ai_enable('<slug>') as encendida_hasta;
