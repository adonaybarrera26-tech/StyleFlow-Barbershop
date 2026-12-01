import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Eye, EyeOff, Loader2, MapPin, Printer, Trash2, Users, X, ChevronDown, ChevronUp, MessageCircle, Edit2 } from 'lucide-react';
import { Booking, BusinessLocation, Departure, Service } from '../../types';
import { deleteDeparture, getAllDepartures, saveDeparture } from '../../services/dataService';
import { buildCustomerWhatsAppLink, escapeHtml, formatMXN, formatTime } from '../../services/format';
import { dateBlock, longDate, partyText, seatsLeft } from '../../services/tours';

// Panel › Salidas (negocios de tours): dar de alta las fechas de cada recorrido con su cupo,
// ver cuántos lugares van ocupados y la lista de asistentes de cada salida (para pasar lista esa noche).

interface Props {
  businessId: string;
  businessName: string;
  tours: Service[];
  locations: BusinessLocation[];
  bookings: Booking[]; // reservas del negocio (para la lista de asistentes)
  onSuccess: (message: string) => void;
  onError: (error: unknown, message: string) => void;
}

const todayString = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// "2026-12-05" + n días
const addDays = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  const next = new Date(y, m - 1, d + days, 12);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
};

interface Draft {
  id?: string;
  serviceId: string;
  date: string;
  timeSlot: string;
  capacity: number;
  locationId: string;
  note: string;
  repeatWeeks: number; // repetir la misma salida N semanas (solo al crear)
}

const emptyDraft = (tours: Service[]): Draft => ({
  serviceId: tours[0]?.id || '',
  date: todayString(),
  timeSlot: '20:00',
  capacity: 30,
  locationId: '',
  note: '',
  repeatWeeks: 1
});

