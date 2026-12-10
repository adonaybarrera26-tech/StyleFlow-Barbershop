// MCP de DEMO de Balam Logic.
//
// Qué es: un servidor MCP (Model Context Protocol) de solo lectura que deja a Claude, ChatGPT u otra IA
// consultar la agenda, ventas y clientes de UN negocio de prueba: "StyleFlow Barbería" (slug demo-barberia).
//
// Por qué así:
// - Está amarrado a un solo negocio (BUSINESS_ID fijo). Ninguna herramienta recibe un negocio como dato,
//   así que nadie puede pedir datos de otro cliente.
// - Solo lee. No crea, cambia ni borra nada.
// - Los teléfonos de los clientes salen ocultos (solo los últimos 4 dígitos).
// - Se publica SIN verificación JWT porque los conectores de IA llaman a la URL sin llave de Supabase.
//   La versión para clientes reales llevará inicio de sesión (OAuth) y filtrará por el negocio de quien entra.
//
// Protocolo: "Streamable HTTP" sin sesión. Cada POST trae uno o varios mensajes JSON-RPC y se contesta en JSON.
// GET con Accept: text/event-stream responde 405 (no hay canal de eventos), como permite la especificación.

const g: any = globalThis;
const env = (k: string): string => g.Deno?.env?.get?.(k) ?? g.process?.env?.[k] ?? '';

const SUPABASE_URL = env('SUPABASE_URL');
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');
const BUSINESS_ID = 'f28fdec4-44e3-49f4-b832-e0caf3c1024b'; // StyleFlow Barbería (demo-barberia)

const SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const DEFAULT_VERSION = '2025-06-18';

const SERVER_INFO = { name: 'balam-logic-demo', title: 'Balam Logic · Demo barbería', version: '0.1.0' };

const INSTRUCTIONS =
  'Este conector es una DEMO de Balam Logic con datos de ejemplo de "StyleFlow Barbería". ' +
  'Todas las fechas y horas son de la Ciudad de México; usa info_negocio para saber la fecha de hoy antes de ' +
  'interpretar "hoy", "mañana" o "esta semana". Los ingresos son estimados con el precio de las citas reservadas. ' +
  'Los teléfonos de clientes salen ocultos. Contesta en español, breve y en el tono de un asistente del dueño.';

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, accept, authorization, mcp-session-id, mcp-protocol-version',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Expose-Headers': 'mcp-session-id',
};

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// ---------- utilidades ----------

const json = (status: number, body: unknown): Response =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });

// Fecha y hora actuales en Ciudad de México (UTC-6 todo el año desde 2022)
const nowMx = () => {
  const d = new Date(Date.now() - 6 * 3600 * 1000);
  return { date: d.toISOString().slice(0, 10), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
};

const isDate = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T12:00:00Z'));

const dow = (date: string) => new Date(date + 'T12:00:00Z').getUTCDay();
const addDays = (date: string, n: number) =>
  new Date(Date.parse(date + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const maskPhone = (p: string) => (p ? `termina en ${p.slice(-4)}` : '');

const fechaLarga = (date: string) => `${DIAS[dow(date)]} ${date}`;

class ToolError extends Error {}

// ---------- datos (siempre filtrados por BUSINESS_ID) ----------

const serviceHeaders = (): Record<string, string> => {
  const h: Record<string, string> = { apikey: SERVICE_KEY };
  if (SERVICE_KEY.startsWith('eyJ')) h.Authorization = `Bearer ${SERVICE_KEY}`;
  return h;
};

async function rest(path: string): Promise<any[]> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: serviceHeaders() });
  if (!res.ok) throw new Error(`database ${res.status}`);
  return await res.json();
}

const B = `business_id=eq.${BUSINESS_ID}`;

const loadBusiness = async () =>
  (await rest(`businesses?id=eq.${BUSINESS_ID}&select=name,category,tagline,address,display_phone`))[0] ?? {};
const loadSettings = async () =>
  (await rest(`settings?${B}&select=work_start,work_end,break_start,break_end,off_days,slot_interval`))[0] ?? {
    work_start: '10:00', work_end: '20:00', break_start: null, break_end: null, off_days: [0], slot_interval: 30,
  };
