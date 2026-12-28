// Pantalla /conectar-ia: autorizar a Claude. Spec: .kiro/specs/39-conectar-ia/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createAIAuth, isClaudeUrl, readAuthorizationId } from '../services/conectarIA';

const leer = (...p: string[]) => fs.readFileSync(path.resolve(...p), 'utf8');
const pantalla = leer('pages', 'ConectarIA.tsx');
const CLIENTE = 'cliente-claude';
const VUELTA = 'https://claude.ai/api/mcp/auth_callback';
const contesta = (status: number, body: unknown, pedidos: any[] = []) =>
  (async (url: string, init: any) => {
    pedidos.push({ url, ...init });
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
const sinRed = (async () => { throw new Error('sin red'); }) as unknown as typeof fetch;
const con = (red: typeof fetch, clientId = CLIENTE) => createAIAuth({ url: 'https://base.test', anonKey: 'publica', clientId }, red);
const loadAuthorization = (id: string, tok: string, red: typeof fetch, cliente: string) => con(red, cliente).load(id, tok);
const decideAuthorization = (id: string, tok: string, accion: 'approve' | 'deny', red: typeof fetch) => con(red).decide(id, tok, accion);
const signInForAI = (correo: string, clave: string, red: typeof fetch) => con(red).signIn(correo, clave);
const endAISession = (tok: string, red: typeof fetch) => con(red).endSession(tok);
const detalle = (extra: object = {}) => ({ authorization_id: 'a', client: { id: CLIENTE, name: 'Claude' }, redirect_uri: VUELTA, user: { email: 'duena@prueba.test' }, ...extra });

test('R2.2, R2.7 — siempre empieza pidiendo la contraseña y no usa la sesión del panel ni guarda la suya', () => {
  assert.match(pantalla, /useState<View>\(!IA_CLIENT_ID \? 'off' : authorizationId \? 'login' : 'expired'\)/);
  for (const codigo of [pantalla, leer('services', 'conectarIA.ts')]) {
    assert.doesNotMatch(codigo, /localStorage|sessionStorage|document\.cookie|getAccessToken|from '(\.\.?\/)+(services\/)?supabase'/);
  }
  // La decisión solo se manda con el token de esta pantalla
  assert.match(pantalla, /if \(busy \|\| !authorizationId \|\| !token\.current\) return;/);
});

test('R2.3 — antes de los botones dice con qué cuenta, qué podrá ver, que no cambia nada, a dónde va la información y a dónde regresa', () => {
  const antes = pantalla.slice(pantalla.indexOf("view === 'ask'"), pantalla.indexOf("decide('approve')"));
  for (const parte of ['{account}', 'CAN.map', 'No podrá crear, cambiar ni cancelar nada', 'se mandan a Anthropic, la empresa de Claude', '{returnsTo}']) {
    assert.ok(antes.includes(parte), parte);
  }
  assert.match(pantalla, /Ver tus ingresos estimados/);
});

test('R2.4 — Permitir y No permitir mandan la decisión y regresan a la dirección que da Supabase', async () => {
  for (const accion of ['approve', 'deny'] as const) {
    const pedidos: any[] = [];
    const r = await decideAuthorization('abc12345', 'tok', accion, contesta(200, { redirect_url: `${VUELTA}?code=1` }, pedidos));
    assert.deepEqual(r, { kind: 'redirect', url: `${VUELTA}?code=1` });
    assert.match(pedidos[0].url, /\/auth\/v1\/oauth\/authorizations\/abc12345\/consent$/);
    assert.deepEqual([pedidos[0].method, JSON.parse(pedidos[0].body), pedidos[0].headers.Authorization], ['POST', { action: accion }, 'Bearer tok']);
  }
});

test('R2.4, R2.6 — solo regresa a claude.ai, también si ya había autorizado antes', async () => {
  for (const mala of ['https://claude.ai.malo.test/x', 'https://malo.test/?u=https://claude.ai', 'http://claude.ai/x', 'javascript:alert(1)', 'https://claude.ai@malo.test/', '', null, 7]) {
    assert.equal(isClaudeUrl(mala), false, String(mala));
    assert.deepEqual(await decideAuthorization('abc12345', 't', 'approve', contesta(200, { redirect_url: mala })), { kind: 'expired' });
    assert.deepEqual(await loadAuthorization('abc12345', 't', contesta(200, { redirect_url: mala }), CLIENTE), { kind: 'expired' });
  }
  assert.deepEqual(await loadAuthorization('abc12345', 't', contesta(200, { redirect_url: VUELTA }), CLIENTE), { kind: 'redirect', url: VUELTA });
});

test('R2.5 — vencida, de otra aplicación, con otra dirección de regreso o sin configurar: no hay botón de permitir', async () => {
  assert.deepEqual(await loadAuthorization('abc12345', 't', contesta(200, detalle()), CLIENTE), { kind: 'ask', email: 'duena@prueba.test', returnsTo: 'claude.ai' });
  const casos: [string, Promise<unknown>][] = [
    ['vencida', loadAuthorization('abc12345', 't', contesta(404, {}), CLIENTE)],
    ['otra aplicación', loadAuthorization('abc12345', 't', contesta(200, detalle({ client: { id: 'otra' } })), CLIENTE)],
    ['otro regreso', loadAuthorization('abc12345', 't', contesta(200, detalle({ redirect_uri: 'https://malo.test' })), CLIENTE)],
    ['sin configurar', loadAuthorization('abc12345', 't', contesta(200, detalle({ client: { id: '' } })), '')]
  ];
  for (const [nombre, r] of casos) assert.deepEqual(await r, { kind: 'expired' }, nombre);
  assert.match(pantalla, /Este enlace ya no sirve\. Vuelve a Claude y toca Conectar otra vez\./);
});

test('R2.5 — el número de autorización de la dirección se revisa', () => {
  assert.equal(readAuthorizationId('?authorization_id=abcDEF_123-x'), 'abcDEF_123-x');
  for (const malo of ['', '?authorization_id=', '?authorization_id=../../user', '?authorization_id=a%2Fb%2Fc%2Fd%2Fe', `?authorization_id=${'a'.repeat(129)}`, '?otra=1']) {
    assert.equal(readAuthorizationId(malo), null, malo);
  }
});

test('Sin internet o con Supabase caído se puede reintentar: no dice que el enlace ya no sirve ni que la contraseña está mal', async () => {
  for (const red of [sinRed, contesta(500, {}), contesta(429, {})]) {
    assert.deepEqual(await loadAuthorization('abc12345', 't', red, CLIENTE), { kind: 'network' });
    assert.deepEqual(await decideAuthorization('abc12345', 't', 'approve', red), { kind: 'network' });
    assert.deepEqual(await signInForAI('a@b.mx', 'x', red), { ok: false, reason: 'network' });
  }
  assert.deepEqual(await signInForAI('a@b.mx', 'x', contesta(400, {})), { ok: false, reason: 'credentials' });
  await endAISession('t', sinRed); // no truena
});

test('R2.7 — al terminar cierra solo su sesión, y antes de regresar a Claude', async () => {
  const pedidos: any[] = [];
  await endAISession('tok', contesta(204, null, pedidos));
  assert.match(pedidos[0].url, /\/auth\/v1\/logout\?scope=local$/);
  const fin = pantalla.slice(pantalla.indexOf('const finish = async'), pantalla.indexOf('const enter = async'));
  const cierra = fin.indexOf('await closeSession();');
  const regresa = fin.indexOf('window.location.replace(result.url)');
  assert.ok(cierra > 0 && regresa > cierra, 'debe cerrar su sesión y luego regresar');
});

test('Ninguna llamada se queda esperando para siempre', async () => {
  const pedidos: any[] = [];
  const red = contesta(200, { access_token: 't', redirect_url: VUELTA }, pedidos);
  await signInForAI('a@b.mx', 'x', red);
  await loadAuthorization('abc12345', 't', red, CLIENTE);
  await decideAuthorization('abc12345', 't', 'approve', red);
  await endAISession('t', red);
  assert.equal(pedidos.length, 4);
  for (const p of pedidos) assert.ok(p.signal instanceof AbortSignal, p.url);
});

test('R5.7 — la contraseña y el token van en el cuerpo o en el encabezado, nunca en la dirección', async () => {
  const pedidos: any[] = [];
  await signInForAI('a@b.mx', 'secreta', contesta(200, { access_token: 'tok' }, pedidos));
  await loadAuthorization('abc12345', 'tok', contesta(200, detalle(), pedidos), CLIENTE);
  for (const p of pedidos) assert.doesNotMatch(p.url, /secreta|tok$|a@b/);
  assert.deepEqual(JSON.parse(pedidos[0].body), { email: 'a@b.mx', password: 'secreta' });
});

test('La dirección fija va antes que la de los negocios, y ningún negocio puede llamarse así', () => {
  const app = leer('App.tsx');
  assert.ok(app.indexOf('path="/conectar-ia"') > 0 && app.indexOf('path="/conectar-ia"') < app.indexOf('path="/:slug"'));
  assert.match(leer('supabase', 'schema.sql'), /slug not in \('admin', 'api', 'app', 'assets', 'conectar-ia'\)/);
});
