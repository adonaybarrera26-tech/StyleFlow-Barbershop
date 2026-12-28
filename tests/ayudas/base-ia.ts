// Supabase simulado para el conector de IA: dos negocios, cuentas y pases. Solo entiende lo que el conector usa.
import { crearAtender } from '../../supabase/functions/mcp-negocio/index';

export const URL_BASE = 'https://base.test';
export const CLIENTE = '11111111-1111-4111-8111-111111111111';
export const ESTUDIO = 'aaaaaaaa-0000-4000-8000-000000000001';
export const OTRO = 'bbbbbbbb-0000-4000-8000-000000000002';
export const AHORA = new Date('2027-01-04T18:00:00Z'); // lunes 4 de enero de 2027, 12:00 en Ciudad de México

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
export const pase = (correo: string, extra: object = {}) =>
  `${b64({ alg: 'ES256' })}.${b64({ sub: `u-${correo}`, email: correo, client_id: CLIENTE, role: 'authenticated', ...extra })}.firma`;

export const cita = (id: string, extra: object = {}): any => ({
  id, business_id: ESTUDIO, booking_date: '2027-01-04', time_slot: '19:00', customer_name: 'Ana Ruiz', customer_phone: '5512345678',
  services: [{ id: 's-pole', title: 'Pole', price: 120 }], total_price: 120, total_duration: 60, status: 'pending', folio: 'AAAA',
  professional_id: 'p-naye', location_id: null, created_at: '2027-01-01T00:00:00Z', ...extra
});

const servicio = (id: string, title: string, extra: object = {}): any => ({
  id, business_id: ESTUDIO, title, price: 120, duration_minutes: 60, description: '', location_id: null, capacity: null, professional_id: null, ...extra
});
const persona = (id: string, name: string, extra: object = {}): any => ({
  id, business_id: ESTUDIO, name, title: 'Maestra', location_id: null, work_start: null, work_end: null, break_start: null,
  break_end: null, off_days: null, active: true, ...extra
});

