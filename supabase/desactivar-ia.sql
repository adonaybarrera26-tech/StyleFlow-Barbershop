-- Apaga la conexión de un negocio con su IA y cierra las sesiones de IA de sus personas. Spec: .kiro/specs/39-conectar-ia/ (R6.4)
-- Cambia <slug> por el del negocio (aparece 1 vez). Se corre en Supabase › SQL Editor. No toca la app de citas ni las sesiones del panel.
-- Si una persona también administra otro negocio con IA, tendrá que volver a autorizarla ahí.
do $apagar$
declare
  v_business uuid := (select id from public.businesses where slug = '<slug>');
begin
  if v_business is null then
    raise exception 'No existe ese negocio';
  end if;

  update public.ai_connections set enabled = false where business_id = v_business;

  update auth.oauth_consents c set revoked_at = now()
  from auth.users u
  join public.admins a on lower(a.email) = lower(u.email)
  where c.user_id = u.id and a.business_id = v_business and c.revoked_at is null;

  delete from auth.sessions s
  using auth.users u
  join public.admins a on lower(a.email) = lower(u.email)
  where s.user_id = u.id and a.business_id = v_business and s.oauth_client_id is not null;
end;
$apagar$;
