// Clases con horario fijo (#22): pestaña "Clases" (Dueño, Gerencia y Recepción) y, filtrada al Maestro, dentro de
// "Mi horario". Las reglas las aplica la base (supabase/schema.sql, sección 22); aquí se avisa antes de guardar.
// Spec: .kiro/specs/22-clases-fijas/
import React, { useState } from 'react';
import { CalendarX, CalendarCheck, Edit2, MessageCircle, Plus, Trash2, X } from 'lucide-react';
import { Booking, BusinessLocation, ClassCancellation, ClassTime, Professional, Service } from '../../types';
import { cancelClassDate, deleteClassTime, restoreClassDate, saveClassTimes, updateClassTime } from '../../services/dataService';
import {
  bookingsOfClassTime,
  bookingsOutsideClassTimes,
  bookingsOverlappingTeacherClass,
  cancelDateError,
  classErrorMessage,
  activeLocationIds,
  classEndsAfterMidnight,
  classLocationOf,
  classTimesFromForm,
  esAt,
  esDate,
  esTime,
  fixedClassOverlap,
  mexicoNow,
  nextClassDates,
  sortClassTimes,
  teacherCanEditClass,
  upcomingCancellations
} from '../../services/classes';
import { buildCustomerWhatsAppLink } from '../../services/format';
import { HourSelect, WEEK_DAYS, inputClass } from './AdminLocations';

interface Props {
  businessId: string;
  businessName: string;
  services: Service[];
  professionals: Professional[];
  locations: BusinessLocation[];
  bookings: Booking[];
  classTimes: ClassTime[];
  cancellations: ClassCancellation[];
  // En "Mi horario": la ficha del Maestro. Sin ella (undefined) es la pestaña "Clases" con todas las clases fijas.
  teacherId?: string | null;
  onChanged: () => void;
  onCancelBooking?: (booking: Booking) => void;
  onSuccess: (message: string) => void;
  onError: (error: unknown, message: string) => void;
}

// Una lista de citas con su botón de WhatsApp (R2.1, R2.2, R2.3, R2.6, R4.4)
interface BookingList {
  title: string;
  bookings: Booking[];
  cancelled?: boolean; // las citas de una fecha cancelada llevan la marca
}

type Form =
  | { mode: 'add'; serviceId: string; weekdays: number[]; timeSlot: string; professionalId: string }
  | { mode: 'edit'; classTime: ClassTime; weekday: number; timeSlot: string; professionalId: string };

// Lo que falta confirmar: un cambio, quitar una clase fija o cancelar una fecha
type Pending =
  | { kind: 'edit'; classTime: ClassTime; weekday: number; timeSlot: string; professionalId: string; lists: BookingList[]; notices: string[] }
  | { kind: 'remove'; classTime: ClassTime; lists: BookingList[]; notices: string[] };

const dateKeyOf = (b: Booking): string => b.date.slice(0, 10);
const plural = (n: number, one: string, many: string): string => (n === 1 ? `1 ${one}` : `${n} ${many}`);

