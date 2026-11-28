// Recibe los mensajes que le escriben al bot de Telegram y se los pasa a la base de datos:
// la función telegram_handle_update decide qué hacer (conectar el chat con un negocio o contestar).
//
// Se publica SIN verificación JWT porque Telegram no manda uno. La seguridad está en el secreto
// que Telegram manda en la cabecera x-telegram-bot-api-secret-token: la base de datos lo compara
// con el guardado en Vault y, si no coincide, no hace nada.
//
// Si cambias de proyecto de Supabase, vuelve a publicarla y a conectar el bot (ver README).

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const API_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('ok');

  const secret = req.headers.get('x-telegram-bot-api-secret-token') ?? '';

  let update: unknown;
  try {
    update = await req.json();
  } catch {
    return new Response('ok');
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/telegram_handle_update`, {
      method: 'POST',
      headers: { apikey: API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_secret: secret, p_update: update }),
    });
    if (!res.ok) console.error('telegram_handle_update falló', res.status, await res.text());
  } catch (e) {
    console.error('No se pudo llamar a la base de datos', e);
  }

  // Siempre 200: si no, Telegram reintenta el mismo mensaje una y otra vez
  return new Response('ok');
});
