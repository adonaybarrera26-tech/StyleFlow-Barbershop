import React, { useState } from 'react';
import { CalendarDays, CheckCircle2, MessageCircle, X } from 'lucide-react';
import { Booking, BusinessLocation, BusinessSettings, ClassCancellation, ClassTime, Professional, Service } from '../../types';
import { activeLocationIds, classErrorMessage, classLocationOf, classSlotsFor, hasFixedTimes, mexicoNow, teacherBusyWithClass } from '../../services/classes';
import { adminRescheduleBooking, getBookingProfessional } from '../../services/dataService';
import { effectiveSchedule, freeSpotsForServices, generateTimeSlots, toMinutes } from '../../services/slots';
import { buildCustomerWhatsAppLink, formatTime, getDateParts } from '../../services/format';
import { buildBusinessRescheduleMessage } from '../../services/ticket';

// Ventana del panel para que el negocio reagende una cita: elige día, con quién y una hora libre.
// La base de datos vuelve a revisar todo (admin_reschedule_booking): si el horario ya no se puede, la cita queda igual.
// Al terminar ofrece avisarle al cliente por WhatsApp con el antes y el ahora.

interface Props {
  booking: Booking;
  bookings: Booking[]; // todas las citas del negocio, para saber qué horarios están ocupados
  settings: BusinessSettings;
  locations: BusinessLocation[];
  professionals: Professional[];
  services: Service[]; // los servicios de hoy, para saber los lugares de cada clase
  classTimes?: ClassTime[]; // clases con horario fijo del negocio
  classCancellations?: ClassCancellation[];
  businessId: string;
  businessName: string;
  siteUrl: string;
  onClose: () => void;
  onDone: () => void; // la cita ya cambió: recargar la lista
  onError: (error: unknown, message: string) => void;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const errorText = (code: string): string => {
  switch (code) {
    case 'slot_taken': return 'Ese horario se acaba de ocupar. Elige otro.';
    case 'day_off': return 'Ese día no se atiende. Elige otro día.';
    case 'invalid_time': return 'Esa hora está fuera del horario de atención.';
    case 'past_time':
    case 'past_date': return 'Esa fecha u hora ya pasó.';
    case 'same_slot': return 'La cita ya está en ese día y hora.';
    case 'booking_not_found': return 'Esta cita ya no existe o ya pasó. Actualiza la lista.';
    case 'invalid_professional': return 'Esa persona ya no atiende en esta sucursal. Elige a otra.';
    case 'professional_required': return 'Elige con quién será la cita.';
    case 'too_many_bookings': return 'Este cliente ya tiene el máximo de citas próximas.';
    case 'invalid_services': return 'Uno de los servicios de esta cita ya no existe. Cancélala y aparta otra.';
    case 'not_allowed': return 'Tu cuenta no tiene permiso para cambiar citas de este negocio.';
    default: return 'No se pudo reagendar la cita. Intenta de nuevo.';
  }
};

const AdminReschedule: React.FC<Props> = ({
  booking, bookings, settings, locations, professionals, services, classTimes = [], classCancellations = [],
  businessId, businessName, siteUrl, onClose, onDone, onError
}) => {
  const todayKey = dayKey(new Date());
  // Los servicios de la cita con los lugares que tiene hoy cada uno (la cita guarda una copia sin ellos)
  const bookingServices = booking.selectedServices.map(s => ({ id: s.id, capacity: services.find(x => x.id === s.id)?.capacity ?? null }));
  const location = locations.find(l => l.id === booking.locationId) ?? null;
  // Sucursal de la cita como la resuelve la base: una cita vieja sin sucursal, en un negocio con una sola sucursal
  // activa, es de esa (create_booking hace lo mismo). Sirve para saber si otra cita es la misma clase (R1.5)
  const activeIds = activeLocationIds(locations);
  const bookingLocationId = booking.locationId ?? (activeIds.length === 1 ? activeIds[0] : null);
  // Quién puede atender en la sucursal de la cita (los que no tienen sucursal atienden en todas)
  const visiblePros = professionals.filter(p => p.active && (!p.locationId || p.locationId === booking.locationId));
  const hasPros = visiblePros.length > 0;
  const oldPro = professionals.find(p => p.id === booking.professionalId) ?? null;
  // Si la clase tiene maestro fijo (y sigue atendiendo ahí), solo se puede reagendar con él
  const teacherIds = Array.from(new Set(
    booking.selectedServices
      .map(s => services.find(x => x.id === s.id)?.professionalId)
      .filter((id): id is string => Boolean(id) && visiblePros.some(p => p.id === id))
  ));
  const proChoices = teacherIds.length === 1 ? visiblePros.filter(p => p.id === teacherIds[0]) : visiblePros;

  const [dateKey, setDateKey] = useState(() => {
    const own = dayKey(new Date(booking.date));
    return own < todayKey ? todayKey : own;
  });
  const [proId, setProId] = useState(
    proChoices.some(p => p.id === booking.professionalId) ? booking.professionalId ?? '' : teacherIds.length === 1 ? teacherIds[0] : ''
  );
  const [time, setTime] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState<Booking | null>(null);

  // Clase con horario fijo: no se elige con quién; cada hora trae el maestro de la clase fija (R5.3, R5.9)
  const fixedClass = booking.selectedServices.length === 1
    ? services.find(x => x.id === booking.selectedServices[0].id && hasFixedTimes(x.id, classTimes)) ?? null
    : null;

  const selectedPro = hasPros && !fixedClass ? visiblePros.find(p => p.id === proId) ?? null : null;
  const schedule = effectiveSchedule(location, settings, selectedPro);

  // Horas de la clase fija ese día, con lugares (todas las citas de esa clase a esa hora, R5.2),
  // sin las de hoy que ya llegaron (R5.12) ni las de una clase sin sucursal o de otra sucursal (R1.4)
  const fixedSlots = ((): { time: string; professionalId: string }[] => {
    if (!fixedClass) return [];
    const now = mexicoNow(new Date());
    const capacity = fixedClass.capacity ?? 1;
    return classSlotsFor(
      fixedClass.id, dateKey, classTimes, classCancellations, visiblePros.map(p => p.id),
      now.todayKey, now.nowMinutes, classLocationOf(fixedClass, activeLocationIds(locations)), booking.locationId ?? null
    )
      .filter(c => !(dateKey === dayKey(new Date(booking.date)) && c.timeSlot === booking.timeSlot))
      .filter(c => capacity - bookings.filter(b =>
        b.id !== booking.id && dayKey(new Date(b.date)) === dateKey && b.timeSlot === c.timeSlot &&
        (b.serviceIds ?? b.selectedServices.map(x => x.id)).includes(fixedClass.id)
      ).length > 0)
      .map(c => ({ time: c.timeSlot, professionalId: c.professionalId }));
  })();
  const fixedProOf = (t: string) => fixedSlots.find(x => x.time === t)?.professionalId ?? null;

  // Horarios libres del día elegido para ese profesional (o para la sucursal si no hay profesionales)
  const { slots, dayOff } = ((): { slots: string[]; dayOff: boolean } => {
    if (fixedClass) return { slots: fixedSlots.map(x => x.time), dayOff: false };
    if (hasPros && !selectedPro) return { slots: [], dayOff: false };
    const day = fromKey(dateKey);
    if (schedule.offDays.includes(day.getDay())) return { slots: [], dayOff: true };

    const needed = Math.max(booking.totalDuration || 0, schedule.slotInterval);
    const sameDay = (b: Booking) => dayKey(new Date(b.date)) === dateKey;
    // La cita que se mueve no cuenta como ocupada
    const dayBookings = bookings.filter(b =>
      b.id !== booking.id && sameDay(b) &&
      (selectedPro ? b.professionalId === selectedPro.id : (b.locationId ?? null) === (booking.locationId ?? null))
    );

    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const sameAsNow = (t: string) =>
      dateKey === dayKey(new Date(booking.date)) && t === booking.timeSlot &&
      (selectedPro?.id ?? null) === (booking.professionalId ?? null);

    const free = generateTimeSlots(schedule).filter(t =>
      freeSpotsForServices(toMinutes(t), needed, schedule, bookingServices, dayBookings, schedule.slotInterval, Boolean(selectedPro), bookingLocationId) > 0 &&
      !(dateKey === todayKey && toMinutes(t) <= nowMinutes) &&
      !sameAsNow(t) &&
      // Una cita libre no se cruza con una clase fija de su maestro (R5.7)
      !(selectedPro && teacherBusyWithClass(selectedPro.id, dateKey, t, booking.totalDuration || 0, classTimes, services, classCancellations))
    );
    return { slots: free, dayOff: false };
  })();

  const changeDate = (value: string) => {
    setDateKey(value);
    setTime('');
    setFormError('');
  };

  const changePro = (value: string) => {
    setProId(value);
    setTime('');
    setFormError('');
  };

  const save = async () => {
    if (!time || saving) return;
    setSaving(true);
    setFormError('');
    try {
      const newId = await adminRescheduleBooking(
        businessId,
        booking.id,
        fromKey(dateKey),
        time,
        // En una clase fija el servidor pone el maestro de la clase fija
        fixedClass ? null : selectedPro && selectedPro.id !== booking.professionalId ? selectedPro.id : null
      );
      // En una clase fija la cita nueva es con el maestro que puso el servidor: se lee de la cita guardada (R5.9)
      let savedProId = fixedClass ? fixedProOf(time) : selectedPro?.id ?? booking.professionalId ?? null;
      if (fixedClass) {
        try {
          const saved = await getBookingProfessional(businessId, newId);
          if (saved !== undefined) savedProId = saved;
        } catch (readError) {
          console.error('No se pudo leer el maestro de la cita', readError);
        }
      }
      setDone({
        ...booking,
        id: newId,
        date: `${dateKey}T12:00:00`,
        timeSlot: time,
        professionalId: savedProId,
        status: 'pending',
        remindedAt: null,
        reviewRequestedAt: null
      });
      onDone();
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      if (code === 'session_expired') {
        onError(e, 'Tu sesión venció. Vuelve a entrar.');
        return;
      }
      if (fixedClass && (code === 'not_a_class_time' || code === 'past_time')) {
        // Esa hora ya no es clase fija: se recargan las clases fijas y se elige otra hora (R5.10)
        setTime('');
        setFormError(classErrorMessage(code));
        onDone();
        return;
      }
      // Un cambio de la clase al mismo tiempo (deadlock) también se dice claro
      setFormError((fixedClass && classErrorMessage(code)) || errorText(code));
      // Si el horario se ocupó mientras tanto, se recargan las citas para que ya no aparezca
      if (code === 'slot_taken') onDone();
    } finally {
      setSaving(false);
    }
  };

  const firstName = booking.customerName.trim().split(/\s+/)[0];

  const whatsAppLink = (b: Booking) => {
    const newPro = professionals.find(p => p.id === b.professionalId);
    return buildCustomerWhatsAppLink(
      b.customerPhone,
      buildBusinessRescheduleMessage(
        b,
        { date: booking.date, timeSlot: booking.timeSlot, professionalName: oldPro?.name },
        {
          businessName,
          siteUrl,
          locationName: location?.name,
          locationAddress: location?.address,
          professionalName: newPro?.name
        }
      )
    );
  };

  const doneParts = done ? getDateParts(fromKey(dateKey)) : null;
  const donePro = done ? professionals.find(p => p.id === done.professionalId)?.name : undefined;
  const oldParts = getDateParts(new Date(booking.date));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700 p-6 sm:p-8 rounded-3xl shadow-2xl max-w-md w-full mx-4 relative max-h-[90vh] overflow-y-auto transform animate-in zoom-in-95 duration-200">
        <button
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute top-4 right-4 text-slate-500 hover:text-white transition-colors"
        >
          <X size={20} />
        </button>

        {done && doneParts ? (
          <div className="flex flex-col items-center text-center gap-4">
            <div className="w-16 h-16 rounded-full flex items-center justify-center bg-green-500/10 text-green-500">
              <CheckCircle2 size={32} />
            </div>
            <h3 className="text-xl font-bold text-white">Cita reagendada</h3>
            <p className="text-slate-400">
              La cita de {booking.customerName} quedó el {doneParts.weekday.toLowerCase()} {doneParts.full} a las {formatTime(done.timeSlot)}
              {donePro ? ` con ${donePro}` : ''}. Volvió a "Por confirmar". ¿Quieres avisarle a {firstName} por WhatsApp?
            </p>
            <a
              href={whatsAppLink(done)}
              target="_blank"
              rel="noreferrer"
              onClick={onClose}
              className="w-full bg-green-600 hover:bg-green-700 text-paper py-3 rounded-xl font-bold transition-colors flex items-center justify-center gap-2 shadow-lg shadow-green-900/20"
            >
              <MessageCircle size={20} />
              Avisar por WhatsApp
            </a>
            <button
              onClick={onClose}
              className="w-full py-3 rounded-xl font-bold text-slate-300 bg-slate-800 hover:bg-slate-700 transition-all"
            >
              Ahora no
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-3 pr-6">
              <div className="w-12 h-12 shrink-0 rounded-full flex items-center justify-center bg-amber-500/10 text-amber-500">
                <CalendarDays size={24} />
              </div>
              <div>
                <h3 className="text-xl font-bold text-white">Reagendar cita</h3>
                <p className="text-slate-400 text-sm">
                  {booking.customerName}
                  {booking.folio ? ` · ${booking.folio}` : ''}
                </p>
              </div>
            </div>

            <p className="text-slate-400 text-sm">
              Ahora: {oldParts.weekday.toLowerCase()} {oldParts.full} a las {formatTime(booking.timeSlot)}
              {oldPro ? ` con ${oldPro.name}` : ''}. {booking.selectedServices.map(s => s.title).join(', ')}.
            </p>

            <div>
              <label htmlFor="reagendar-dia" className="block text-slate-400 text-sm mb-2">Nuevo día</label>
              <input
                id="reagendar-dia"
                type="date"
                min={todayKey}
                value={dateKey}
                onChange={e => e.target.value && changeDate(e.target.value)}
                className="w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-white outline-none focus:border-amber-500"
              />
            </div>

            {hasPros && !fixedClass && (
              <div>
                <label htmlFor="reagendar-con" className="block text-slate-400 text-sm mb-2">Con quién</label>
                <select
                  id="reagendar-con"
                  value={proId}
                  onChange={e => changePro(e.target.value)}
                  className="w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-white outline-none focus:border-amber-500"
                >
                  {!selectedPro && <option value="">Elige con quién</option>}
                  {proChoices.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <p className="text-slate-400 text-sm mb-2">Nueva hora</p>
              {hasPros && !fixedClass && !selectedPro ? (
                <p className="text-slate-500 text-sm">Primero elige con quién.</p>
              ) : !fixedClass && dayOff ? (
                <p className="text-slate-500 text-sm">{selectedPro ? `${selectedPro.name} no atiende ese día.` : 'Ese día no se atiende.'} Elige otro día.</p>
              ) : slots.length === 0 ? (
                <p className="text-slate-500 text-sm">
                  {fixedClass ? 'No hay clase con lugares ese día. Elige otro día.' : `No hay horarios libres ese día. Elige otro día${hasPros ? ' o a otra persona' : ''}.`}
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {slots.map(t => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => { setTime(t); setFormError(''); }}
                      aria-pressed={time === t}
                      className={`py-2 rounded-xl text-sm font-medium border transition-all ${
                        time === t
                          ? 'bg-white text-slate-900 border-white font-bold shadow-lg'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600 hover:bg-slate-800'
                      }`}
                    >
                      {formatTime(t)}
                      {fixedClass && (() => {
                        const teacher = professionals.find(p => p.id === fixedProOf(t));
                        return teacher ? <span className="block text-[11px] font-normal opacity-70 truncate">con {teacher.name.split(/\s+/)[0]}</span> : null;
                      })()}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {formError && <p role="alert" className="text-red-400 text-sm">{formError}</p>}

            <p className="text-slate-500 text-xs">
              Se conservan el folio y los servicios. La cita vuelve a "Por confirmar" y al guardar puedes avisarle al cliente por WhatsApp.
            </p>

            <div className="flex gap-3">
              <button
                onClick={onClose}
                className="flex-1 py-3 rounded-xl font-bold text-slate-300 bg-slate-800 hover:bg-slate-700 transition-all"
              >
                Volver
              </button>
              <button
                onClick={save}
                disabled={!time || saving}
                className="flex-1 py-3 rounded-xl font-bold text-paper bg-green-600 hover:bg-green-700 transition-all disabled:opacity-50"
              >
                {saving ? 'Guardando...' : 'Reagendar'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminReschedule;
