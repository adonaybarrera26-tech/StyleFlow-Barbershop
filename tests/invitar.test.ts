// La función de Supabase invite-admin, ejecutada con Deno y fetch simulados. Spec: .kiro/specs/25-maestro-solo-estudios/
// Prueba de protección: si la base rechaza el acceso, no se crea la cuenta ni se manda el correo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

type Atender = (req: Request) => Promise<Response>;

// Carga supabase/functions/invite-admin con un Deno simulado y devuelve la función que atiende cada pedido
const cargar = (llamar: typeof fetch): Atender => {
  const fuente = fs.readFileSync(path.resolve('supabase', 'functions', 'invite-admin', 'index.ts'), 'utf8');
  const code = ts.transpile(fuente, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
  let atender: Atender | undefined;
  const entorno: Record<string, string> = {
    SUPABASE_URL: 'https://base.test',
    SUPABASE_ANON_KEY: 'publica-de-prueba',
    SUPABASE_SERVICE_ROLE_KEY: 'servicio-de-prueba'
  };
  const Deno = { env: { get: (k: string) => entorno[k] }, serve: (f: Atender) => { atender = f; } };
  new Function('Deno', 'fetch', 'console', code)(Deno, llamar, { ...console, error: () => {} });
  assert.ok(atender, 'invite-admin no llamó a Deno.serve');
  return atender;
};

const pedido = (): Request =>
  new Request('https://base.test/functions/v1/invite-admin', {
    method: 'POST',
    headers: { Authorization: 'Bearer sesion-de-prueba', 'Content-Type': 'application/json' },
    body: JSON.stringify({ businessId: '11111111-2222-3333-4444-555555555555', email: 'maestra@prueba.test', role: 'teacher', name: 'Maestra' })
  });

test('R1.2 — si la base responde invalid_role, no se crea la cuenta ni se manda correo', async () => {
  const llamadas: string[] = [];
  const atender = cargar((async (url: string) => {
    llamadas.push(new URL(url).pathname);
    return new Response(JSON.stringify({ code: 'P0001', message: 'invalid_role' }), { status: 400 });
  }) as unknown as typeof fetch);
  const res = await atender(pedido());
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { message: 'invalid_role' });
  assert.deepEqual(llamadas, ['/rest/v1/rpc/add_business_admin']);
});

test('R2.1 — si la base acepta al Maestro, se crea su cuenta y sale su correo', async () => {
  const llamadas: string[] = [];
  const ficha = '99999999-8888-7777-6666-555555555555';
  const atender = cargar((async (url: string) => {
    const ruta = new URL(url).pathname;
    llamadas.push(ruta);
    const cuerpo = ruta.endsWith('add_business_admin') ? { email: 'maestra@prueba.test', role: 'teacher', professionalId: ficha } : {};
    return new Response(JSON.stringify(cuerpo), { status: 200 });
  }) as unknown as typeof fetch);
  const res = await atender(pedido());
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, email: 'maestra@prueba.test', role: 'teacher', accountCreated: true, emailSent: true, professionalId: ficha });
  assert.deepEqual(llamadas, ['/rest/v1/rpc/add_business_admin', '/auth/v1/admin/users', '/auth/v1/recover']);
});

// Spec: .kiro/specs/39-conectar-ia/. La base contesta 403 a un pase de IA (función bloquear_pases_de_ia).
test('R1.3 — con un pase de IA, invite-admin lo manda tal cual a la base y no crea accesos ni cuentas', async () => {
  const llamadas: { ruta: string; sesion: string | null }[] = [];
  const atender = cargar((async (url: string, init?: RequestInit) => {
    llamadas.push({ ruta: new URL(url).pathname, sesion: new Headers(init?.headers).get('Authorization') });
    return new Response(JSON.stringify({ code: 'PT403', message: 'ai_token_not_allowed' }), { status: 403 });
  }) as unknown as typeof fetch);
  const res = await atender(pedido());
  assert.ok(res.status >= 400, `respondió ${res.status}`);
  assert.deepEqual(llamadas, [{ ruta: '/rest/v1/rpc/add_business_admin', sesion: 'Bearer sesion-de-prueba' }]);
});
