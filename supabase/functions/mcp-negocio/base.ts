// Lectura de la base para el conector de IA. Usa la llave de servicio (salta las reglas RLS), así que TODA consulta lleva
// el business_id del negocio que ya se autorizó: las herramientas reciben un Lector ya amarrado a él y no pueden elegir otro.
import type { BusinessLocation, BusinessSettings, ClassCancellation, ClassTime, Professional, Service } from '../../../types';

export interface Entorno {
  url: string;
  serviceKey: string;
  clientId: string;
  fetch: typeof fetch;
  ahora: () => Date;
}

// Error que la persona sí debe leer (los demás se cambian por un texto general)
// Sale como JSON: las opciones son nombres escritos por personas y van como datos, no como texto suelto (R5.2).
export class ToolError extends Error {
  constructor(message: string, readonly opciones?: string[]) {
    super(message);
  }
}

const TIEMPO_MAXIMO_MS = 8000;
const PAGINA = 1000;
export const MAX_CITAS = 10000;

const encabezados = (env: Entorno): Record<string, string> => {
  const h: Record<string, string> = { apikey: env.serviceKey, 'Content-Type': 'application/json' };
  if (env.serviceKey.startsWith('eyJ')) h.Authorization = `Bearer ${env.serviceKey}`;
  return h;
};