const loadServices = () =>
  rest(`services?${B}&select=title,price,duration_minutes,description&order=sort_order.asc,title.asc`);
const loadPros = () =>
  rest(`professionals?${B}&active=eq.true&select=id,name,title,work_start,work_end,break_start,break_end,off_days&order=sort_order.asc,name.asc`);
const loadBookings = () =>
  rest(`bookings?${B}&select=booking_date,time_slot,customer_name,customer_phone,services,total_price,total_duration,status,folio,professional_id&order=booking_date.asc,time_slot.asc&limit=5000`);

const serviceTitles = (b: any): string[] =>
  Array.isArray(b.services) ? b.services.map((s: any) => String(s?.title ?? '')).filter(Boolean) : [];

const statusEs = (s: string) => (s === 'confirmed' ? 'confirmada' : s === 'pending' ? 'pendiente' : s);

function citaView(b: any, prosById: Map<string, string>) {
  return {
    fecha: fechaLarga(b.booking_date),
    hora: b.time_slot,
    cliente: b.customer_name,
    telefono: maskPhone(b.customer_phone),
    servicios: serviceTitles(b),
    total_mxn: b.total_price,
    duracion_min: b.total_duration,
    estado: statusEs(b.status),
    folio: b.folio,
    profesional: b.professional_id ? prosById.get(b.professional_id) ?? 'sin asignar' : 'sin asignar',
  };
}

function findPro(pros: any[], name: unknown) {
  if (name === undefined || name === null || name === '') return null;
  if (typeof name !== 'string') throw new ToolError('El nombre del profesional debe ser texto.');
  const q = norm(name);
  const hit = pros.filter((p) => norm(p.name).includes(q));
  if (hit.length === 0) {
    throw new ToolError(`No encontré a "${name}". El equipo es: ${pros.map((p) => p.name).join(', ')}.`);
  }
  return hit;
}

function dateRange(desde: unknown, hasta: unknown, maxDays: number) {
  const today = nowMx().date;
  const d = desde === undefined || desde === '' ? today : desde;
  if (!isDate(d)) throw new ToolError('"desde" debe tener el formato AAAA-MM-DD.');
  const h = hasta === undefined || hasta === '' ? d : hasta;
  if (!isDate(h)) throw new ToolError('"hasta" debe tener el formato AAAA-MM-DD.');
  if (h < d) throw new ToolError('"hasta" no puede ser antes de "desde".');
  if (daysBetween(d, h) > maxDays) throw new ToolError(`El rango máximo es de ${maxDays} días.`);
  return { desde: d, hasta: h };
}

// ---------- herramientas ----------

type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (args: Record<string, unknown>) => Promise<unknown>;
};

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const NO_ARGS = { type: 'object', properties: {}, additionalProperties: false };

