import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Loader2, Calendar, Clock, RefreshCw, Ticket } from 'lucide-react';
import { MyBooking, MyLoyalty, RescheduleState, TicketState } from '../../types';
import { getMyBookings, cancelMyBooking, getMyLoyalty } from '../../services/dataService';
import { useBusiness } from '../../services/BusinessContext';
import { getCategory, isTours } from '../../services/categories';
import { useLanguage } from '../../services/LanguageContext';
import { formatSlot, longDate, partyText } from '../../services/tours';
import { buildWhatsAppLink, formatMXN, formatTime, getDateParts, isValidMexicanPhone } from '../../services/format';
import { buildCancelMessage } from '../../services/ticket';
import { CancelConfirmModal, CancelledNotice } from '../../components/CancelDialogs';
import StatusChip from '../../components/StatusChip';
import { canReschedule, policyNotice } from '../../services/policy';
import { w } from '../../services/words';
import LoyaltyCard from '../../components/LoyaltyCard';

const MyBookingsPage: React.FC = () => {
  const { business, path } = useBusiness();
  const { tr, language } = useLanguage();
  const en = language === 'en';
  // Los tours reciben turistas: aceptan celulares de otros países (con su lada, hasta 15 dígitos)
  const tours = isTours(business.category);
  const PHONE_ERROR = tours
    ? tr('Escribe un celular válido: 10 dígitos o con la lada de tu país.', 'Enter a valid phone number, with your country code if outside Mexico.')
    : 'Escribe un número de celular válido de 10 dígitos.';
  const phoneOk = (value: string) => {
    if (!tours) return isValidMexicanPhone(value);
    const n = value.replace(/\D/g, '').length;
    return n >= 10 && n <= 15;
  };
  const noun = tours ? tr('reservas', 'bookings') : w('citas');
  const navigate = useNavigate();
  const { icon: CategoryIcon } = getCategory(business.category);
  const [phone, setPhone] = useState('');
  // Celular con el que se hizo la última búsqueda (con ese mismo se cancela)
  const [searchedPhone, setSearchedPhone] = useState<string | null>(null);
  const [bookings, setBookings] = useState<MyBooking[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [bookingToCancel, setBookingToCancel] = useState<MyBooking | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelledBooking, setCancelledBooking] = useState<MyBooking | null>(null);
  // Tarjeta de lealtad del celular de la búsqueda más reciente (R2.1, R2.6). Cada búsqueda toma un número;
  // la respuesta de una búsqueda vieja que llega tarde se descarta.
  const [loyalty, setLoyalty] = useState<MyLoyalty | null>(null);
  const searchRef = useRef(0);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = ++searchRef.current;
    setLoyalty(null);
    if (!phoneOk(phone)) {
      setError(PHONE_ERROR);
      return;
    }
    setError('');
    setLoading(true);
    try {
      const list = await getMyBookings(business.id, phone.trim());
      setBookings(list);
      setSearchedPhone(phone.trim());
      // La tarjeta va aparte: si falla, las citas se ven igual y sin mensaje de error (R2.5)
      getMyLoyalty(business.id, phone.trim())
        .then(card => { if (n === searchRef.current) setLoyalty(card); })
        .catch(() => { if (n === searchRef.current) setLoyalty(null); });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setSearchedPhone(null);
      setError(code === 'invalid_phone' ? PHONE_ERROR : code === 'rate_limited'
        ? tr('Hubo muchas búsquedas seguidas desde tu conexión. Espera unos minutos e intenta de nuevo.', 'Too many searches from your connection. Wait a few minutes and try again.')
        : tr(`No pudimos buscar tus ${noun}. Revisa tu internet e intenta de nuevo.`, "We couldn't search your bookings. Check your connection and try again."));
    } finally {
      setLoading(false);
    }
  };

  // Ver el ticket completo de una cita (con calendario, imagen, reagendar y cancelar)
  const openTicket = (b: MyBooking) => {
    if (!searchedPhone) return;
    const state: TicketState = { ticket: b, phone: searchedPhone };
    navigate(path('/success'), { state });
  };

  const openReschedule = (b: MyBooking) => {
    if (!searchedPhone) return;
    const state: { reschedule: RescheduleState } = { reschedule: { ticket: b, phone: searchedPhone } };
    navigate(path('/booking'), { state });
  };

  const confirmCancel = async () => {
    if (!bookingToCancel || !searchedPhone) return;
    const target = bookingToCancel;
    setCancelling(true);
    try {
      const done = await cancelMyBooking(business.id, target.id, searchedPhone);
      setBookingToCancel(null);
      if (done) {
        setBookings(prev => prev.filter(b => b.id !== target.id));
        setCancelledBooking(target);
      } else {
        setError(tr('No se pudo cancelar. Puede que ya se haya cancelado o que ya haya pasado.', 'It could not be cancelled. It may have already been cancelled or already passed.'));
        try {
          setBookings(await getMyBookings(business.id, searchedPhone));
        } catch (refreshError) {
          console.error('No se pudo actualizar la lista', refreshError);
        }
      }
    } catch (err) {
      setBookingToCancel(null);
      setError(tr('No pudimos cancelar. Revisa tu internet e intenta de nuevo.', "We couldn't cancel. Check your connection and try again."));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6 pb-24 animate-in fade-in">
      <div>
        <h2 className="text-3xl font-bold text-white">{tr('Mis reservas', 'My bookings')}</h2>
        <p className="text-slate-400 mt-1">{tr(`Escribe el celular con el que reservaste para ver y cancelar tus ${noun}.`, 'Enter the phone number you booked with to see or cancel your bookings.')}</p>
      </div>

      <form onSubmit={handleSearch} className="bg-slate-900 p-6 rounded-2xl border border-slate-800 space-y-4">
        <div>
          <label htmlFor="mis-reservas-celular" className="block text-sm font-medium text-slate-400 mb-2">{tr('Celular (WhatsApp)', 'Phone (WhatsApp)')}</label>
          <input
            id="mis-reservas-celular"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => { setPhone(e.target.value); setError(''); setSearchedPhone(null); setLoyalty(null); }}
            className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white focus:ring-2 focus:ring-amber-500 focus:border-transparent outline-none transition-all placeholder:text-slate-600"
            placeholder="55 1234 5678"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="sticker w-full bg-amber-500 text-black py-3 rounded-xl font-extrabold hover:bg-amber-400 flex justify-center items-center gap-2 disabled:opacity-60"
        >
          {loading ? <Loader2 size={20} className="animate-spin" /> : <Search size={20} />}
          {loading ? tr('Buscando...', 'Searching...') : tr(`Buscar mis ${noun}`, 'Find my bookings')}
        </button>
      </form>

      {error && (
        <p className="text-red-500 text-sm text-center bg-red-500/10 py-3 px-4 rounded-xl border border-red-500/20" role="alert">{error}</p>
      )}

      {searchedPhone !== null && loyalty && <LoyaltyCard loyalty={loyalty} />}

      {searchedPhone !== null && bookings.length === 0 && (
        <div className="bg-slate-900/50 p-8 rounded-2xl border border-slate-800 text-center space-y-4">
          <CategoryIcon className="mx-auto text-slate-600" size={32} />
          <p className="text-slate-300">{tr(`No encontramos ${noun} próximas con ese número.`, 'We found no upcoming bookings with that number.')}</p>
          <Link
            to={path('/booking')}
            className="sticker inline-block bg-amber-500 text-black px-6 py-3 rounded-xl font-extrabold hover:bg-amber-400"
          >
            {tours ? tr('Reservar un tour', 'Book a tour') : w('Reservar una cita')}
          </Link>
        </div>
      )}

      {searchedPhone !== null && bookings.length > 0 && (
        <div className="space-y-4">
          <p className="text-sm text-slate-500">{tr(`Se muestran tus ${noun} de hoy en adelante.`, 'Showing your bookings from today on.')}</p>
          {bookings.map(b => {
            const parts = getDateParts(new Date(b.date));
            const isTour = !!b.departureId;
            const weekday = en ? longDate({ date: b.date.slice(0, 10) }, 'en').split(',')[0] : parts.weekday;
            const full = en ? longDate({ date: b.date.slice(0, 10) }, 'en').split(', ').slice(1).join(', ') : parts.full;
            return (
              <div key={b.id} className="bg-slate-900 p-5 rounded-2xl border border-slate-800 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  {b.folio ? (
                    <p className="text-xs text-slate-500">{tr('Folio', 'Code')} <span className="font-display text-lg tracking-[0.2em] text-amber-500 ml-1">{b.folio}</span></p>
                  ) : <span />}
                  <StatusChip status={b.status} />
                </div>
                <div className="flex justify-between items-start gap-4">
                  <div>
                    <p className="text-amber-500 font-bold flex items-center gap-2"><Calendar size={16} /> {weekday}</p>
                    <p className="text-slate-300 text-sm">{full}</p>
                  </div>
                  <p className="text-white font-bold text-xl flex items-center gap-2 whitespace-nowrap"><Clock size={18} className="text-slate-500" /> {en ? formatSlot(b.timeSlot, 'en') : formatTime(b.timeSlot)}</p>
                </div>

                <div className="bg-slate-950 rounded-xl p-4 border border-slate-800 space-y-2 text-sm">
                  {b.locationName && (
                    <div className="flex justify-between gap-4">
                      <span className="text-slate-500">{isTour ? tr('Punto de encuentro', 'Meeting point') : 'Sucursal'}</span>
                      <span className="text-slate-200 text-right">{b.locationName}</span>
                    </div>
                  )}
                  {b.professionalName && (
                    <div className="flex justify-between gap-4">
                      <span className="text-slate-500">Con</span>
                      <span className="text-slate-200 text-right">{b.professionalName}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-500">{isTour ? 'Tour' : 'Servicios'}</span>
                    <span className="text-slate-200 text-right">{b.services.map(s => (en && s.titleEn) || s.title).join(', ')}</span>
                  </div>
                  {isTour && (
                    <div className="flex justify-between gap-4">
                      <span className="text-slate-500">{tr('Personas', 'People')}</span>
                      <span className="text-slate-200 text-right">{partyText(b.adults, b.children, language)}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-500">{tr('Duración', 'Length')}</span>
                    <span className="text-slate-200">{b.totalDuration} min</span>
                  </div>
                  <div className="flex justify-between gap-4 pt-2 border-t border-slate-800">
                    <span className="text-slate-400 font-medium">{isTour ? 'Total' : 'Total a pagar en el local'}</span>
                    <span className="text-amber-500 font-bold">{formatMXN(b.totalPrice)}</span>
                  </div>
                </div>

                <div className={`grid gap-3 ${isTour || !canReschedule(business) ? 'grid-cols-1' : 'grid-cols-2'}`}>
                  <button
                    onClick={() => openTicket(b)}
                    className="py-3 rounded-xl font-bold text-slate-200 bg-slate-800 hover:bg-slate-700 transition-colors flex items-center justify-center gap-2 text-sm"
                  >
                    <Ticket size={16} aria-hidden="true" />
                    {tr('Ver ticket', 'View ticket')}
                  </button>
                  {!isTour && canReschedule(business) && <button
                    onClick={() => openReschedule(b)}
                    className="py-3 rounded-xl font-bold text-slate-200 bg-slate-800 hover:bg-slate-700 transition-colors flex items-center justify-center gap-2 text-sm"
                  >
                    <RefreshCw size={16} aria-hidden="true" />
                    Reagendar
                  </button>}
                </div>
                <button
                  onClick={() => setBookingToCancel(b)}
                  className="w-full py-3 rounded-xl font-bold text-red-400 bg-red-500/10 border border-red-500/20 hover:bg-red-500/20 transition-colors"
                >
                  {isTour ? tr('Cancelar reserva', 'Cancel booking') : w('Cancelar cita')}
                </button>
                {policyNotice(business) && (
                  <p className="text-slate-400 text-xs text-center">{policyNotice(business)}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Ventana para confirmar la cancelación */}
      {bookingToCancel && (
        <CancelConfirmModal
          ticket={bookingToCancel}
          busy={cancelling}
          onKeep={() => setBookingToCancel(null)}
          onConfirm={confirmCancel}
        />
      )}

      {/* Cita cancelada: fecha tachada, aviso al negocio y botón para apartar otra hora */}
      {cancelledBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/60 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto py-6">
          <div className="bg-slate-900 border border-slate-700 p-8 rounded-3xl shadow-2xl max-w-sm w-full mx-4 transform animate-in zoom-in-95 duration-200">
            <CancelledNotice
              ticket={cancelledBooking}
              whatsappHref={buildWhatsAppLink(business, buildCancelMessage(cancelledBooking, business.name), cancelledBooking.services)}
              onRebook={() => navigate(path('/booking'), { state: { prefill: { phone: searchedPhone || '' } } })}
              onClose={() => setCancelledBooking(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default MyBookingsPage;