export const crearBase = () => {
  const tablas: Record<string, any[]> = {
    businesses: [
      { id: ESTUDIO, slug: 'estudio', name: 'Estudio Prueba', category: 'estudio', tagline: '', address: 'Calle 1', display_phone: '55 0000 0000' },
      { id: OTRO, slug: 'otro', name: 'Otro Negocio', category: 'spa', tagline: '', address: '', display_phone: '' }
    ],
    settings: [
      { business_id: ESTUDIO, work_start: '09:00', work_end: '20:00', break_start: '14:00', break_end: '15:00', off_days: [0], slot_interval: 60, capacity: 1 }
    ],
    locations: [],
    services: [
      servicio('s-pole', 'Pole', { capacity: 2, professional_id: 'p-naye' }),
      servicio('s-polekids', 'Pole Kids', { capacity: 6, professional_id: 'p-naye' }),
      servicio('s-gelish', 'Gelish manos', { capacity: 1, professional_id: 'p-sarahi', price: 1 }),
      servicio('s-x', 'Secreto de otro', { business_id: OTRO })
    ],
    professionals: [persona('p-naye', 'Nayeli'), persona('p-sarahi', 'Sarahí'), persona('p-ex', 'Exmaestra', { active: false }), persona('p-x', 'Ajena', { business_id: OTRO })],
    class_times: [
      { id: 'c1', business_id: ESTUDIO, service_id: 's-pole', weekday: 1, time_slot: '19:00', professional_id: 'p-naye' },
      { id: 'c2', business_id: ESTUDIO, service_id: 's-pole', weekday: 4, time_slot: '07:00', professional_id: 'p-naye' },
      { id: 'c3', business_id: ESTUDIO, service_id: 's-pole', weekday: 4, time_slot: '20:30', professional_id: 'p-naye' }
    ],
    class_cancellations: [{ id: 'x1', business_id: ESTUDIO, class_time_id: 'c3', class_date: '2027-01-07' }],
    bookings: [cita('b1'), cita('b-otro', { business_id: OTRO, customer_name: 'Clienta Ajena', customer_phone: '5599999999' })]
  };
  const estado = {
    tablas,
    accesos: [
      { slug: 'estudio', email: 'duena@prueba.test', role: 'owner' },
      { slug: 'estudio', email: 'gerente@prueba.test', role: 'manager' },
      { slug: 'estudio', email: 'recepcion@prueba.test', role: 'reception' },
      { slug: 'estudio', email: 'maestra@prueba.test', role: 'teacher' },
      { slug: 'otro', email: 'otra@prueba.test', role: 'owner' }
    ],
    conectados: new Set(['estudio', 'otro']),
    llamadas: [] as { url: string; method: string; body: any; auth: string | null }[],
    registro: [] as { tool: string; result: string; business: string; user: string }[],
    limite: false,
    auth: null as null | ((token: string) => Response | Promise<Response>),
    falla: null as null | string, // parte de la ruta que responde 500
    topePorPagina: 1000
  };

  const responder = async (entrada: any, init: any = {}): Promise<Response> => {
    // R3.7: toda llamada externa lleva su tiempo máximo
    if (!(init.signal instanceof AbortSignal)) throw new Error(`sin tiempo máximo: ${entrada}`);
    const url = new URL(String(entrada));
    const h = new Headers(init.headers);
    const body = init.body ? JSON.parse(init.body) : null;
    estado.llamadas.push({ url: String(entrada), method: init.method ?? 'GET', body, auth: h.get('Authorization') });
    const json = (status: number, x: unknown, extra: Record<string, string> = {}) =>
      new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json', ...extra } });
    if (estado.falla && url.pathname.includes(estado.falla)) return json(500, { message: 'detalle interno' });

    if (url.pathname === '/auth/v1/oauth/userinfo') {
      const token = (h.get('Authorization') ?? '').slice(7);
      if (estado.auth) return estado.auth(token);
      try {
        const p = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
        return json(200, { sub: p.sub, email: p.email, email_verified: true });
      } catch {
        return json(403, { error_code: 'bad_jwt' });
      }
    }
    if (url.pathname === '/rest/v1/rpc/ai_check_access') {
      const a = estado.accesos.find(x => x.slug === body.p_slug && x.email === body.p_email.toLowerCase() && ['owner', 'manager'].includes(x.role));
      const b = tablas.businesses.find(x => x.slug === body.p_slug);
      return json(200, a && b ? { businessId: b.id, connected: estado.conectados.has(body.p_slug) } : null);
    }
    if (url.pathname === '/rest/v1/rpc/ai_begin_call') {
      estado.registro.push({ tool: body.p_tool, result: estado.limite ? 'limit' : 'error', business: body.p_business, user: body.p_user });
      return json(200, { id: estado.registro.length, allowed: !estado.limite });
    }
    if (url.pathname === '/rest/v1/rpc/ai_end_call') {
      estado.registro[body.p_id - 1].result = body.p_result;
      return new Response(null, { status: 204 });
    }
    // Tablas: filtros eq, gte, lte, is; orden por fecha, hora e id; limit, offset y cuenta exacta
    const tabla = url.pathname.replace('/rest/v1/', '');
    let filas = [...(tablas[tabla] ?? [])];
    for (const [k, v] of url.searchParams) {
      if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
      const [op, ...resto] = v.split('.');
      const valor = resto.join('.');
      if (op === 'eq') filas = filas.filter(f => String(f[k]) === valor);
      else if (op === 'gte') filas = filas.filter(f => String(f[k]) >= valor);
      else if (op === 'lte') filas = filas.filter(f => String(f[k]) <= valor);
      else if (op === 'gt') filas = filas.filter(f => String(f[k]) > valor);
      else if (op === 'is') filas = filas.filter(f => String(f[k]) === valor);
      else throw new Error(`filtro no previsto ${k}=${v}`);
    }
    if (url.searchParams.get('order') === 'id.asc') filas.sort((a, b) => (a.id < b.id ? -1 : 1));
    const cuantas = Math.min(Number(url.searchParams.get('limit') ?? 1000), estado.topePorPagina);
    const cuenta = h.get('Prefer') === 'count=exact' ? String(filas.length) : '*';
    return json(200, filas.slice(0, cuantas), { 'content-range': `0-0/${cuenta}` });
  };

  const atender = crearAtender({ url: URL_BASE, serviceKey: 'servicio-de-prueba', clientId: CLIENTE, fetch: responder as typeof fetch, ahora: () => AHORA });
  const pedir = (cuerpo: unknown, { token = pase('duena@prueba.test') as string | null, slug = 'estudio', method = 'POST' } = {}) =>
    atender(
      new Request(`http://interno/mcp-negocio/${slug}`, {
        method, headers: token ? { Authorization: `Bearer ${token}` } : {}, ...(method === 'POST' ? { body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) } : {})
      })
    );
  const usar = async (name: string, args: object = {}, opciones: any = {}) => {
    const res = await pedir({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, opciones);
    const { result } = (await res.json()) as any;
    const texto = result.content[0].text as string;
    // Los errores que la persona debe leer salen como { mensaje, opciones }; los demás, como texto
    const cuerpo = texto.startsWith('{') ? JSON.parse(texto) : { mensaje: texto };
    return { error: result.isError === true, texto, mensaje: cuerpo.mensaje as string, opciones: cuerpo.opciones as string[] | undefined, datos: result.isError ? null : cuerpo };
  };
  return { ...estado, estado, atender, pedir, usar };
};