export const llamar = async (env: Entorno, fn: string, body: Record<string, unknown>): Promise<any> => {
  const res = await env.fetch(`${env.url}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: encabezados(env), body: JSON.stringify(body), signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS)
  });
  if (!res.ok) throw new Error(`rpc ${fn} ${res.status}`);
  const texto = await res.text();
  return texto ? JSON.parse(texto) : null;
};

export interface Cita {
  id: string;
  fecha: string; // AAAA-MM-DD
  hora: string; // HH:MM
  cliente: string;
  celular: string;
  servicios: { id: string; title: string; price: number }[];
  total: number;
  duracion: number;
  estado: string;
  folio: string;
  professionalId: string | null;
  locationId: string | null;
  creada: string;
}

const aCita = (r: any): Cita => ({
  id: r.id,
  fecha: r.booking_date,
  hora: r.time_slot,
  cliente: String(r.customer_name ?? ''),
  celular: String(r.customer_phone ?? ''),
  servicios: (Array.isArray(r.services) ? r.services : []).map((s: any) => ({
    id: String(s?.id ?? ''), title: String(s?.title ?? 'otro'), price: Number(s?.price ?? 0)
  })),
  total: Number(r.total_price ?? 0),
  duracion: Number(r.total_duration ?? 0),
  estado: r.status,
  folio: String(r.folio ?? ''),
  professionalId: r.professional_id ?? null,
  locationId: r.location_id ?? null,
  creada: String(r.created_at ?? '')
});

const horario = (r: any) => ({
  workStartTime: r.work_start ?? null,
  workEndTime: r.work_end ?? null,
  breakStartTime: r.break_start ?? null,
  breakEndTime: r.break_end ?? null,
  offDays: Array.isArray(r.off_days) ? r.off_days : null
});

const SETTINGS_DEFAULT: BusinessSettings = {
  workStartTime: '10:00', workEndTime: '20:00', breakStartTime: null, breakEndTime: null, offDays: [0], slotInterval: 30,
  maxBookingsPerPhone: 3, capacity: 1, waiverEnabled: false, waiverText: '', googleReviewUrl: ''
};

export type Lector = ReturnType<typeof crearLector>;

export const crearLector = (env: Entorno, businessId: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(businessId)) throw new Error('businessId inválido');
  const mio = `business_id=eq.${businessId}`;

  const leer = async (ruta: string, contar = false): Promise<{ filas: any[]; total: number }> => {
    const res = await env.fetch(`${env.url}/rest/v1/${ruta}`, {
      headers: { ...encabezados(env), ...(contar ? { Prefer: 'count=exact' } : {}) },
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS)
    });
    if (!res.ok) throw new Error(`lectura ${ruta.split('?')[0]} ${res.status}`);
    const total = Number((res.headers.get('content-range') ?? '').split('/')[1]);
    return { filas: await res.json(), total };
  };
  const todas = async (ruta: string): Promise<any[]> => (await leer(ruta)).filas;

  return {
    ahora: env.ahora,

    negocio: async () => {
      const fila = (await todas(`businesses?id=eq.${businessId}&select=name,category,tagline,address,display_phone`))[0];
      if (!fila) throw new Error('negocio no encontrado');
      return fila as { name: string; category: string; tagline: string; address: string; display_phone: string };
    },

    ajustes: async (): Promise<BusinessSettings> => {
      const r = (await todas(`settings?${mio}&select=work_start,work_end,break_start,break_end,off_days,slot_interval,capacity`))[0];
      if (!r) return SETTINGS_DEFAULT;
      const h = horario(r);
      return {
        ...SETTINGS_DEFAULT,
        workStartTime: r.work_start, workEndTime: r.work_end, breakStartTime: h.breakStartTime, breakEndTime: h.breakEndTime,
        offDays: h.offDays ?? [], slotInterval: r.slot_interval, capacity: r.capacity ?? 1
      };
    },

    // Todas, en su orden: las ocultas solo sirven para poner nombre a sus citas
    sucursales: async (): Promise<BusinessLocation[]> =>
      (await todas(`locations?${mio}&select=*&order=sort_order.asc,created_at.asc`)).map(r => ({
        id: r.id, name: r.name, address: r.address || '', mapsUrl: '', capacity: r.capacity ?? null, ...horario(r),
        slotInterval: r.slot_interval ?? null, sortOrder: r.sort_order ?? 0, active: r.active !== false
      })),

    servicios: async (): Promise<Service[]> =>
      (await todas(
        `services?${mio}&select=id,title,price,duration_minutes,description,location_id,capacity,professional_id&order=sort_order.asc,created_at.asc`
      )).map(r => ({
        id: r.id, title: r.title, price: r.price, durationMinutes: r.duration_minutes, description: r.description || '',
        locationId: r.location_id ?? null, capacity: r.capacity ?? null, professionalId: r.professional_id ?? null
      })),

    // También los ocultos, para poner nombre a citas viejas
    equipo: async (): Promise<Professional[]> =>
      (await todas(`professionals?${mio}&select=*&order=sort_order.asc,created_at.asc`)).map(r => ({
        id: r.id, name: r.name, title: r.title || '', photoUrl: '', locationId: r.location_id ?? null, ...horario(r),
        sortOrder: r.sort_order ?? 0, active: r.active !== false
      })),

    clasesFijas: async (): Promise<ClassTime[]> =>
      (await todas(`class_times?${mio}&select=id,service_id,weekday,time_slot,professional_id&order=weekday.asc,time_slot.asc`)).map(r => ({
        id: r.id, serviceId: r.service_id, weekday: r.weekday, timeSlot: r.time_slot, professionalId: r.professional_id
      })),

    canceladas: async (desde: string): Promise<ClassCancellation[]> =>
      (await todas(`class_cancellations?${mio}&class_date=gte.${desde}&select=id,class_time_id,class_date&order=class_date.asc,id.asc`)).map(
        r => ({ id: r.id, classTimeId: r.class_time_id, classDate: r.class_date })
      ),

    // Todas las citas del rango. Avanza por id (no por posición): si alguien aparta o cancela mientras se lee, no se salta
    // ni se repite ninguna. Al final se ordenan por fecha y hora.
    citas: async (rango: { desde?: string; hasta?: string } = {}): Promise<Cita[]> => {
      const filtro =
        (rango.desde ? `&booking_date=gte.${rango.desde}` : '') + (rango.hasta ? `&booking_date=lte.${rango.hasta}` : '');
      const ruta =
        `bookings?${mio}${filtro}&select=id,booking_date,time_slot,customer_name,customer_phone,services,total_price,` +
        `total_duration,status,folio,professional_id,location_id,created_at&order=id.asc&limit=${PAGINA}`;
      const primera = await leer(ruta, true);
      if (!Number.isInteger(primera.total)) throw new Error('la base no dijo cuántas citas hay');
      if (primera.total > MAX_CITAS) {
        throw new ToolError(
          'Son demasiadas citas para dar una respuesta completa.' + (rango.desde ? ' Pide un periodo más corto.' : '')
        );
      }
      const filas = primera.filas;
      // Si no cupieron en la primera, se sigue hasta una página vacía (no hasta juntar el total: puede cambiar mientras se lee)
      if (filas.length < primera.total) {
        for (;;) {
          const { filas: mas } = await leer(`${ruta}&id=gt.${filas[filas.length - 1].id}`);
          if (mas.length === 0) break;
          filas.push(...mas);
          if (filas.length > MAX_CITAS) throw new ToolError('Son demasiadas citas para dar una respuesta completa.');
        }
      }
      const orden = (c: Cita) => `${c.fecha} ${c.hora} ${c.id}`;
      return filas.map(aCita).sort((a, b) => (orden(a) < orden(b) ? -1 : 1));
    }
  };
};
