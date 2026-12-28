// Las consultas del conector de IA. Todas son de lectura y todas usan el Lector del negocio que ya se autorizó.
// Las reglas de horarios, clases y clientas son las mismas funciones que usa la app (services/), no copias.
import type { Booking, BusinessLocation, ClassCancellation, ClassTime, Professional, Service } from '../../../types';
import { fixedDaySlots, openDaySlots, prosAt, type DayBooking } from '../../../services/disponibilidad';
import {
  addDaysKey, classLocationOf, classSlotsFor, esTime, hasFixedTimes, isCancelledClassBooking, mexicoNow, sortClassTimes, weekdayOf
} from '../../../services/classes';
import { effectiveSchedule } from '../../../services/slots';
import { isLapsed, summarizeCustomers, type CustomerSummary } from '../../../services/customers';
import { ToolError, type Cita, type Lector } from './base';

export interface Herramienta {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (db: Lector, a: Record<string, unknown>) => Promise<unknown>;
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MAX_LISTA = 200;
// La página de reservas ofrece hoy y los 13 días siguientes
const DIAS_EN_LA_PAGINA = 14;

// ---------- textos y fechas ----------

// Todo texto escrito por personas sale en una línea y recortado
export const limpio = (v: unknown, largo = 80): string => {
  const t = String(v ?? '').replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim();
  const letras = Array.from(t);
  return letras.length <= largo ? t : letras.slice(0, largo - 1).join('') + '…';
};
// Nombre de una clienta. Si alguien escribió ahí un celular, también se tapa (R5.1)
const persona = (v: unknown): string => limpio(
  // NFKC convierte los dígitos "anchos" o con adornos en dígitos normales
  String(v ?? '').normalize('NFKC').replace(/\p{Nd}(?:[^\p{L}\p{Nd}]*\p{Nd}){7,}/gu, m => `…${m.replace(/[^\p{Nd}]/gu, '').slice(-4)}`)
);
const largo = (v: unknown): string | undefined => limpio(v, 300) || undefined;
const norm = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const ultimos4 = (celular: string): string => `termina en ${celular.replace(/\D/g, '').slice(-4)}`;
const fechaLarga = (f: string): string => `${DIAS[weekdayOf(f)]} ${f}`;
const esFecha = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) &&
  new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;
const diasEntre = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

const rango = (desde: unknown, hasta: unknown, hoy: string, maximo: number): { desde: string; hasta: string } => {
  const d = desde === undefined || desde === '' ? hoy : desde;
  if (!esFecha(d)) throw new ToolError('"desde" debe ser una fecha AAAA-MM-DD.');
  const h = hasta === undefined || hasta === '' ? d : hasta;
  if (!esFecha(h)) throw new ToolError('"hasta" debe ser una fecha AAAA-MM-DD.');
  if (h < d) throw new ToolError('"hasta" no puede ser antes de "desde".');
  if (diasEntre(d, h) + 1 > maximo) throw new ToolError(`El periodo máximo es de ${maximo} días.`);
  return { desde: d, hasta: h };
};

// Lo que se llama así: si uno coincide completo, ese; si no, los que lo contienen
const buscar = <T>(lista: T[], nombre: (x: T) => string, pedido: unknown, que: string): T[] => {
  if (typeof pedido !== 'string' || !norm(pedido)) throw new ToolError(`Escribe el nombre: ${que}.`);
  const q = norm(pedido);
  const exactos = lista.filter(x => norm(nombre(x)) === q);
  const hallados = exactos.length ? exactos : lista.filter(x => norm(nombre(x)).includes(q));
  if (hallados.length === 0) {
    throw new ToolError(`No encontré ese nombre en ${que}.`, lista.map(x => limpio(nombre(x))).slice(0, 60));
  }
  return hallados;
};

// ---------- citas ----------

const nombres = (equipo: Professional[]): Map<string, string> => new Map(equipo.map(p => [p.id, limpio(p.name)]));