const TOOLS: Tool[] = [
  {
    name: 'info_negocio',
    title: 'Información del negocio',
    description:
      'Datos generales del negocio: nombre, dirección, horario, días de descanso y la fecha y hora actuales en Ciudad de México. Úsala primero para saber qué día es hoy.',
    inputSchema: NO_ARGS,
    run: async () => {
      const [biz, st] = await Promise.all([loadBusiness(), loadSettings()]);
      const now = nowMx();
      return {
        negocio: biz.name,
        giro: biz.category,
        lema: biz.tagline || undefined,
        direccion: biz.address || undefined,
        telefono: biz.display_phone || undefined,
        horario: {
          abre: st.work_start,
          cierra: st.work_end,
          comida: st.break_start && st.break_end ? `${st.break_start} a ${st.break_end}` : 'sin pausa',
          dias_cerrado: (st.off_days ?? []).map((n: number) => DIAS[n]),
          citas_cada_min: st.slot_interval,
        },
        hoy: fechaLarga(now.date),
        hora_actual: fromMin(now.minutes),
        aviso: 'Demo de Balam Logic con datos de ejemplo.',
      };
    },
  },
  {
    name: 'ver_servicios',
    title: 'Servicios y precios',
    description: 'Lista de servicios del negocio con precio en pesos mexicanos, duración y descripción.',
    inputSchema: NO_ARGS,
    run: async () => {
      const sv = await loadServices();
      return {
        servicios: sv.map((s) => ({
          servicio: s.title,
          precio_mxn: s.price,
          duracion_min: s.duration_minutes,
          descripcion: s.description || undefined,
        })),
      };
    },
  },
  {
    name: 'ver_equipo',
    title: 'Equipo y horarios',
    description: 'Profesionales del negocio (barberos), su especialidad, su horario y sus días de descanso.',
    inputSchema: NO_ARGS,
    run: async () => {
      const [pros, st] = await Promise.all([loadPros(), loadSettings()]);
      return {
        equipo: pros.map((p) => ({
          profesional: p.name,
          especialidad: p.title || undefined,
          horario: `${p.work_start ?? st.work_start} a ${p.work_end ?? st.work_end}`,
          descansa: (p.off_days ?? st.off_days ?? []).map((n: number) => DIAS[n]),
        })),
      };
    },
  },
  {
    name: 'ver_agenda',
    title: 'Ver agenda',
    description:
      'Citas de un día o de un rango de fechas (máximo 62 días), ordenadas por fecha y hora. Si no se da "desde", usa hoy; si no se da "hasta", usa el mismo día. Se puede filtrar por profesional.',
    inputSchema: {
      type: 'object',
      properties: {
        desde: { type: 'string', description: 'Fecha inicial, formato AAAA-MM-DD' },
        hasta: { type: 'string', description: 'Fecha final, formato AAAA-MM-DD' },
        profesional: { type: 'string', description: 'Nombre o parte del nombre del profesional (opcional)' },
      },
      additionalProperties: false,
    },
    run: async (a) => {
      const { desde, hasta } = dateRange(a.desde, a.hasta, 62);
      const [bk, pros] = await Promise.all([loadBookings(), loadPros()]);
      const byId = new Map(pros.map((p) => [p.id, p.name]));
      const only = findPro(pros, a.profesional);
      const ids = only ? new Set(only.map((p) => p.id)) : null;
      const rows = bk.filter(
        (b) => b.booking_date >= desde && b.booking_date <= hasta && (!ids || ids.has(b.professional_id)),
      );
      return {
        desde: fechaLarga(desde),
        hasta: fechaLarga(hasta),
        total_citas: rows.length,
        ingreso_estimado_mxn: rows.reduce((s, b) => s + (b.total_price ?? 0), 0),
        citas: rows.map((b) => citaView(b, byId)),
      };
    },
  },
  {
    name: 'citas_por_confirmar',
    title: 'Citas por confirmar',
    description: 'Citas de hoy en adelante que siguen en estado pendiente (el cliente aún no confirma).',
    inputSchema: NO_ARGS,
    run: async () => {
      const today = nowMx().date;
      const [bk, pros] = await Promise.all([loadBookings(), loadPros()]);
      const byId = new Map(pros.map((p) => [p.id, p.name]));
      const rows = bk.filter((b) => b.status === 'pending' && b.booking_date >= today);
      return { total: rows.length, citas: rows.map((b) => citaView(b, byId)) };
    },
  },
  {
    name: 'resumen_ventas',
    title: 'Resumen de ventas',
    description:
      'Resumen de un periodo (máximo 366 días): número de citas, ingreso estimado, ticket promedio, servicios más pedidos, ventas por profesional y por día de la semana.',
    inputSchema: {
      type: 'object',
      properties: {
        desde: { type: 'string', description: 'Fecha inicial, formato AAAA-MM-DD' },
        hasta: { type: 'string', description: 'Fecha final, formato AAAA-MM-DD' },
      },
      required: ['desde', 'hasta'],
      additionalProperties: false,
    },
    run: async (a) => {
      const { desde, hasta } = dateRange(a.desde, a.hasta, 366);
      const [bk, pros] = await Promise.all([loadBookings(), loadPros()]);
      const byId = new Map(pros.map((p) => [p.id, p.name]));
      const rows = bk.filter((b) => b.booking_date >= desde && b.booking_date <= hasta);
      const total = rows.reduce((s, b) => s + (b.total_price ?? 0), 0);

      const porServicio = new Map<string, { veces: number; ingreso: number }>();
      for (const b of rows) {
        for (const s of Array.isArray(b.services) ? b.services : []) {
          const k = String(s?.title ?? 'otro');
          const e = porServicio.get(k) ?? { veces: 0, ingreso: 0 };
          e.veces += 1;
          e.ingreso += Number(s?.price ?? 0);
          porServicio.set(k, e);
        }
      }
      const porPro = new Map<string, { citas: number; ingreso: number }>();
      const porDia = new Map<string, { citas: number; ingreso: number }>();
      for (const b of rows) {
        const k = b.professional_id ? byId.get(b.professional_id) ?? 'sin asignar' : 'sin asignar';
        const e = porPro.get(k) ?? { citas: 0, ingreso: 0 };
        e.citas += 1;
        e.ingreso += b.total_price ?? 0;
        porPro.set(k, e);
        const d = DIAS[dow(b.booking_date)];
        const f = porDia.get(d) ?? { citas: 0, ingreso: 0 };
        f.citas += 1;
        f.ingreso += b.total_price ?? 0;
        porDia.set(d, f);
      }
      const sortDesc = <T extends { ingreso: number }>(m: Map<string, T>) =>
        [...m.entries()].sort((x, y) => y[1].ingreso - x[1].ingreso);
      return {
        periodo: `${fechaLarga(desde)} a ${fechaLarga(hasta)}`,
        citas: rows.length,
        ingreso_estimado_mxn: total,
        ticket_promedio_mxn: rows.length ? Math.round(total / rows.length) : 0,
        clientes_distintos: new Set(rows.map((b) => b.customer_phone)).size,
        servicios: sortDesc(porServicio).map(([servicio, e]) => ({ servicio, veces: e.veces, ingreso_mxn: e.ingreso })),
        por_profesional: sortDesc(porPro).map(([profesional, e]) => ({ profesional, citas: e.citas, ingreso_mxn: e.ingreso })),
        por_dia_semana: sortDesc(porDia).map(([dia, e]) => ({ dia, citas: e.citas, ingreso_mxn: e.ingreso })),
        nota: 'Ingreso estimado con el precio de las citas reservadas, no con lo cobrado.',
      };
    },
  },
  {
    name: 'historial_cliente',
    title: 'Historial de un cliente',
    description:
      'Busca clientes por nombre (o parte del nombre) y da sus visitas, gasto total, servicios favoritos, última visita y próximas citas.',
    inputSchema: {
      type: 'object',
      properties: { nombre: { type: 'string', description: 'Nombre o parte del nombre del cliente' } },
      required: ['nombre'],
      additionalProperties: false,
    },
    run: async (a) => {
      if (typeof a.nombre !== 'string' || norm(a.nombre).length < 2) {
        throw new ToolError('Escribe al menos 2 letras del nombre del cliente.');
      }
      const q = norm(a.nombre);
      const today = nowMx().date;
      const [bk, pros] = await Promise.all([loadBookings(), loadPros()]);
      const byId = new Map(pros.map((p) => [p.id, p.name]));
      const groups = new Map<string, any[]>();
      for (const b of bk) {
        if (!norm(b.customer_name ?? '').includes(q)) continue;
        const list = groups.get(b.customer_phone) ?? [];
        list.push(b);
        groups.set(b.customer_phone, list);
      }
      if (groups.size === 0) return { encontrados: 0, mensaje: `No hay clientes que coincidan con "${a.nombre}".` };
      const clientes = [...groups.values()].slice(0, 5).map((list) => {
        const past = list.filter((b) => b.booking_date <= today);
        const future = list.filter((b) => b.booking_date > today);
        const fav = new Map<string, number>();
        for (const b of past) for (const t of serviceTitles(b)) fav.set(t, (fav.get(t) ?? 0) + 1);
        const last = past.at(-1);
        return {
          cliente: list.at(-1).customer_name,
          telefono: maskPhone(list[0].customer_phone),
          visitas: past.length,
          gasto_total_mxn: past.reduce((s, b) => s + (b.total_price ?? 0), 0),
          primera_visita: past[0] ? fechaLarga(past[0].booking_date) : undefined,
          ultima_visita: last ? fechaLarga(last.booking_date) : undefined,
          dias_desde_ultima_visita: last ? daysBetween(last.booking_date, today) : undefined,
          servicios_favoritos: [...fav.entries()].sort((x, y) => y[1] - x[1]).map(([s, n]) => `${s} (${n})`),
          profesional_habitual: last?.professional_id ? byId.get(last.professional_id) : undefined,
          proximas_citas: future.map((b) => citaView(b, byId)),
        };
      });
      return { encontrados: groups.size, clientes };
    },
  },
  {
    name: 'clientes_sin_volver',
    title: 'Clientes que no han vuelto',
    description:
      'Clientes cuya última visita fue hace más de N días y que no tienen cita próxima. Sirve para invitarlos a regresar.',
    inputSchema: {
      type: 'object',
      properties: {
        dias: { type: 'integer', minimum: 7, maximum: 365, description: 'Días sin venir (por defecto 30)' },
      },
      additionalProperties: false,
    },
    run: async (a) => {
      const dias = a.dias === undefined ? 30 : Number(a.dias);
      if (!Number.isInteger(dias) || dias < 7 || dias > 365) throw new ToolError('"dias" debe ser un número entre 7 y 365.');
      const today = nowMx().date;
      const bk = await loadBookings();
      const groups = new Map<string, any[]>();
      for (const b of bk) {
        const list = groups.get(b.customer_phone) ?? [];
        list.push(b);
        groups.set(b.customer_phone, list);
      }
      const out = [];
      for (const list of groups.values()) {
        const past = list.filter((b) => b.booking_date <= today);
        const hasFuture = list.some((b) => b.booking_date > today);
        if (!past.length || hasFuture) continue;
        const last = past.at(-1);
        const n = daysBetween(last.booking_date, today);
        if (n <= dias) continue;
        out.push({
          cliente: last.customer_name,
          telefono: maskPhone(last.customer_phone),
          ultima_visita: fechaLarga(last.booking_date),
          dias_sin_venir: n,
          visitas: past.length,
          gasto_total_mxn: past.reduce((s, b) => s + (b.total_price ?? 0), 0),
          ultimo_servicio: serviceTitles(last).join(', '),
        });
      }
      out.sort((x, y) => y.gasto_total_mxn - x.gasto_total_mxn);
      return {
        criterio: `más de ${dias} días sin venir y sin cita próxima`,
        total: out.length,
        clientes: out,
        nota: 'En la demo los teléfonos salen ocultos; en la versión real el dueño decide si la IA los ve completos.',
      };
    },
  },
  {
    name: 'horarios_disponibles',
    title: 'Horarios disponibles',
    description:
      'Horarios libres de un día, por profesional, tomando en cuenta su horario, días de descanso y citas ya agendadas. Opcional: servicio (para usar su duración) y profesional.',
    inputSchema: {
      type: 'object',
      properties: {
        fecha: { type: 'string', description: 'Día a revisar, formato AAAA-MM-DD' },
        servicio: { type: 'string', description: 'Nombre del servicio (opcional)' },
        profesional: { type: 'string', description: 'Nombre del profesional (opcional)' },
      },
      required: ['fecha'],
      additionalProperties: false,
    },
    run: async (a) => {
      if (!isDate(a.fecha)) throw new ToolError('"fecha" debe tener el formato AAAA-MM-DD.');
      const fecha = a.fecha;
      const now = nowMx();
      if (fecha < now.date) throw new ToolError('Esa fecha ya pasó.');
      const [st, pros, sv, bk] = await Promise.all([loadSettings(), loadPros(), loadServices(), loadBookings()]);
      const day = dow(fecha);
      if ((st.off_days ?? []).includes(day)) {
        return { fecha: fechaLarga(fecha), cerrado: true, mensaje: `El negocio no abre en ${DIAS[day]}.` };
      }
      let dur = st.slot_interval ?? 30;
      let servicio: string | undefined;
      if (typeof a.servicio === 'string' && a.servicio.trim()) {
        const s = sv.find((x) => norm(x.title).includes(norm(a.servicio as string)));
        if (!s) throw new ToolError(`No encontré el servicio "${a.servicio}". Servicios: ${sv.map((x) => x.title).join(', ')}.`);
        dur = s.duration_minutes;
        servicio = s.title;
      }
      const list = findPro(pros, a.profesional) ?? pros;
      const step = st.slot_interval ?? 30;
      const dayBk = bk.filter((b) => b.booking_date === fecha);
      const result = list.map((p) => {
        const off = p.off_days ?? st.off_days ?? [];
        if (off.includes(day)) return { profesional: p.name, descansa: true, horarios: [] as string[] };
        const start = toMin(p.work_start ?? st.work_start);
        const end = toMin(p.work_end ?? st.work_end);
        const bs = p.break_start ?? st.break_start;
        const be = p.break_end ?? st.break_end;
        const busy = dayBk
          .filter((b) => b.professional_id === p.id || !b.professional_id)
          .map((b) => [toMin(b.time_slot), toMin(b.time_slot) + (b.total_duration ?? step)]);
        if (bs && be) busy.push([toMin(bs), toMin(be)]);
        const free: string[] = [];
        for (let m = start; m + dur <= end; m += step) {
          if (fecha === now.date && m <= now.minutes) continue;
          if (busy.some(([x, y]) => m < y && x < m + dur)) continue;
          free.push(fromMin(m));
        }
        return { profesional: p.name, descansa: false, horarios: free };
      });
      return { fecha: fechaLarga(fecha), servicio, duracion_min: dur, disponibilidad: result };
    },
  },
];

