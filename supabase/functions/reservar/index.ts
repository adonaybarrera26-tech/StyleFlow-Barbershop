// Recibe una reserva desde el navegador, comprueba con Cloudflare Turnstile que la hizo una persona
// y, solo entonces, llama a create_booking o create_tour_booking en la base de datos.
//
// Por qué existe: sin esto, cualquiera con un script podía apartar citas falsas llamando directo a la
// base de datos. Con esta función de por medio, la base de datos ya no acepta reservas directas del
// público (ver la sección 13 de supabase/schema.sql): todas pasan por aquí y llevan el visto bueno
// de Turnstile.
//
// Se publica SIN verificación JWT porque el navegador solo trae la llave pública; la seguridad está
// en el token de Turnstile, que Cloudflare confirma una sola vez con el secreto de este proyecto.
//
// Necesita el secreto TURNSTILE_SECRET_KEY (Supabase › Edge Functions › Secrets). El secreto nunca
// se escribe en el código ni se manda al navegador.
//
// GET (o HEAD) → revisa que todo esté configurado (no muestra ningún secreto). Responde 200 si la base de datos
//        contesta y el secreto del CAPTCHA está puesto, y 503 si algo falla: así un monitor de caídas
//        (UptimeRobot) avisa con solo revisar el código de respuesta.
// POST → { kind: 'booking' | 'tour', token, args: { p_... } } y responde lo mismo que la base de datos
//        (el id de la reserva, o el error con el mismo texto de siempre: slot_taken, rate_limited...).
//        Si Turnstile no aprueba: 400 con message = captcha_failed (o captcha_required si no hay token).

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const TURNSTILE_SECRET = Deno.env.get('TURNSTILE_SECRET_KEY') ?? '';

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Solo se pasan a la base de datos los parámetros que cada función conoce
const PARAMS: Record<string, { rpc: string; keys: string[] }> = {
  booking: {
    rpc: 'create_booking',
    keys: ['p_business', 'p_name', 'p_phone', 'p_service_ids', 'p_date', 'p_time_slot', 'p_location', 'p_waiver', 'p_professional'],
  },
  tour: {
    rpc: 'create_tour_booking',
    keys: ['p_business', 'p_name', 'p_phone', 'p_departure', 'p_adults', 'p_children', 'p_waiver'],
  },
};

// La llave de servicio puede ser un JWT (eyJ...) o una llave nueva (sb_secret_...): esta última va solo en apikey
const serviceHeaders = (): Record<string, string> => {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, 'Content-Type': 'application/json' };
  if (SERVICE_KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  return headers;
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  if (req.method === 'GET' || req.method === 'HEAD') {
    let databaseOk = false;
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/businesses?select=id&limit=1`, { headers: serviceHeaders() });
      databaseOk = res.ok;
    } catch {
      databaseOk = false;
    }
    const secretSet = TURNSTILE_SECRET.length > 0;
    return json(databaseOk && secretSet ? 200 : 503, { captcha_secret_set: secretSet, database_ok: databaseOk });
  }

  if (req.method !== 'POST') return json(405, { message: 'method_not_allowed' });

  // Si falta algo de la configuración, se rechaza todo (nunca se deja pasar sin revisar)
  if (!TURNSTILE_SECRET || !SERVICE_KEY || !SUPABASE_URL) return json(503, { message: 'captcha_unavailable' });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json(400, { message: 'bad_request' });
  }

  const spec = typeof body?.kind === 'string' ? PARAMS[body.kind] : undefined;
  if (!spec || typeof body?.args !== 'object' || body.args === null) return json(400, { message: 'bad_request' });

  const token = typeof body.token === 'string' ? body.token : '';
  if (!token || token.length > 2048) return json(400, { message: 'captcha_required' });

  // Confirma el token con Cloudflare. No se manda la IP: el token ya está atado a la llave del sitio
  // y se usa una sola vez, y la IP que ve esta función puede no ser la misma (IPv4/IPv6) con la que
  // se resolvió el reto, lo que rechazaría a personas reales.
  let verdict: any;
  try {
    const res = await fetch(SITEVERIFY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: TURNSTILE_SECRET, response: token }),
      signal: AbortSignal.timeout(8000),
    });
    verdict = await res.json();
  } catch (e) {
    console.error('No se pudo confirmar Turnstile', e);
    return json(503, { message: 'captcha_unavailable' });
  }
  if (!verdict?.success) {
    // Los códigos de error de Cloudflare no son secretos y ayudan a diagnosticar (invalid-input-secret, timeout-or-duplicate...)
    return json(400, { message: 'captcha_failed', detail: verdict?.['error-codes'] ?? [] });
  }

  const params: Record<string, unknown> = {};
  for (const key of spec.keys) {
    if (body.args[key] !== undefined) params[key] = body.args[key];
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${spec.rpc}`, {
      method: 'POST',
      headers: serviceHeaders(),
      body: JSON.stringify(params),
    });
    // Se devuelve tal cual lo que contestó la base de datos (id de la reserva o el error de siempre)
    return new Response(await res.text(), {
      status: res.status,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('No se pudo llamar a la base de datos', e);
    return json(502, { message: 'database_unavailable' });
  }
});