// Con la forma que usan las reglas de la app. El mediodía sin zona horaria conserva el día.
const aBooking = (c: Cita): Booking =>
  ({
    id: c.id, customerName: c.cliente, customerPhone: c.celular,
    selectedServices: c.servicios as unknown as Service[], serviceIds: c.servicios.map(s => s.id).filter(Boolean),
    totalPrice: c.total, totalDuration: c.duracion, date: `${c.fecha}T12:00:00`, timeSlot: c.hora, createdAt: c.creada,
    locationId: c.locationId, professionalId: c.professionalId
  }) as Booking;

const aDayBooking = (c: Cita): DayBooking => ({
  dateKey: c.fecha, timeSlot: c.hora, totalDuration: c.duracion,
  ...(c.servicios.some(s => s.id) ? { serviceIds: c.servicios.map(s => s.id).filter(Boolean) } : {}),
  professionalId: c.professionalId, locationId: c.locationId
});

interface ContextoCita {
  equipo: Map<string, string>;
  sucursales: BusinessLocation[]; // también las ocultas
  clases: ClassTime[];
  canceladas: ClassCancellation[];
}

const activas = (sucursales: BusinessLocation[]): BusinessLocation[] => sucursales.filter(l => l.active);

const verCita = (c: Cita, x: ContextoCita) => ({
  fecha: fechaLarga(c.fecha),
  hora: esTime(c.hora),
  clienta: persona(c.cliente),
  celular: ultimos4(c.celular),
  servicios: c.servicios.map(s => limpio(s.title)),
  total_mxn: c.total,
  estado: c.estado === 'confirmed' ? 'confirmada' : 'por confirmar',
  con: c.professionalId ? x.equipo.get(c.professionalId) ?? 'sin asignar' : 'sin asignar',
  ...(x.sucursales.length > 1 ? { sucursal: limpio(x.sucursales.find(l => l.id === c.locationId)?.name ?? 'sin sucursal') } : {}),
  folio: limpio(c.folio, 10),
  ...(isCancelledClassBooking(aBooking(c), x.clases, x.canceladas)
    ? { atencion: 'La clase está cancelada ese día, pero la cita sigue apartada.' }
    : {})
});

const contexto = async (db: Lector, desde: string): Promise<ContextoCita & { todoElEquipo: Professional[] }> => {
  const [equipo, sucursales, clases, canceladas] = await Promise.all([
    db.equipo(), db.sucursales(), db.clasesFijas(), db.canceladas(desde)
  ]);
  return { todoElEquipo: equipo, equipo: nombres(equipo), sucursales, clases, canceladas };
};

const recorte = <T>(lista: T[]): { lista: T[]; aviso?: string } =>
  lista.length <= MAX_LISTA
    ? { lista }
    : { lista: lista.slice(0, MAX_LISTA), aviso: `Son ${lista.length}; aquí van las primeras ${MAX_LISTA}. Pide menos días para verlas todas.` };

// ---------- clientas ----------

// Las reglas del panel (services/customers.ts) usan la fecha del aparato: se les da la de Ciudad de México
const clientas = (citas: Cita[], hoy: string): CustomerSummary[] => {
  const [y, m, d] = hoy.split('-').map(Number);
  return summarizeCustomers(citas.map(aBooking), new Date(y, m - 1, d, 12));
};
const claveDe = (celular: string): string => celular.replace(/\D/g, '').slice(-10);

// ---------- horarios de un servicio en un día ----------

interface Dia {
  fecha: string;
  ahora: { todayKey: string; nowMinutes: number };
  servicios: Service[];
  equipo: Professional[];
  sucursales: BusinessLocation[];
  clases: ClassTime[];
  canceladas: ClassCancellation[];
  citas: DayBooking[];
  ajustes: Awaited<ReturnType<Lector['ajustes']>>;
}