const TOOL_LIST = TOOLS.map(({ name, title, description, inputSchema }) => ({
  name,
  title,
  description,
  inputSchema,
  annotations: { title, ...READ_ONLY },
}));

// ---------- JSON-RPC ----------

const ok = (id: unknown, result: unknown) => ({ jsonrpc: '2.0', id, result });
const fail = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });

async function handleMessage(msg: any): Promise<unknown | null> {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return fail(null, -32600, 'Invalid Request');
  if (typeof msg.method !== 'string') return null; // respuesta del cliente: no se contesta
  if (!('id' in msg) || msg.id === undefined) return null; // notificación: no se contesta
  const id = msg.id;
  const params = msg.params ?? {};

  switch (msg.method) {
    case 'initialize': {
      const asked = params.protocolVersion;
      return ok(id, {
        protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : DEFAULT_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return ok(id, {});
    case 'tools/list':
      return ok(id, { tools: TOOL_LIST });
    case 'resources/list':
      return ok(id, { resources: [] });
    case 'resources/templates/list':
      return ok(id, { resourceTemplates: [] });
    case 'prompts/list':
      return ok(id, { prompts: [] });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) return fail(id, -32602, `Unknown tool: ${params.name}`);
      const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      try {
        const data = await tool.run(args);
        return ok(id, { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
      } catch (e) {
        const text =
          e instanceof ToolError ? e.message : 'No pude leer los datos en este momento. Intenta de nuevo en un minuto.';
        if (!(e instanceof ToolError)) console.error('tool error', params.name, e);
        return ok(id, { content: [{ type: 'text', text }], isError: true });
      }
    }
    default:
      return fail(id, -32601, `Method not found: ${msg.method}`);
  }
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  if (req.method === 'GET') {
    if ((req.headers.get('accept') ?? '').includes('text/event-stream')) return json(405, { error: 'method_not_allowed' });
    return json(200, {
      servidor: SERVER_INFO.title,
      mensaje: 'Servidor MCP de demo de Balam Logic. Agrega esta URL como conector personalizado en tu IA.',
      herramientas: TOOLS.map((t) => t.name),
    });
  }

  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json(400, fail(null, -32700, 'Parse error'));
  }

  if (Array.isArray(body)) {
    if (body.length === 0) return json(400, fail(null, -32600, 'Invalid Request'));
    const out = (await Promise.all(body.map(handleMessage))).filter((r) => r !== null);
    return out.length ? json(200, out) : new Response(null, { status: 202, headers: CORS });
  }

  const res = await handleMessage(body);
  return res === null ? new Response(null, { status: 202, headers: CORS }) : json(200, res);
}

if (g.Deno?.serve) g.Deno.serve(handler);