const AdminClasses: React.FC<Props> = ({
  businessId,
  businessName,
  services,
  professionals,
  locations,
  bookings,
  classTimes,
  cancellations,
  teacherId,
  onChanged,
  onCancelBooking,
  onSuccess,
  onError
}) => {
  const teacherMode = teacherId !== undefined;
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [cancelFor, setCancelFor] = useState<ClassTime | null>(null);
  const [cancelDate, setCancelDate] = useState('');
  const [openCancelled, setOpenCancelled] = useState<string | null>(null);
  // Listas que quedan después de guardar (citas a las que conviene avisar) y un texto de lo que pasó
  const [after, setAfter] = useState<{ message: string; lists: BookingList[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const now = mexicoNow(new Date());
  const activeLocIds = activeLocationIds(locations);
  const serviceOf = (id: string) => services.find(s => s.id === id);
  const proOf = (id: string) => professionals.find(p => p.id === id);
  const activePros = professionals.filter(p => p.active);

  // En "Mi horario" solo las clases fijas con su nombre (R3.1)
  const visible = sortClassTimes(teacherMode ? classTimes.filter(c => c.professionalId === teacherId) : classTimes);
  const canEdit = (c: ClassTime): boolean =>
    !teacherMode || teacherCanEditClass(teacherId, c, serviceOf(c.serviceId));
  // Clases que se pueden elegir; el Maestro, solo las que tienen su nombre (R3.2). Sin lugares, la base avisa (class_needs_capacity)
  const classServices = services.filter(s => !teacherMode || s.professionalId === teacherId);

  const saveError = (e: unknown, fallback: string) => {
    const message = e instanceof Error ? classErrorMessage(e.message) : '';
    onError(e, message || fallback);
  };

  const whatsAppLink = (b: Booking): string => {
    const title = b.selectedServices?.[0]?.title || 'tu clase';
    return buildCustomerWhatsAppLink(
      b.customerPhone,
      `Hola ${b.customerName}, te escribimos de ${businessName} sobre tu clase de ${title} del ${esDate(dateKeyOf(b))} ${esAt(b.timeSlot)}.`
    );
  };

  // ---- Agregar ----
  const openAdd = () => {
    const first = classServices[0];
    setFormError('');
    setAfter(null);
    setForm({
      mode: 'add',
      serviceId: first?.id || '',
      weekdays: [],
      timeSlot: '07:00',
      professionalId: teacherMode ? teacherId || '' : first?.professionalId || ''
    });
  };

  // La clase no termina después de la medianoche (R1.7) ni se cruza con otra clase fija del mismo maestro (R1.6)
  const precheck = (rows: { id?: string; serviceId: string; weekday: number; timeSlot: string; professionalId: string }[]): string => {
    for (const r of rows) {
      if (classEndsAfterMidnight(r.timeSlot, serviceOf(r.serviceId)?.durationMinutes ?? 0)) return classErrorMessage('class_after_midnight');
      const clash = fixedClassOverlap(r, classTimes, services, professionals);
      if (clash) return clash;
    }
    return '';
  };

  const saveAdd = async (f: Extract<Form, { mode: 'add' }>) => {
    const result = classTimesFromForm({
      businessId,
      serviceId: f.serviceId,
      weekdays: f.weekdays,
      timeSlot: f.timeSlot,
      professionalId: f.professionalId
    });
    if ('error' in result) {
      setFormError(result.error); // R1.9
      return;
    }
    if (!f.professionalId) {
      setFormError('Elige un maestro activo de esa sucursal.');
      return;
    }
    // Avisos antes de guardar; la base los vuelve a revisar (R1.6, R1.7)
    const early = precheck(result.rows.map(r => ({ ...r })));
    if (early) {
      setFormError(early);
      return;
    }
    const firstOfService = !classTimes.some(c => c.serviceId === f.serviceId);
    setSaving(true);
    try {
      await saveClassTimes(result.rows);
      // Después de guardar: las citas que conviene avisar (R2.3 y R2.6)
      const asClassTimes: ClassTime[] = result.rows.map((r, i) => ({ id: `nueva-${i}`, ...r }));
      const lists: BookingList[] = [];
      if (firstOfService) {
        const outside = bookingsOutsideClassTimes(bookings, f.serviceId, asClassTimes, now);
        if (outside.length > 0) {
          lists.push({ title: 'Estas citas de la clase no caen en su horario fijo. No se cancelan solas:', bookings: outside });
        }
      }
      const overlapping = asClassTimes.flatMap(c => bookingsOverlappingTeacherClass(bookings, c, services, now));
      if (overlapping.length > 0) {
        lists.push({ title: 'El maestro tiene estas citas que se cruzan con la clase. No se cancelan solas:', bookings: overlapping });
      }
      setForm(null);
      setAfter(lists.length > 0 ? { message: 'Clase fija guardada.', lists } : null);
      onSuccess(result.rows.length === 1 ? 'Clase fija guardada.' : `Se guardaron ${result.rows.length} clases fijas.`);
      onChanged();
    } catch (e) {
      saveError(e, 'No se pudo guardar la clase fija. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  // ---- Cambiar ----
  const openEdit = (c: ClassTime) => {
    setFormError('');
    setAfter(null);
    setForm({ mode: 'edit', classTime: c, weekday: c.weekday, timeSlot: c.timeSlot, professionalId: c.professionalId });
  };

  const reviewEdit = (f: Extract<Form, { mode: 'edit' }>) => {
    const c = f.classTime;
    const teacherChanged = f.professionalId !== c.professionalId;
    const dayChanged = f.weekday !== c.weekday;
    const timeChanged = f.timeSlot !== c.timeSlot;
    if (!teacherChanged && !dayChanged && !timeChanged) {
      setForm(null);
      return;
    }
    if (teacherChanged && (dayChanged || timeChanged)) {
      setFormError('Cambia primero el maestro y luego el día o la hora.'); // R1.8
      return;
    }
    const early = precheck([{ id: c.id, serviceId: c.serviceId, weekday: f.weekday, timeSlot: f.timeSlot, professionalId: f.professionalId }]);
    if (early) {
      setFormError(early);
      return;
    }
    const lists: BookingList[] = [];
    const notices: string[] = [];
    if (dayChanged || timeChanged) {
      const own = bookingsOfClassTime(bookings, c, now);
      if (own.length > 0) {
        lists.push({
          title: `${plural(own.length, 'cita próxima', 'citas próximas')} de esta clase fija se ${own.length === 1 ? 'queda' : 'quedan'} en su hora de antes. No se cancelan solas:`,
          bookings: own
        }); // R2.2
      }
      if (!dayChanged && upcomingCancellations(c, cancellations, now).length > 0) {
        notices.push('Las fechas canceladas siguen canceladas con la hora nueva.'); // R2.8
      }
    }
    const overlapping = bookingsOverlappingTeacherClass(
      bookings,
      { serviceId: c.serviceId, weekday: f.weekday, timeSlot: f.timeSlot, professionalId: f.professionalId },
      services,
      now
    );
    if (overlapping.length > 0) {
      lists.push({ title: 'El maestro tiene estas citas que se cruzan con la clase. No se cancelan solas:', bookings: overlapping }); // R2.6
    }
    setFormError('');
    setPending({ kind: 'edit', classTime: c, weekday: f.weekday, timeSlot: f.timeSlot, professionalId: f.professionalId, lists, notices });
  };

  const saveEdit = async (p: Extract<Pending, { kind: 'edit' }>) => {
    const c = p.classTime;
    const teacherChanged = p.professionalId !== c.professionalId;
    const dayChanged = p.weekday !== c.weekday;
    // Antes de guardar: las citas que pasan al maestro nuevo (R2.1) y las fechas canceladas que se quitan (R2.5)
    const moved = teacherChanged ? bookingsOfClassTime(bookings, c, now) : [];
    const removedDates = dayChanged ? upcomingCancellations(c, cancellations, now).length : 0;
    setSaving(true);
    try {
      await updateClassTime(businessId, c.id, { weekday: p.weekday, timeSlot: p.timeSlot, professionalId: p.professionalId });
      const messages: string[] = [];
      // Las citas de su hora de antes ya se vieron al confirmar; quedan las que se cruzan con el maestro (R2.6)
      const lists = p.lists.filter(l => l.title.includes('se cruzan'));
      if (teacherChanged) {
        const name = proOf(p.professionalId)?.name || 'el maestro nuevo';
        messages.push(
          moved.length === 0
            ? `La clase pasó a ${name}. No tenía citas apartadas.`
            : `${plural(moved.length, 'cita pasó', 'citas pasaron')} a ${name}. Avísale a cada persona:`
        );
        if (moved.length > 0) lists.unshift({ title: 'Citas que pasaron al maestro nuevo:', bookings: moved });
      }
      if (removedDates > 0) {
        messages.push(`Se ${removedDates === 1 ? 'quitó 1 fecha cancelada' : `quitaron ${removedDates} fechas canceladas`} porque ya no cae en su día.`);
      }
      setPending(null);
      setForm(null);
      setAfter(messages.length > 0 || lists.length > 0 ? { message: messages.join(' ') || 'Clase fija cambiada.', lists } : null);
      onSuccess('Clase fija cambiada.');
      onChanged();
    } catch (e) {
      setPending(null);
      saveError(e, 'No se pudo cambiar la clase fija. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  // ---- Quitar ----
  const reviewRemove = (c: ClassTime) => {
    const lists: BookingList[] = [];
    const notices: string[] = [];
    const own = bookingsOfClassTime(bookings, c, now);
    if (own.length > 0) {
      lists.push({
        title: `Esta clase fija tiene ${plural(own.length, 'cita próxima', 'citas próximas')}. No se cancelan solas:`,
        bookings: own
      }); // R2.2
    }
    if (!classTimes.some(o => o.id !== c.id && o.serviceId === c.serviceId)) {
      notices.push('Esta clase volverá a apartarse en cualquier hora libre de su maestro.'); // R2.4
    }
    setAfter(null);
    setPending({ kind: 'remove', classTime: c, lists, notices });
  };

  const confirmRemove = async (c: ClassTime) => {
    setSaving(true);
    try {
      await deleteClassTime(businessId, c.id);
      setPending(null);
      onSuccess('Clase fija quitada.');
      onChanged();
    } catch (e) {
      setPending(null);
      saveError(e, 'No se pudo quitar la clase fija. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  // ---- Cancelar y reactivar una fecha (R4) ----
  const openCancel = (c: ClassTime) => {
    const taken = new Set(cancellations.filter(x => x.classTimeId === c.id).map(x => x.classDate));
    const dates = nextClassDates(c, now, 12).filter(d => !taken.has(d));
    setAfter(null);
    setCancelFor(c);
    setCancelDate(dates[0] || '');
  };

  const confirmCancel = async (c: ClassTime) => {
    const error = cancelDateError(cancelDate, c, now.todayKey, now.nowMinutes);
    if (!cancelDate || error) {
      onError(null, error || 'Esa clase ya pasó o no es día de esa clase.');
      return;
    }
    const affected = bookingsOfClassTime(bookings, c, now, cancelDate);
    setSaving(true);
    try {
      await cancelClassDate(businessId, c.id, cancelDate);
      const title = serviceOf(c.serviceId)?.title || 'La clase';
      setCancelFor(null);
      setAfter({
        message: `Se canceló ${title} del ${esDate(cancelDate)} ${esAt(c.timeSlot)}. ${
          affected.length === 0 ? 'No hay nadie apartado.' : `Hay ${plural(affected.length, 'persona apartada', 'personas apartadas')}: decide qué hacer con sus clases.`
        }`,
        lists: affected.length > 0 ? [{ title: 'Citas de ese día:', bookings: affected, cancelled: true }] : []
      });
      onSuccess('Fecha cancelada. Se avisó por Telegram.');
      onChanged();
    } catch (e) {
      saveError(e, 'No se pudo cancelar la fecha. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  const restore = async (x: ClassCancellation) => {
    setSaving(true);
    try {
      await restoreClassDate(businessId, x.id);
      onSuccess('La clase vuelve a darse ese día. Se avisó por Telegram.');
      onChanged();
    } catch (e) {
      saveError(e, 'No se pudo reactivar la fecha. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  // ---- Pantalla ----
  const renderList = (list: BookingList, key: string) => (
    <div key={key} className="mt-3">
      <p className="text-sm text-slate-300 mb-2">{list.title}</p>
      <ul className="space-y-2">
        {list.bookings.map(b => (
          <li key={b.id} className="flex flex-wrap items-center gap-3 bg-slate-950 border border-slate-800 rounded-lg p-3">
            <div className="flex-1 min-w-[10rem]">
              <div className="font-bold text-white">{b.customerName}</div>
              <div className="text-xs text-slate-400">
                {esDate(dateKeyOf(b))} {esAt(b.timeSlot)}
              </div>
              {list.cancelled && <div className="text-xs text-red-400 mt-1">Clase cancelada este día</div>}
            </div>
            <a
              href={whatsAppLink(b)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-xs font-bold text-emerald-400 hover:text-emerald-300"
            >
              <MessageCircle size={14} aria-hidden="true" /> WhatsApp
            </a>
            {list.cancelled && onCancelBooking && (
              <button type="button" onClick={() => onCancelBooking(b)} className="text-xs text-red-400 hover:text-red-300 underline underline-offset-2">
                Cancelar cita
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );

  const days = WEEK_DAYS.map(d => ({ ...d, items: visible.filter(c => c.weekday === d.id) })).filter(d => d.items.length > 0);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-xl font-bold text-white">{teacherMode ? 'Mis clases fijas' : 'Clases'}</h3>
          <p className="text-slate-400 text-sm">Los días y horas fijos de cada clase. La página solo ofrece esas horas.</p>
        </div>
        {(!teacherMode || (teacherId && classServices.length > 0)) && (
          <button
            type="button"
            onClick={openAdd}
            className="flex items-center gap-2 px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700"
          >
            <Plus size={16} aria-hidden="true" /> Agregar clase fija
          </button>
        )}
      </div>

      {after && (
        <div className="mb-4 bg-slate-800/60 border border-slate-700 rounded-xl p-4 relative">
          <button type="button" onClick={() => setAfter(null)} className="absolute top-3 right-3 text-slate-500 hover:text-white" aria-label="Cerrar">
            <X size={16} />
          </button>
          <p className="text-white text-sm pr-6">{after.message}</p>
          {after.lists.map((l, i) => renderList(l, `after-${i}`))}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="text-slate-400">
          {teacherMode ? 'No tienes clases fijas.' : 'Todavía no hay clases fijas. Agrega la primera con «Agregar clase fija».'}
        </p>
      ) : (
        <div className="space-y-5">
          {days.map(day => (
            <div key={day.id}>
              <h4 className="text-amber-500 font-bold mb-2">{day.label}</h4>
              <ul className="space-y-2">
                {day.items.map(c => {
                  const service = serviceOf(c.serviceId);
                  const pro = proOf(c.professionalId);
                  const upcoming = upcomingCancellations(c, cancellations, now);
                  const needsLocation = service ? !classLocationOf(service, activeLocIds).ok : false;
                  return (
                    <li key={c.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-bold text-white">{service?.title || 'Clase'}</span>
                        <span className="text-slate-300">{esTime(c.timeSlot)}</span>
                        <span className="text-slate-400 text-sm">con {pro?.name || 'maestro'}</span>
                        {pro && !pro.active && (
                          <span className="text-xs font-bold text-red-400 border border-red-500/40 rounded-full px-2 py-0.5">Maestro oculto</span>
                        )}
                        {needsLocation && (
                          <span className="text-xs font-bold text-red-400 border border-red-500/40 rounded-full px-2 py-0.5">Necesita sucursal</span>
                        )}
                      </div>
                      {upcoming.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {upcoming.map(x => {
                            const ofDate = bookingsOfClassTime(bookings, c, now, x.classDate);
                            return (
                              <div key={x.id}>
                                <div className="flex flex-wrap items-center gap-3 text-sm">
                                  <span className="text-red-400">Cancelada el {esDate(x.classDate)}</span>
                                  {ofDate.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => setOpenCancelled(openCancelled === x.id ? null : x.id)}
                                      className="text-xs text-slate-300 underline underline-offset-2"
                                    >
                                      {plural(ofDate.length, 'persona apartada', 'personas apartadas')}
                                    </button>
                                  )}
                                  {canEdit(c) && (
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() => restore(x)}
                                      className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300"
                                    >
                                      <CalendarCheck size={14} aria-hidden="true" /> Reactivar
                                    </button>
                                  )}
                                </div>
                                {openCancelled === x.id && renderList({ title: 'Citas de ese día:', bookings: ofDate, cancelled: true }, `c-${x.id}`)}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {canEdit(c) && (
                        <div className="mt-3 flex flex-wrap gap-4 text-sm">
                          <button type="button" onClick={() => openEdit(c)} className="flex items-center gap-1 text-slate-300 hover:text-white">
                            <Edit2 size={14} aria-hidden="true" /> Cambiar
                          </button>
                          <button type="button" onClick={() => openCancel(c)} className="flex items-center gap-1 text-slate-300 hover:text-white">
                            <CalendarX size={14} aria-hidden="true" /> Cancelar un día
                          </button>
                          <button type="button" onClick={() => reviewRemove(c)} className="flex items-center gap-1 text-red-400 hover:text-red-300">
                            <Trash2 size={14} aria-hidden="true" /> Quitar
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {/* Formulario: agregar o cambiar */}
      {form && !pending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/60 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 p-6 rounded-3xl shadow-2xl max-w-md w-full mx-4 max-h-[90vh] overflow-y-auto relative">
            <button type="button" onClick={() => setForm(null)} className="absolute top-4 right-4 text-slate-500 hover:text-white" aria-label="Cerrar">
              <X size={20} />
            </button>
            <h3 className="text-xl font-bold text-white mb-4">{form.mode === 'add' ? 'Agregar clase fija' : 'Cambiar clase fija'}</h3>
            <div className="space-y-4">
              {form.mode === 'add' ? (
                <>
                  <div>
                    <label htmlFor="ct-service" className="block text-slate-400 text-sm mb-2">Clase</label>
                    <select
                      id="ct-service"
                      value={form.serviceId}
                      onChange={e => {
                        const s = serviceOf(e.target.value);
                        setForm({ ...form, serviceId: e.target.value, professionalId: teacherMode ? form.professionalId : s?.professionalId || form.professionalId });
                      }}
                      className={inputClass}
                    >
                      {classServices.map(s => (
                        <option key={s.id} value={s.id}>{s.title}</option>
                      ))}
                    </select>
                  </div>
                  <fieldset>
                    <legend className="block text-slate-400 text-sm mb-2">Días</legend>
                    <div className="flex flex-wrap gap-2">
                      {WEEK_DAYS.map(d => {
                        const on = form.weekdays.includes(d.id);
                        return (
                          <label key={d.id} className={`px-3 py-2 rounded-lg border text-sm cursor-pointer ${on ? 'border-amber-500 text-amber-500' : 'border-slate-700 text-slate-400'}`}>
                            <input
                              type="checkbox"
                              className="sr-only"
                              checked={on}
                              onChange={() =>
                                setForm({ ...form, weekdays: on ? form.weekdays.filter(w => w !== d.id) : [...form.weekdays, d.id] })
                              }
                            />
                            {d.label}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                </>
              ) : (
                <>
                  <p className="text-white font-bold">{serviceOf(form.classTime.serviceId)?.title}</p>
                  <div>
                    <label htmlFor="ct-day" className="block text-slate-400 text-sm mb-2">Día</label>
                    <select id="ct-day" value={form.weekday} onChange={e => setForm({ ...form, weekday: Number(e.target.value) })} className={inputClass}>
                      {WEEK_DAYS.map(d => (
                        <option key={d.id} value={d.id}>{d.label}</option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              <HourSelect id="ct-time" label="Hora" value={form.timeSlot} onChange={v => setForm({ ...form, timeSlot: v })} />
              {!teacherMode && (
                <div>
                  <label htmlFor="ct-pro" className="block text-slate-400 text-sm mb-2">Maestro</label>
                  <select id="ct-pro" value={form.professionalId} onChange={e => setForm({ ...form, professionalId: e.target.value })} className={inputClass}>
                    <option value="">Elige un maestro</option>
                    {activePros.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              )}
              {formError && <p className="text-red-400 text-sm">{formError}</p>}
              <div className="flex gap-3">
                <button type="button" onClick={() => setForm(null)} className="flex-1 py-3 rounded-xl font-bold text-slate-300 bg-slate-800 hover:bg-slate-700">
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => (form.mode === 'add' ? saveAdd(form) : reviewEdit(form))}
                  className="flex-1 py-3 rounded-xl font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60"
                >
                  Guardar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmar un cambio o quitar: las citas y avisos de R2 antes de guardar */}
      {pending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/60 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 p-6 rounded-3xl shadow-2xl max-w-md w-full mx-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-xl font-bold text-white mb-2">{pending.kind === 'remove' ? 'Quitar clase fija' : 'Cambiar clase fija'}</h3>
            <p className="text-slate-400 text-sm">
              {serviceOf(pending.classTime.serviceId)?.title} {esAt(pending.classTime.timeSlot)}
            </p>
            {pending.notices.map(n => (
              <p key={n} className="text-amber-400 text-sm mt-3">{n}</p>
            ))}
            {pending.lists.map((l, i) => renderList(l, `p-${i}`))}
            <div className="flex gap-3 mt-5">
              <button
                type="button"
                onClick={() => setPending(null)}
                className="flex-1 py-3 rounded-xl font-bold text-slate-300 bg-slate-800 hover:bg-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => (pending.kind === 'remove' ? confirmRemove(pending.classTime) : saveEdit(pending))}
                className={`flex-1 py-3 rounded-xl font-bold text-white disabled:opacity-60 ${pending.kind === 'remove' ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'}`}
              >
                {pending.kind === 'remove' ? 'Quitar' : 'Guardar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancelar un solo día (un festivo) */}
      {cancelFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/60 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 p-6 rounded-3xl shadow-2xl max-w-md w-full mx-4">
            <h3 className="text-xl font-bold text-white mb-2">Cancelar un día</h3>
            <p className="text-slate-400 text-sm mb-4">
              {serviceOf(cancelFor.serviceId)?.title} {esAt(cancelFor.timeSlot)}. Las demás semanas siguen igual, y se avisa por Telegram.
            </p>
            {(() => {
              const taken = new Set(cancellations.filter(x => x.classTimeId === cancelFor.id).map(x => x.classDate));
              const dates = nextClassDates(cancelFor, now, 12).filter(d => !taken.has(d));
              return dates.length === 0 ? (
                <p className="text-slate-400 text-sm">No hay fechas próximas para cancelar.</p>
              ) : (
                <div>
                  <label htmlFor="ct-date" className="block text-slate-400 text-sm mb-2">Fecha</label>
                  <select id="ct-date" value={cancelDate} onChange={e => setCancelDate(e.target.value)} className={inputClass}>
                    {dates.map(d => (
                      <option key={d} value={d}>{esDate(d)}</option>
                    ))}
                  </select>
                </div>
              );
            })()}
            <div className="flex gap-3 mt-5">
              <button type="button" onClick={() => setCancelFor(null)} className="flex-1 py-3 rounded-xl font-bold text-slate-300 bg-slate-800 hover:bg-slate-700">
                Cerrar
              </button>
              <button
                type="button"
                disabled={saving || !cancelDate}
                onClick={() => confirmCancel(cancelFor)}
                className="flex-1 py-3 rounded-xl font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60"
              >
                Cancelar ese día
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminClasses;