const horasDeClase = (s: Service, dia: Dia, pro?: Professional) => {
  const donde = classLocationOf(s, dia.sucursales.map(l => l.id));
  const lugar = donde.ok ? donde.locationId : null;
  // Como en la página: solo quien atiende en la sucursal de la clase
  const activos = prosAt(dia.equipo, lugar).map(p => p.id);
  const horas = classSlotsFor(
    s.id, dia.fecha, dia.clases, dia.canceladas, activos, dia.ahora.todayKey, dia.ahora.nowMinutes, donde, lugar
  );
  const libres = fixedDaySlots({ dateKey: dia.fecha, service: s, classSlots: horas, bookings: dia.citas, professionals: dia.equipo });
  const deEse = (id: string) => !pro || pro.id === id;
  const maestro = (id: string) => limpio(dia.equipo.find(p => p.id === id)?.name ?? 'sin asignar');
  const canceladas = donde.ok
    ? sortClassTimes(dia.clases).filter(
        c =>
          c.serviceId === s.id && c.weekday === weekdayOf(dia.fecha) && deEse(c.professionalId) && activos.includes(c.professionalId) &&
          dia.canceladas.some(x => x.classTimeId === c.id && x.classDate === dia.fecha)
      )
    : [];
  return {
    horarios: horas.filter(h => deEse(h.professionalId)).map(h => ({
      hora: esTime(h.timeSlot),
      con: maestro(h.professionalId),
      lugares_libres: libres.find(l => l.time === h.timeSlot && l.pro?.id === h.professionalId)?.free ?? 0,
      lugares_en_total: s.capacity ?? 1
    })),
    canceladas: canceladas.map(c => ({ hora: esTime(c.timeSlot), con: maestro(c.professionalId), estado: 'cancelada ese día' }))
  };
};

// Por qué una clase fija no tiene horas ese día. Cada motivo se dice distinto: "sin clase" solo si de verdad no cae ese día.
const porQueNoHay = (s: Service, dia: Dia, pro: Professional | undefined, dias: string[]): string => {
  const deEseDia = dia.clases.filter(c => c.serviceId === s.id && c.weekday === weekdayOf(dia.fecha));
  if (deEseDia.length === 0) return `Sin clase ese día. Se da en: ${dias.join(', ')}.`;
  const donde = classLocationOf(s, dia.sucursales.map(l => l.id));
  const atienden = new Set(prosAt(dia.equipo, donde.ok ? donde.locationId : null).map(p => p.id));
  const conMaestra = deEseDia.filter(c => atienden.has(c.professionalId));
  if (conMaestra.length === 0) return 'Hay clase ese día, pero su maestra está oculta o atiende en otra sucursal: la página no la ofrece.';
  const sinCancelar = conMaestra.filter(c => !dia.canceladas.some(x => x.classTimeId === c.id && x.classDate === dia.fecha));
  if (sinCancelar.length === 0) return 'La clase de ese día está cancelada.';
  // Las que todavía se pueden tomar: las de otro día, o las de hoy que no han empezado
  const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
  const quedan = sinCancelar.filter(c => dia.fecha > dia.ahora.todayKey || minutos(c.timeSlot) > dia.ahora.nowMinutes);
  if (quedan.length === 0) return 'Las clases de hoy ya empezaron.';
  // Si se llega aquí es porque se preguntó por una persona que no da las que quedan
  const otras = quedan.map(c => `${esTime(c.timeSlot)} con ${limpio(dia.equipo.find(p => p.id === c.professionalId)?.name)}`);
  return `${pro ? limpio(pro.name) : 'Esa persona'} no tiene clase disponible ese día. Hay a las ${otras.join(' y a las ')}.`;
};

const horasLibres = (s: Service, dia: Dia, pro: Professional | undefined, sucursal: BusinessLocation | null) => {
  const visibles = prosAt(dia.equipo, sucursal?.id ?? null);
  // Un servicio con maestro se aparta con él; si no, con quien se pida o con cualquiera
  const suyo = visibles.find(p => p.id === s.professionalId);
  if (pro && suyo && suyo.id !== pro.id) return { mensaje: `Este servicio lo da ${limpio(suyo.name)}.` };
  if (pro && !visibles.some(p => p.id === pro.id)) return { mensaje: `${limpio(pro.name)} no atiende en esa sucursal.` };
  const quien = suyo ?? pro;
  const libres = openDaySlots({
    dateKey: dia.fecha, now: dia.ahora, location: sucursal, settings: dia.ajustes,
    professionals: visibles.length ? (quien ? [quien] : visibles) : null,
    chosenServices: [s], noticeMinutes: s.durationMinutes, bookings: dia.citas, services: dia.servicios,
    classTimes: dia.clases, cancellations: dia.canceladas
  });
  if (libres === null) return { mensaje: `No se atiende en ${DIAS[weekdayOf(dia.fecha)]}.` };
  return {
    horarios: libres.map(h => ({
      hora: esTime(h.time),
      ...(h.pro ? { con: limpio(h.pro.name) } : {}),
      ...(s.capacity != null || !visibles.length ? { lugares_libres: h.free } : {}),
      ...(h.notice ? { ojo: 'Terminaría después del cierre o dentro del descanso.' } : {})
    }))
  };
};

