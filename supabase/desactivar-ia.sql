-- Apaga la conexión de un negocio con su IA y cierra las sesiones de IA de sus personas. Spec: .kiro/specs/39-conectar-ia/ (R6.4)
-- Cambia <slug> por el del negocio y córrelo en Supabase › SQL Editor. No toca la app de citas ni las sesiones del panel.
-- Si una persona también administra otro negocio con IA, tendrá que volver a autorizarla ahí.
-- Lee el resultado: si dice FALTÓ, la conexión sí quedó apagada, pero hay que cerrar esas sesiones de otra forma.
select public.ai_disable('<slug>') as resultado;
