// Invita a una persona al panel de un negocio (lo usa el Dueño desde Configuración › Accesos).
//
// Qué hace, en orden:
//  1. Llama a add_business_admin con la sesión de quien invita. La base de datos decide si puede
//     (solo el Dueño de ese negocio): esta función no confía en nada que mande el navegador.
//  2. Si la persona todavía no tiene cuenta, la crea SIN contraseña (con el correo ya confirmado) y le
//     manda el correo de "crear contraseña", el mismo de "¿Olvidaste tu contraseña?".
//     Si ya tiene cuenta (por ejemplo, porque atiende otro negocio), entra con la contraseña de siempre.
//  3. Si algo falla al crear la cuenta, el acceso recién agregado se quita para no dejar nada a medias.
//
// Se publica SIN verificación JWT, igual que las otras funciones del proyecto: la autorización es el paso 1.
// Una llamada sin sesión, o de alguien que no es Dueño, termina en 403 y no crea nada.
//
// No necesita secretos propios: usa los que Supabase ya le da a toda función
// (SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY). Nada se escribe en el código.
//
// POST { businessId, email, role: 'owner' | 'manager' | 'reception', redirectTo? }
//   → 200 { ok: true, email, role, accountCreated, emailSent }
//   → error: { message: <código> } con el mismo texto que da la base de datos
//     (forbidden, already_admin, invalid_email, invalid_role, limit_reached) o
//     user_create_failed / bad_request / session_required.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

// Direcciones a las que puede volver el enlace del correo (Supabase además exige que estén en Redirect URLs)
const ALLOWED_ORIGINS = ['https://app.balamlogic.com'];

const ROLES = ['owner', 'manager', 'reception'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// La llave de servicio puede ser un JWT (eyJ...) o una llave nueva (sb_secret_...): esta última va solo en apikey
const serviceHeaders = (): Record<string, string> => {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, 'Content-Type': 'application/json' };
  if (SERVICE_KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  return headers;
};

// Llama a una función de la base de datos con la sesión de quien invita
const callAsCaller = (rpc: string, token: string, args: Record<string, unknown>): Promise<Response> =>
  fetch(`${SUPABASE_URL}/rest/v1/rpc/${rpc}`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10000),
  });

const dbErrorStatus = (message: string): number => {
  if (message === 'forbidden') return 403;
  if (message === 'already_admin') return 409;
  if (message === 'limit_reached' || message === 'invalid_email' || message === 'invalid_role') return 400;
  return 502;
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { message: 'method_not_allowed' });
  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) return json(503, { message: 'not_configured' });

  const auth = req.headers.get('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return json(401, { message: 'session_required' });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json(400, { message: 'bad_request' });
  }

  const businessId = typeof body?.businessId === 'string' ? body.businessId : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const role = typeof body?.role === 'string' ? body.role : '';
  if (!UUID.test(businessId) || !email || email.length > 254 || !ROLES.includes(role)) {
    return json(400, { message: 'bad_request' });
  }

  // 1) Agregar el acceso: aquí la base de datos revisa que quien invita sea Dueño de ese negocio
  let added: Response;
  try {
    added = await callAsCaller('add_business_admin', token, { p_business: businessId, p_email: email, p_role: role });
  } catch (e) {
    console.error('add_business_admin no respondió', e);
    return json(502, { message: 'database_unavailable' });
  }
  const addedText = await added.text();
  if (!added.ok) {
    let message = 'database_error';
    try {
      const parsed = JSON.parse(addedText);
      if (typeof parsed?.message === 'string') message = parsed.message;
    } catch {
      // se queda con database_error
    }
    // Un token vencido o falso llega como 401 desde la base de datos
    const status = added.status === 401 ? 401 : dbErrorStatus(message);
    return json(status, { message: added.status === 401 ? 'session_required' : message });
  }

  // 2) Crear la cuenta si no existe (sin contraseña, correo ya confirmado)
  let accountCreated = false;
  let createFailed = false;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
      method: 'POST',
      headers: serviceHeaders(),
      body: JSON.stringify({ email, email_confirm: true }),
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      accountCreated = true;
    } else {
      // 422 con email_exists = ya tenía cuenta: no es un error
      const err = await res.json().catch(() => ({}));
      const code = String(err?.error_code ?? err?.code ?? '');
      if (!(res.status === 422 && (code === 'email_exists' || code === 'user_already_exists'))) {
        console.error('No se pudo crear la cuenta', res.status, code);
        createFailed = true;
      }
    }
  } catch (e) {
    console.error('No se pudo crear la cuenta', e);
    createFailed = true;
  }

  if (createFailed) {
    // Se deshace el acceso recién agregado para no dejar un correo que nunca podrá entrar
    try {
      await callAsCaller('remove_business_admin', token, { p_business: businessId, p_email: email });
    } catch (e) {
      console.error('No se pudo deshacer el acceso', e);
    }
    return json(502, { message: 'user_create_failed' });
  }

  // 3) Correo para crear la contraseña (solo si la cuenta es nueva)
  let emailSent = false;
  if (accountCreated) {
    let redirect = '';
    try {
      const origin = typeof body?.redirectTo === 'string' ? new URL(body.redirectTo).origin : '';
      if (ALLOWED_ORIGINS.includes(origin)) redirect = body.redirectTo;
    } catch {
      redirect = '';
    }
    try {
      const url = `${SUPABASE_URL}/auth/v1/recover${redirect ? `?redirect_to=${encodeURIComponent(redirect)}` : ''}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
        signal: AbortSignal.timeout(10000),
      });
      emailSent = res.ok;
      if (!res.ok) console.error('El correo de contraseña no salió', res.status);
    } catch (e) {
      console.error('El correo de contraseña no salió', e);
    }
  }

  return json(200, { ok: true, email, role, accountCreated, emailSent });
});