const cargarDia = async (db: Lector, fecha: string): Promise<Dia> => {
  const [servicios, equipo, sucursales, clases, canceladas, citas, ajustes] = await Promise.all([
    db.servicios(), db.equipo(), db.sucursales(), db.clasesFijas(), db.canceladas(fecha), db.citas({ desde: fecha, hasta: fecha }), db.ajustes()
  ]);
  return { fecha, ahora: mexicoNow(db.ahora()), servicios, equipo, sucursales: activas(sucursales), clases, canceladas, citas: citas.map(aDayBooking), ajustes };
};

// ---------- herramientas ----------

const texto = (description: string) => ({ type: 'string', description, maxLength: 120 });
const esquema = (properties: Record<string, unknown> = {}, required: string[] = []) => ({
  type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false
});

export const HERRAMIENTAS: Herramienta[] = [
  {
    name: 'info_negocio',
    title: 'Información del negocio',
    description: 'Nombre, dirección, horario general, sucursales y la fecha y hora de hoy en Ciudad de México. Úsala primero para saber qué día es hoy.',
    inputSchema: esquema(),
    run: async db => {
      const [n, st, todas] = await Promise.all([db.negocio(), db.ajustes(), db.sucursales()]);
      const sucursales = activas(todas);
      const { todayKey, nowMinutes } = mexicoNow(db.ahora());
      const horario = (l: BusinessLocation | null) => {
        const h = effectiveSchedule(l, st);
        return {
          abre: esTime(h.workStartTime), cierra: esTime(h.workEndTime),
          descanso: h.breakStartTime && h.breakEndTime ? `${esTime(h.breakStartTime)} a ${esTime(h.breakEndTime)}` : 'sin descanso',
          dias_cerrado: h.offDays.map(d => DIAS[d])
        };
      };
      return {
        negocio: limpio(n.name), lema: largo(n.tagline), direccion: largo(n.address), telefono: limpio(n.display_phone, 30) || undefined,
        horario_general: horario(null),
        sucursales: sucursales.length
          ? sucursales.map(l => ({ sucursal: limpio(l.name), direccion: largo(l.address), horario: horario(l) }))
          : undefined,
        hoy: fechaLarga(todayKey),
        hora_actual: esTime(`${String(Math.floor(nowMinutes / 60)).padStart(2, '0')}:${String(nowMinutes % 60).padStart(2, '0')}`),
        nota: 'Las clases con horario fijo tienen sus propias horas (ver_clases) y pueden salir del horario general.'
      };
    }
  },
  {
    name: 'ver_servicios',
    title: 'Clases y servicios',
    description: 'Lista de clases y servicios con precio, duración, lugares y maestro.',
    inputSchema: esquema(),
    run: async db => {
      const [servicios, equipo, clases] = await Promise.all([db.servicios(), db.equipo(), db.clasesFijas()]);
      const quien = nombres(equipo);
      return {
        total: servicios.length,
        servicios: servicios.map(s => ({
          servicio: limpio(s.title), precio_mxn: s.price, duracion_min: s.durationMinutes,
          lugares: s.capacity ?? undefined, con: s.professionalId ? quien.get(s.professionalId) : undefined,
          horario_fijo: hasFixedTimes(s.id, clases) || undefined, descripcion: largo(s.description)
        }))
      };
    }
  },
  {
    name: 'ver_equipo',
    title: 'Equipo',
    description: 'Personas del equipo que atienden hoy, su puesto, horario y días de descanso.',
    inputSchema: esquema(),
    run: async db => {
      const [equipo, st, sucursales] = await Promise.all([db.equipo(), db.ajustes(), db.sucursales()]);
      return {
        equipo: equipo.filter(p => p.active).map(p => {
          const l = sucursales.find(x => x.id === p.locationId) ?? null;
          const h = effectiveSchedule(l, st, p);
          return {
            nombre: limpio(p.name), puesto: limpio(p.title) || undefined, sucursal: l ? limpio(l.name) : undefined,
            horario: `${esTime(h.workStartTime)} a ${esTime(h.workEndTime)}`, descansa: h.offDays.map(d => DIAS[d])
          };
        })
      };
    }
  },
  {
    name: 'ver_clases',
    title: 'Clases con horario fijo',
    description:
      'Clases fijas de la semana con día, hora, maestro y lugares. Con "fecha", las clases de ese día con sus lugares libres y las canceladas. Para saber quién viene usa ver_agenda.',
    inputSchema: esquema({ fecha: texto('Día a revisar, AAAA-MM-DD (opcional)') }),
    run: async (db, a) => {
      if (a.fecha !== undefined && a.fecha !== '') {
        if (!esFecha(a.fecha)) throw new ToolError('"fecha" debe ser AAAA-MM-DD.');
        const dia = await cargarDia(db, a.fecha);
        if (a.fecha < dia.ahora.todayKey) throw new ToolError('Esa fecha ya pasó. Para citas pasadas usa ver_agenda.');
        const clases = dia.servicios
          .filter(s => hasFixedTimes(s.id, dia.clases))
          .map(s => ({ s, r: horasDeClase(s, dia) }))
          .filter(({ r }) => r.horarios.length || r.canceladas.length)
          .map(({ s, r }) => ({ clase: limpio(s.title), horarios: r.horarios, canceladas: r.canceladas.length ? r.canceladas : undefined }));
        return {
          fecha: fechaLarga(a.fecha), clases,
          nota: a.fecha === dia.ahora.todayKey ? 'De hoy solo salen las que todavía no empiezan.' : undefined
        };
      }
      const hoy = mexicoNow(db.ahora()).todayKey;
      const [servicios, equipo, clases, canceladas] = await Promise.all([db.servicios(), db.equipo(), db.clasesFijas(), db.canceladas(hoy)]);
      const quien = nombres(equipo);
      return {
        clases: sortClassTimes(clases).map(c => {
          const s = servicios.find(x => x.id === c.serviceId);
          const fechas = canceladas.filter(x => x.classTimeId === c.id).map(x => fechaLarga(x.classDate));
          return {
            clase: limpio(s?.title ?? 'clase'), dia: DIAS[c.weekday], hora: esTime(c.timeSlot),
            con: quien.get(c.professionalId) ?? 'sin asignar', lugares: s?.capacity ?? undefined,
            fechas_canceladas: fechas.length ? fechas : undefined
          };
        })
      };
    }
  },
  {
    name: 'ver_agenda',
    title: 'Ver agenda',
    description:
      'Citas de un día o de un periodo (máximo 62 días), con clienta, servicio y con quién. Sin fechas, las de hoy. Se puede filtrar por persona del equipo.',
    inputSchema: esquema({
      desde: texto('Fecha inicial, AAAA-MM-DD'), hasta: texto('Fecha final, AAAA-MM-DD'),
      con: texto('Nombre de la persona del equipo (opcional)')
    }),
    run: async (db, a) => {
      const r = rango(a.desde, a.hasta, mexicoNow(db.ahora()).todayKey, 62);
      const [citas, x] = await Promise.all([db.citas(r), contexto(db, r.desde)]);
      const ids = a.con ? new Set(buscar(x.todoElEquipo, p => p.name, a.con, 'el equipo').map(p => p.id)) : null;
      const suyas = citas.filter(c => !ids || (c.professionalId !== null && ids.has(c.professionalId)));
      const { lista, aviso } = recorte(suyas);
      return {
        desde: fechaLarga(r.desde), hasta: fechaLarga(r.hasta), total_citas: suyas.length,
        ingreso_estimado_mxn: suyas.reduce((s, c) => s + c.total, 0), aviso, citas: lista.map(c => verCita(c, x))
      };
    }
  },
  {
    name: 'citas_por_confirmar',
    title: 'Citas por confirmar',
    description: 'Citas de hoy en adelante que siguen por confirmar.',
    inputSchema: esquema(),
    run: async db => {
      const { todayKey, nowMinutes } = mexicoNow(db.ahora());
      const [citas, x] = await Promise.all([db.citas({ desde: todayKey }), contexto(db, todayKey)]);
      const faltan = citas.filter(
        c => c.estado !== 'confirmed' && (c.fecha > todayKey || Number(c.hora.slice(0, 2)) * 60 + Number(c.hora.slice(3, 5)) > nowMinutes)
      );
      const { lista, aviso } = recorte(faltan);
      return { total: faltan.length, aviso, citas: lista.map(c => verCita(c, x)) };
    }
  },
  {
    name: 'resumen_ventas',
    title: 'Resumen de ingresos',
    description:
      'Resumen de un periodo (máximo 366 días): citas, ingreso estimado, clientas distintas, servicios más pedidos, por persona del equipo y por día de la semana.',
    inputSchema: esquema({ desde: texto('Fecha inicial, AAAA-MM-DD'), hasta: texto('Fecha final, AAAA-MM-DD') }, ['desde', 'hasta']),
    run: async (db, a) => {
      const r = rango(a.desde, a.hasta, mexicoNow(db.ahora()).todayKey, 366);
      const [citas, equipo] = await Promise.all([db.citas(r), db.equipo()]);
      const quien = nombres(equipo);
      const total = citas.reduce((s, c) => s + c.total, 0);
      type Suma = { veces: number; ingreso_mxn: number };
      const sumar = (m: Map<string, Suma>, clave: string, monto: number) => {
        const e = m.get(clave) ?? { veces: 0, ingreso_mxn: 0 };
        m.set(clave, { veces: e.veces + 1, ingreso_mxn: e.ingreso_mxn + monto });
      };
      const orden = (m: Map<string, Suma>, campo: string) =>
        [...m.entries()]
          .sort((x, y) => y[1].ingreso_mxn - x[1].ingreso_mxn || y[1].veces - x[1].veces)
          .slice(0, 50)
          .map(([k, v]) => ({ [campo]: k, citas: v.veces, ingreso_mxn: v.ingreso_mxn }));
      const porServicio = new Map<string, Suma>(), porPersona = new Map<string, Suma>(), porDia = new Map<string, Suma>();
      for (const c of citas) {
        for (const s of c.servicios) sumar(porServicio, limpio(s.title), s.price);
        sumar(porPersona, c.professionalId ? quien.get(c.professionalId) ?? 'sin asignar' : 'sin asignar', c.total);
        sumar(porDia, DIAS[weekdayOf(c.fecha)], c.total);
      }
      const deUnPeso = citas.filter(c => c.servicios.some(s => s.price <= 1)).length;
      return {
        periodo: `${fechaLarga(r.desde)} a ${fechaLarga(r.hasta)}`,
        citas: citas.length, ingreso_estimado_mxn: total,
        promedio_por_cita_mxn: citas.length ? Math.round(total / citas.length) : 0,
        clientas_distintas: new Set(citas.map(c => claveDe(c.celular))).size,
        servicios: orden(porServicio, 'servicio'), por_persona: orden(porPersona, 'persona'), por_dia: orden(porDia, 'dia'),
        nota: 'Es un estimado con el precio de las citas apartadas en el periodo, también las que aún no llegan. No es lo cobrado.',
        atencion: deUnPeso
          ? `${deUnPeso} ${deUnPeso === 1 ? 'cita tiene' : 'citas tienen'} servicios de $1 o menos: el total sale más bajo de lo real.`
          : undefined
      };
    }
  },
  {
    name: 'historial_cliente',
    title: 'Historial de una clienta',
    description:
      'Busca por nombre o por los últimos 4 dígitos del celular: visitas, gasto, servicios que más pide, última visita y próximas citas. Si hay varias, regresa la lista para elegir con "terminacion".',
    inputSchema: esquema({
      nombre: texto('Nombre o parte del nombre'), terminacion: texto('Últimos 4 dígitos del celular')
    }),
    run: async (db, a) => {
      const q = typeof a.nombre === 'string' ? norm(a.nombre) : '';
      const fin = a.terminacion === undefined ? '' : String(a.terminacion).trim();
      if (fin && !/^\d{4}$/.test(fin)) throw new ToolError('"terminacion" son los últimos 4 dígitos del celular.');
      if (!fin && q.length < 2) throw new ToolError('Escribe al menos 2 letras del nombre, o los últimos 4 dígitos del celular.');
      const hoy = mexicoNow(db.ahora()).todayKey;
      const citas = await db.citas();
      const halladas = clientas(citas, hoy).filter(c => (!q || norm(c.name).includes(q)) && (!fin || c.key.endsWith(fin)));
      if (halladas.length === 0) return { encontradas: 0, mensaje: 'No hay clientas que coincidan.' };
      const breve = (c: CustomerSummary) => ({
        clienta: persona(c.name), celular: ultimos4(c.phone), visitas: c.pastCount,
        ultima_visita: c.lastPastDay ? fechaLarga(c.lastPastDay) : undefined
      });
      // Varias: la lista para elegir. Solo si ya vienen el nombre y la terminación se dan todas, cada una por separado.
      if (halladas.length > 1 && !(q && fin)) {
        return {
          encontradas: halladas.length, clientas: halladas.slice(0, 30).map(breve),
          mensaje:
            'Hay varias. Pregunta cuál es y busca otra vez con "nombre" y "terminacion".' +
            (halladas.length > 30 ? ' Aquí van solo 30: pide un nombre más completo.' : '')
        };
      }
      const x = await contexto(db, hoy);
      return {
        encontradas: halladas.length,
        mensaje: halladas.length > 5 ? 'Aquí van solo 5: pide un nombre más completo.' : undefined,
        // Con el mismo nombre y terminación puede haber más de una: cada una con su historial, sin mezclarlos
        clientas: halladas.slice(0, 5).map(c => {
          const suyas = citas.filter(b => claveDe(b.celular) === c.key);
          const veces = new Map<string, number>();
          for (const b of suyas) if (b.fecha < hoy) for (const s of b.servicios) veces.set(limpio(s.title), (veces.get(limpio(s.title)) ?? 0) + 1);
          return {
            ...breve(c), gasto_estimado_mxn: c.totalSpent, dias_sin_venir: c.daysSinceLast ?? undefined,
            lo_que_mas_pide: [...veces.entries()].sort((m, n) => n[1] - m[1]).slice(0, 5).map(([s, n]) => `${s} (${n})`),
            proximas_citas: suyas.filter(b => b.fecha >= hoy).slice(0, 20).map(b => verCita(b, x))
          };
        })
      };
    }
  },
  {
    name: 'clientes_sin_volver',
    title: 'Clientas que no han vuelto',
    description: 'Clientas que ya vinieron, llevan N días o más sin venir y no tienen cita próxima. Sirve para invitarlas a regresar.',
    inputSchema: esquema({ dias: { type: 'integer', minimum: 7, maximum: 365, description: 'Días sin venir (30 si no se dice)' } }),
    run: async (db, a) => {
      const dias = a.dias === undefined ? 30 : Number(a.dias);
      if (!Number.isInteger(dias) || dias < 7 || dias > 365) throw new ToolError('"dias" debe ser un número entre 7 y 365.');
      const hoy = mexicoNow(db.ahora()).todayKey;
      const sin = clientas(await db.citas(), hoy).filter(c => isLapsed(c, dias));
      const { lista, aviso } = recorte(sin);
      return {
        criterio: `${dias} días o más sin venir y sin cita próxima`, total: sin.length, aviso,
        clientas: lista.map(c => ({
          clienta: persona(c.name), celular: ultimos4(c.phone), dias_sin_venir: c.daysSinceLast,
          ultima_visita: c.lastPastDay ? fechaLarga(c.lastPastDay) : undefined, visitas: c.pastCount, gasto_estimado_mxn: c.totalSpent
        })),
        nota: 'El celular completo está en el panel, en Clientes.'
      };
    }
  },
  {
    name: 'horarios_disponibles',
    title: 'Horarios y lugares libres',
    description:
      'Horas y lugares libres de una clase o servicio en un día, iguales a los que ofrece la página de reservas. Acepta parte del nombre (por ejemplo "pole") y contesta por cada uno que coincida.',
    inputSchema: esquema(
      {
        fecha: texto('Día a revisar, AAAA-MM-DD'), servicio: texto('Nombre o parte del nombre de la clase o servicio'),
        con: texto('Persona del equipo (opcional)'), sucursal: texto('Sucursal, si hay más de una')
      },
      ['fecha', 'servicio']
    ),
    run: async (db, a) => {
      if (!esFecha(a.fecha)) throw new ToolError('"fecha" debe ser AAAA-MM-DD.');
      const fecha = a.fecha;
      const dia = await cargarDia(db, fecha);
      if (fecha < dia.ahora.todayKey) throw new ToolError('Esa fecha ya pasó.');
      const pedidos = buscar(dia.servicios, s => s.title, a.servicio, 'las clases y servicios');
      if (pedidos.length > 12) {
        throw new ToolError(`Coinciden ${pedidos.length}. Pregunta cuál.`, pedidos.map(s => limpio(s.title)).slice(0, 60));
      }
      const personas = a.con ? buscar(dia.equipo.filter(p => p.active), p => p.name, a.con, 'el equipo') : [];
      if (personas.length > 1) throw new ToolError('Hay varias personas con ese nombre. Pregunta cuál.', personas.map(p => limpio(p.name)));
      const pro = personas[0];
      const lugares = a.sucursal ? buscar(dia.sucursales, l => l.name, a.sucursal, 'las sucursales') : [];
      if (lugares.length > 1) throw new ToolError('Hay varias sucursales con ese nombre. Pregunta cuál.', lugares.map(l => limpio(l.name)));

      const resultados = pedidos.map(s => {
        const base = { servicio: limpio(s.title), duracion_min: s.durationMinutes };
        const fija = hasFixedTimes(s.id, dia.clases);
        const suya = s.locationId ? dia.sucursales.find(l => l.id === s.locationId) : undefined;
        if (s.locationId && !suya) return { ...base, mensaje: 'Su sucursal está oculta: no se puede apartar.' };
        if (lugares[0] && suya && suya.id !== lugares[0].id) return { ...base, mensaje: `Solo se da en ${limpio(suya.name)}.` };
        const sucursal = suya ?? lugares[0] ?? (dia.sucursales.length === 1 ? dia.sucursales[0] : null);
        if (fija && !classLocationOf(s, dia.sucursales.map(l => l.id)).ok) {
          return { ...base, mensaje: 'A esta clase le falta su sucursal, así que la página no la ofrece. Se elige en el panel, en Servicios.' };
        }
        if (fija) {
          const r = horasDeClase(s, dia, pro);
          const dias = [...new Set(sortClassTimes(dia.clases).filter(c => c.serviceId === s.id).map(c => DIAS[c.weekday]))];
          return {
            ...base, ...r, canceladas: r.canceladas.length ? r.canceladas : undefined,
            mensaje: r.horarios.length || r.canceladas.length ? undefined : porQueNoHay(s, dia, pro, dias)
          };
        }
        if (!sucursal && dia.sucursales.length > 1) {
          throw new ToolError('Pregunta en qué sucursal.', dia.sucursales.map(l => limpio(l.name)));
        }
        return { ...base, sucursal: sucursal ? limpio(sucursal.name) : undefined, ...horasLibres(s, dia, pro, sucursal) };
      });
      return {
        fecha: fechaLarga(fecha), resultados,
        nota: fecha >= addDaysKey(dia.ahora.todayKey, DIAS_EN_LA_PAGINA)
          ? `La página solo deja apartar los próximos ${DIAS_EN_LA_PAGINA} días: esa fecha todavía no se puede reservar en línea.`
          : undefined
      };
    }
  }
];