const AdminDepartures: React.FC<Props> = ({ businessId, businessName, tours, locations, bookings, onSuccess, onError }) => {
  const [departures, setDepartures] = useState<Departure[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);

  const load = useCallback(async () => {
    try {
      setDepartures(await getAllDepartures(businessId));
    } catch (e) {
      onError(e, 'No se pudieron cargar las salidas.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId]);

  useEffect(() => { load(); }, [load, bookings]);

  const tourName = (id: string) => tours.find(t => t.id === id)?.title || 'Tour eliminado';
  const placeName = (d: Departure) => {
    const id = d.locationId || tours.find(t => t.id === d.serviceId)?.locationId;
    return id ? locations.find(l => l.id === id)?.name || '' : '';
  };

  const today = todayString();
  const upcoming = useMemo(() => departures.filter(d => d.date >= today), [departures, today]);
  const past = useMemo(() => departures.filter(d => d.date < today).reverse(), [departures, today]);
  const attendees = (id: string) => bookings.filter(b => b.departureId === id).sort((a, b) => a.customerName.localeCompare(b.customerName));

  const startNew = () => {
    setFormError('');
    setDraft(emptyDraft(tours));
  };

  const startEdit = (d: Departure) => {
    setFormError('');
    setDraft({
      id: d.id,
      serviceId: d.serviceId,
      date: d.date,
      timeSlot: d.timeSlot,
      capacity: d.capacity,
      locationId: d.locationId || '',
      note: d.note,
      repeatWeeks: 1
    });
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.serviceId) return setFormError('Elige el tour.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return setFormError('Elige la fecha.');
    if (!/^\d{2}:\d{2}$/.test(draft.timeSlot)) return setFormError('Escribe la hora de salida.');
    if (!draft.id && draft.date < today) return setFormError('La fecha ya pasó.');
    const capacity = Math.round(Number(draft.capacity));
    if (!(capacity >= 1 && capacity <= 500)) return setFormError('El cupo va de 1 a 500 lugares.');
    const current = draft.id ? departures.find(d => d.id === draft.id) : undefined;
    if (current && capacity < current.seatsTaken) {
      return setFormError(`Ya hay ${current.seatsTaken} lugares apartados: el cupo no puede ser menor.`);
    }
    setFormError('');
    setSaving(true);
    const weeks = draft.id ? 1 : Math.min(Math.max(1, Math.round(Number(draft.repeatWeeks) || 1)), 26);
    let created = 0;
    let skipped = 0;
    try {
      for (let i = 0; i < weeks; i++) {
        try {
          await saveDeparture(businessId, {
            id: draft.id || `new-${i}`,
            serviceId: draft.serviceId,
            locationId: draft.locationId || null,
            date: addDays(draft.date, i * 7),
            timeSlot: draft.timeSlot,
            capacity,
            note: draft.note.trim(),
            active: current ? current.active : true
          });
          created++;
        } catch (e) {
          if (e instanceof Error && e.message === 'duplicate') skipped++;
          else throw e;
        }
      }
      if (created === 0 && skipped > 0) {
        setFormError('Ese tour ya sale ese día a esa hora.');
        return;
      }
      setDraft(null);
      await load();
      onSuccess(
        draft.id
          ? 'Salida guardada.'
          : `${created === 1 ? 'Salida creada' : `${created} salidas creadas`}${skipped ? ` (${skipped} ya existían)` : ''}.`
      );
    } catch (e) {
      onError(e, 'No se pudo guardar la salida. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (d: Departure) => {
    try {
      await saveDeparture(businessId, { ...d, active: !d.active });
      await load();
      onSuccess(d.active ? 'Salida oculta: ya no se puede reservar.' : 'Salida visible otra vez.');
    } catch (e) {
      onError(e, 'No se pudo cambiar la salida.');
    }
  };

  const remove = async (d: Departure) => {
    if (d.seatsTaken > 0) {
      onError(new Error('has_bookings'), 'Esta salida ya tiene reservas: ocúltala en lugar de borrarla.');
      return;
    }
    if (!window.confirm(`¿Borrar la salida de "${tourName(d.serviceId)}" del ${longDate(d, 'es')}?`)) return;
    try {
      await deleteDeparture(businessId, d.id);
      await load();
      onSuccess('Salida borrada.');
    } catch (e) {
      onError(e, 'No se pudo borrar la salida.');
    }
  };

  // Lista de asistentes para imprimir (pase de lista)
  const printList = (d: Departure) => {
    const list = attendees(d.id);
    const w = window.open('', '_blank');
    if (!w) return;
    const rows = list
      .map(
        b => `<tr><td style="width:28px">☐</td><td><b>${escapeHtml(b.folio || '')}</b></td><td>${escapeHtml(b.customerName)}</td>` +
          `<td>${escapeHtml(b.customerPhone)}</td><td>${escapeHtml(partyText(b.adults, b.children, 'es'))}</td>` +
          `<td>${escapeHtml(formatMXN(b.totalPrice))}</td><td>${b.status === 'confirmed' ? 'Confirmada' : 'Por confirmar'}</td></tr>`
      )
      .join('');
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Lista · ${escapeHtml(tourName(d.serviceId))}</title>
      <style>body{font-family:system-ui,sans-serif;padding:24px;color:#111}h1{margin:0 0 4px;font-size:22px}p{margin:0 0 16px;color:#444}
      table{width:100%;border-collapse:collapse;font-size:14px}th,td{border-bottom:1px solid #ddd;padding:8px;text-align:left}th{background:#f4f4f4}</style></head>
      <body><h1>${escapeHtml(tourName(d.serviceId))}</h1>
      <p>${escapeHtml(businessName)} · ${escapeHtml(longDate(d, 'es'))} · ${escapeHtml(formatTime(d.timeSlot))}${placeName(d) ? ` · ${escapeHtml(placeName(d))}` : ''} · ${d.seatsTaken} de ${d.capacity} lugares</p>
      <table><thead><tr><th></th><th>Folio</th><th>Nombre</th><th>Celular</th><th>Personas</th><th>Total</th><th>Estado</th></tr></thead><tbody>${rows || '<tr><td colspan="7">Sin reservas</td></tr>'}</tbody></table>
      </body></html>`);
    w.document.close();
    // La política de seguridad no deja correr scripts dentro de la ventana nueva: la impresión se pide desde aquí
    setTimeout(() => { w.focus(); w.print(); }, 300);
  };

  const input = 'w-full p-3 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-amber-500 outline-none';

  const card = (d: Departure) => {
    const block = dateBlock(d, 'es');
    const list = attendees(d.id);
    const pct = Math.min(100, Math.round((d.seatsTaken / d.capacity) * 100));
    const open = openId === d.id;
    return (
      <li key={d.id} className={`rounded-xl border bg-slate-900 ${d.active ? 'border-slate-800' : 'border-dashed border-slate-700 opacity-70'}`}>
        <div className="flex items-start gap-4 p-4">
          <div className="exif flex w-14 shrink-0 flex-col items-center rounded-lg border border-slate-700 py-1.5 text-center">
            <span className="text-[9px] text-amber-400">{block.weekday}</span>
            <span className="font-display text-3xl leading-none text-white">{block.day}</span>
            <span className="text-[9px] text-slate-400">{block.month}</span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-white">{tourName(d.serviceId)}</p>
            <p className="text-sm text-slate-400">
              {formatTime(d.timeSlot)}
              {placeName(d) && <> · <MapPin size={12} className="inline" aria-hidden="true" /> {placeName(d)}</>}
              {!d.active && <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-xs text-slate-400">Oculta</span>}
            </p>
            {d.note && <p className="text-xs text-amber-300">{d.note}</p>}
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
              <div className={`h-full rounded-full ${seatsLeft(d) === 0 ? 'bg-red-500' : 'bg-amber-500'}`} style={{ width: `${Math.max(pct, 2)}%` }} />
            </div>
            <p className="mt-1 text-xs text-slate-300">
              <b className="text-white">{d.seatsTaken}</b> de {d.capacity} lugares · {seatsLeft(d) === 0 ? <span className="text-red-400">Lleno</span> : `quedan ${seatsLeft(d)}`}
              {' · '}{list.length} {list.length === 1 ? 'reserva' : 'reservas'}
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-1">
            <button onClick={() => startEdit(d)} aria-label="Editar salida" title="Editar" className="rounded-full p-2 text-slate-400 hover:bg-slate-800 hover:text-white"><Edit2 size={16} /></button>
            <button onClick={() => toggleActive(d)} aria-label={d.active ? 'Ocultar salida' : 'Mostrar salida'} title={d.active ? 'Ocultar' : 'Mostrar'} className="rounded-full p-2 text-slate-400 hover:bg-slate-800 hover:text-white">
              {d.active ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            {d.seatsTaken === 0 && (
              <button onClick={() => remove(d)} aria-label="Borrar salida" title="Borrar" className="rounded-full p-2 text-slate-400 hover:bg-red-500/10 hover:text-red-400"><Trash2 size={16} /></button>
            )}
          </div>
        </div>
        <div className="flex border-t border-slate-800">
          <button
            onClick={() => setOpenId(open ? null : d.id)}
            aria-expanded={open}
            className="flex flex-1 items-center justify-center gap-2 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800/60"
          >
            <Users size={15} aria-hidden="true" /> Asistentes {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          <button onClick={() => printList(d)} className="flex flex-1 items-center justify-center gap-2 border-l border-slate-800 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800/60">
            <Printer size={15} aria-hidden="true" /> Imprimir lista
          </button>
        </div>
        {open && (
          <ul className="divide-y divide-slate-800 border-t border-slate-800">
            {list.length === 0 && <li className="p-4 text-sm text-slate-500">Todavía nadie ha reservado.</li>}
            {list.map(b => (
              <li key={b.id} className="flex items-center justify-between gap-3 p-4 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-white">
                    {b.folio && <span className="exif mr-2 text-amber-400">{b.folio}</span>}
                    {b.customerName}
                  </p>
                  <p className="text-slate-400">{partyText(b.adults, b.children, 'es')} · {formatMXN(b.totalPrice)} · {b.status === 'confirmed' ? 'Confirmada' : 'Por confirmar'}</p>
                </div>
                <a
                  href={buildCustomerWhatsAppLink(b.customerPhone, `Hola ${b.customerName.split(/\s+/)[0]}, te escribimos de ${businessName} por tu reserva de "${tourName(d.serviceId)}" (${longDate(d, 'es')}, ${formatTime(d.timeSlot)}).`)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Escribir a ${b.customerName} por WhatsApp`}
                  className="shrink-0 rounded-full p-2 text-green-400 hover:bg-green-500/10"
                >
                  <MessageCircle size={18} />
                </a>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  if (tours.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-slate-300">
        Primero da de alta tus tours en la pestaña <b>Tours</b>; después aquí les pones fechas.
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-slate-400">
          Cada salida es un tour en una fecha y hora, con su cupo. Tus clientes solo ven las salidas visibles que todavía no pasan y apartan lugares por persona.
        </p>
        {!draft && (
          <button onClick={startNew} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-white hover:bg-slate-700">
            <CalendarPlus size={18} /> Nueva salida
          </button>
        )}
      </div>

      {draft && (
        <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-6">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-white">{draft.id ? 'Editar salida' : 'Nueva salida'}</h3>
            <button onClick={() => setDraft(null)} aria-label="Cerrar" className="text-slate-500 hover:text-white"><X size={20} /></button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block md:col-span-2">
              <span className="mb-2 block text-sm text-slate-400">Tour</span>
              <select value={draft.serviceId} disabled={!!draft.id} onChange={e => setDraft({ ...draft, serviceId: e.target.value })} className={input}>
                {tours.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-2 block text-sm text-slate-400">Fecha</span>
              <input type="date" value={draft.date} min={draft.id ? undefined : today} onChange={e => setDraft({ ...draft, date: e.target.value })} className={input} />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm text-slate-400">Hora de salida</span>
              <input type="time" value={draft.timeSlot} onChange={e => setDraft({ ...draft, timeSlot: e.target.value })} className={input} />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm text-slate-400">Cupo (lugares)</span>
              <input type="number" min={1} max={500} value={draft.capacity} onChange={e => setDraft({ ...draft, capacity: Number(e.target.value) })} className={input} />
            </label>
            {!draft.id && (
              <label className="block">
                <span className="mb-2 block text-sm text-slate-400">Repetir cada semana</span>
                <select value={draft.repeatWeeks} onChange={e => setDraft({ ...draft, repeatWeeks: Number(e.target.value) })} className={input}>
                  {[1, 2, 3, 4, 6, 8, 12].map(n => <option key={n} value={n}>{n === 1 ? 'Solo esta fecha' : `${n} semanas seguidas`}</option>)}
                </select>
              </label>
            )}
            {locations.length > 0 && (
              <label className="block md:col-span-2">
                <span className="mb-2 block text-sm text-slate-400">Punto de encuentro</span>
                <select value={draft.locationId} onChange={e => setDraft({ ...draft, locationId: e.target.value })} className={input}>
                  <option value="">El del tour</option>
                  {locations.filter(l => l.active).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </label>
            )}
            <label className="block md:col-span-2">
              <span className="mb-2 block text-sm text-slate-400">Nota (opcional, la ven los clientes)</span>
              <input type="text" maxLength={120} placeholder="Ej. Edición especial de Día de Muertos" value={draft.note} onChange={e => setDraft({ ...draft, note: e.target.value })} className={input} />
            </label>
          </div>
          {formError && <p className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-400" role="alert">{formError}</p>}
          <div className="flex justify-end gap-3">
            <button onClick={() => setDraft(null)} className="rounded-lg px-4 py-2 text-slate-400 hover:bg-slate-800">Cancelar</button>
            <button onClick={save} disabled={saving} className="flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-white hover:bg-amber-700 disabled:opacity-60">
              {saving && <Loader2 size={16} className="animate-spin" />} Guardar
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-10 text-slate-500"><Loader2 className="animate-spin" /></div>
      ) : (
        <>
          <section>
            <h3 className="mb-3 text-lg font-bold text-white">Próximas salidas ({upcoming.length})</h3>
            {upcoming.length === 0 ? (
              <p className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-slate-400">No hay salidas próximas. Toca <b>Nueva salida</b> para abrir fechas.</p>
            ) : (
              <ul className="grid gap-3 lg:grid-cols-2">{upcoming.map(card)}</ul>
            )}
          </section>
          {past.length > 0 && (
            <section>
              <button onClick={() => setShowPast(v => !v)} className="flex items-center gap-2 text-sm font-semibold text-slate-400 hover:text-white">
                {showPast ? <ChevronUp size={16} /> : <ChevronDown size={16} />} Salidas pasadas ({past.length})
              </button>
              {showPast && <ul className="mt-3 grid gap-3 lg:grid-cols-2">{past.map(card)}</ul>}
            </section>
          )}
        </>
      )}
    </div>
  );
};

export default AdminDepartures;
