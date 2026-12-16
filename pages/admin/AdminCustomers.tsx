import React, { useMemo, useRef, useState } from 'react';
import { Search, MessageCircle, Download, User, Gift, Undo2, X } from 'lucide-react';
import { Booking, LoyaltyDate } from '../../types';
import {
  CustomerSegment,
  CustomerSummary,
  agoText,
  buildComeBackMessage,
  buildGreetingMessage,
  isLapsed,
  matchesCustomerSearch,
  matchesSegment,
  summarizeCustomers
} from '../../services/customers';
import { buildCustomerWhatsAppLink, formatMXN, formatTime, lastTenDigits } from '../../services/format';
import {
  PanelLoyalty,
  buildLoyaltyWhatsApp,
  customersWithStamps,
  loyaltyDateLine,
  loyaltyErrorCode,
  loyaltyErrorMessage,
  loyaltyPanelLabel,
  UNDO_FAILED
} from '../../services/loyalty';
import { getLoyaltyDates, redeemLoyalty, undoRedemption } from '../../services/dataService';
import { w } from '../../services/words';

// R3.3: esta nota no pasa por w(): nombra la pestaña "Citas" y el botón «Cancelar cita», que se llaman igual en todos los negocios
const REDEEM_NOTE = 'Si no vino a alguna, bórrala en Citas con «Cancelar cita» y no le mandes el aviso de cancelación. Si a esa fecha y hora tiene varias citas, bórralas todas.';

const DAY_FORMAT = new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short' });
const formatDay = (day: string): string => {
  const [y, m, d] = day.split('-').map(Number);
  return DAY_FORMAT.format(new Date(y, m - 1, d));
};

const SEGMENTS: { id: CustomerSegment; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'new', label: 'Nuevos' },
  { id: 'frequent', label: 'Frecuentes' },
  { id: 'lapsed', label: 'Sin venir' }
];

const LAPSED_OPTIONS = [30, 60, 90, 180];

// Lista de clientes del negocio: salen de las citas, agrupadas por celular
// showSpending = false (Recepción): no se muestra cuánto ha gastado cada cliente, ni sale en el Excel
// loyalty: la tarjeta de lealtad que leyó el panel (#24). null = el negocio no la tiene o no se pudo leer: no se pinta (R3.9).
// canUndo: solo Dueño y Gerencia deshacen un premio de hoy (R3.5).
const AdminCustomers: React.FC<{
  bookings: Booking[];
  businessName: string;
  businessUrl: string;
  slug: string;
  showSpending?: boolean;
  businessId?: string;
  loyalty?: PanelLoyalty | null;
  canUndo?: boolean;
  onLoyaltyChanged?: () => void;
  onLoyaltySuccess?: (message: string) => void;
  onLoyaltyError?: (error: unknown, message: string) => void;
}> = ({
  bookings,
  businessName,
  businessUrl,
  slug,
  showSpending = true,
  businessId = '',
  loyalty = null,
  canUndo = false,
  onLoyaltyChanged = () => {},
  onLoyaltySuccess = () => {},
  onLoyaltyError = () => {}
}) => {
  const [search, setSearch] = useState('');
  const [segment, setSegment] = useState<CustomerSegment>('all');
  const [lapsedDays, setLapsedDays] = useState(30);
  // Filtro "Con premio listo" (R3.1). Sin tarjeta no sale ni filtra.
  const [readyOnly, setReadyOnly] = useState(false);
  const readyFilter = readyOnly && !!loyalty;
  // Confirmación de "Entregar premio" (R3.3): dates en null mientras se leen
  const [redeem, setRedeem] = useState<{ name: string; phone: string; dates: LoyaltyDate[] | null; error: string; saving: boolean } | null>(null);
  const datesReq = useRef(0);
  const [undoing, setUndoing] = useState('');

  const goal = loyalty?.program.goal ?? 0;
  const reward = loyalty?.program.reward ?? '';
  const customers = useMemo(
    () => customersWithStamps(summarizeCustomers(bookings), loyalty ? loyalty.balances : null),
    [bookings, loyalty]
  );
  const counts = useMemo(() => {
    const result = {} as Record<CustomerSegment, number>;
    SEGMENTS.forEach(s => {
      result[s.id] = customers.filter(c => matchesSegment(c, s.id, lapsedDays)).length;
    });
    return result;
  }, [customers, lapsedDays]);

  // Sellos de un cliente como los cuenta la base, con tope en la meta (R3.11). null sin tarjeta.
  const stampsOf = (c: { stamps: number | null }) => (loyalty && c.stamps !== null ? loyaltyPanelLabel(c.stamps, goal) : null);
  const readyCount = loyalty ? customers.filter(c => stampsOf(c)?.ready).length : 0;

  const list = customers.filter(
    c => matchesSegment(c, segment, lapsedDays) && matchesCustomerSearch(c, search) && (!readyFilter || !!stampsOf(c)?.ready)
  );

  const openRedeem = (name: string, phone: string) => {
    const n = ++datesReq.current;
    setRedeem({ name, phone, dates: null, error: '', saving: false });
    getLoyaltyDates(businessId, phone)
      .then(dates => {
        if (n !== datesReq.current) return;
        setRedeem(r => (r ? { ...r, dates, error: dates.length === 0 ? w('No pudimos leer sus citas. Intenta de nuevo.') : '' } : r));
      })
      .catch(() => {
        // Sin las fechas no se deja confirmar (R3.10)
        if (n !== datesReq.current) return;
        setRedeem(r => (r ? { ...r, dates: null, error: w('No pudimos leer sus citas. Intenta de nuevo.') } : r));
      });
  };

  const closeRedeem = () => {
    datesReq.current++;
    setRedeem(null);
  };

  const confirmRedeem = async () => {
    if (!redeem || !redeem.dates || redeem.dates.length === 0 || redeem.saving) return;
    setRedeem({ ...redeem, saving: true });
    try {
      await redeemLoyalty(businessId, redeem.phone);
      setRedeem(null);
      onLoyaltySuccess(`Premio entregado a ${redeem.name}.`);
    } catch (e) {
      setRedeem(null);
      onLoyaltyError(e, loyaltyErrorMessage(loyaltyErrorCode(e)));
    } finally {
      // Con éxito o con error se vuelven a leer los sellos (R3.7)
      onLoyaltyChanged();
    }
  };

  const undo = async (id: string) => {
    if (undoing) return;
    setUndoing(id);
    try {
      await undoRedemption(businessId, id);
      onLoyaltySuccess('Premio deshecho: sus sellos regresaron.');
    } catch (e) {
      onLoyaltyError(e, loyaltyErrorMessage(loyaltyErrorCode(e), UNDO_FAILED));
    } finally {
      setUndoing('');
      onLoyaltyChanged();
    }
  };

  const exportExcel = async () => {
    // xlsx se carga solo cuando hace falta para no hacer pesada la app
    const XLSX = await import('xlsx');
    const rows = list.map(c => ({
      'Cliente': c.name,
      'Celular': c.phone,
      'Citas pasadas': c.pastCount,
      'Próxima cita': c.next ? `${formatDay(c.next.day)} ${formatTime(c.next.timeSlot)}` : '',
      'Última cita': c.lastPastDay ? formatDay(c.lastPastDay) : '',
      ...(showSpending ? { 'Total gastado (MXN)': c.totalSpent } : {}),
      // Solo con tarjeta, con tope en la meta (R3.1, R3.11)
      ...(loyalty ? { 'Sellos': stampsOf(c)?.text ?? '' } : {})
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Clientes');
    XLSX.writeFile(wb, `${slug}_clientes.xlsx`);
  };

  const chip = 'rounded-full border px-2.5 py-1 whitespace-nowrap';

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="bg-slate-900 p-4 rounded-xl border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center gap-3 justify-between">
          <div className="relative flex-1 min-w-[220px] sm:max-w-xs">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar nombre o celular"
              aria-label="Buscar clientes por nombre o celular"
              className="bg-slate-800 text-slate-200 placeholder:text-slate-500 pl-9 pr-3 py-2 rounded-lg border border-slate-700 outline-none focus:border-amber-500 w-full"
            />
          </div>
          <button
            onClick={exportExcel}
            disabled={list.length === 0}
            className="flex items-center gap-2 bg-green-700 text-paper px-4 py-2 rounded-lg hover:bg-green-600 transition-colors shadow-lg shadow-green-900/20 disabled:opacity-40"
          >
            <Download size={18} />
            Exportar clientes
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tipo de cliente">
          {SEGMENTS.map(s => (
            <button
              key={s.id}
              onClick={() => setSegment(s.id)}
              aria-pressed={segment === s.id}
              className={`px-4 py-2 rounded-lg text-sm transition-all ${
                segment === s.id
                  ? 'bg-amber-600 text-white shadow-lg shadow-amber-900/20 ring-2 ring-amber-500 ring-offset-2 ring-offset-slate-900'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {s.label} ({counts[s.id]})
            </button>
          ))}
          {loyalty && (
            <button
              onClick={() => setReadyOnly(v => !v)}
              aria-pressed={readyFilter}
              className={`px-4 py-2 rounded-lg text-sm transition-all flex items-center gap-1.5 ${
                readyFilter
                  ? 'bg-amber-600 text-white shadow-lg shadow-amber-900/20 ring-2 ring-amber-500 ring-offset-2 ring-offset-slate-900'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Gift size={14} aria-hidden="true" /> Con premio listo ({readyCount})
            </button>
          )}
        </div>

        {segment === 'lapsed' && (
          <label className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
            Última cita hace más de
            <select
              value={lapsedDays}
              onChange={e => setLapsedDays(Number(e.target.value))}
              className="bg-slate-800 text-slate-200 px-3 py-2 rounded-lg border border-slate-700 outline-none focus:border-amber-500"
            >
              {LAPSED_OPTIONS.map(d => (
                <option key={d} value={d}>{d} días</option>
              ))}
            </select>
          </label>
        )}

        <p className="text-xs text-slate-500">
          Los clientes salen de sus citas y se agrupan por celular. <span className="text-slate-400">Nuevos:</span> una sola cita.{' '}
          <span className="text-slate-400">Frecuentes:</span> 3 o más citas pasadas.{' '}
          <span className="text-slate-400">Sin venir:</span> ya vinieron, no tienen cita próxima y pasó el tiempo que elijas.
        </p>
      </div>

      {list.length === 0 ? (
        <div className="bg-slate-900 rounded-xl p-12 text-center border border-slate-800">
          <User size={48} className="mx-auto text-slate-700 mb-4" />
          <p className="text-slate-500 text-lg">
            {customers.length === 0
              ? 'Todavía no hay clientes. Aparecen cuando alguien reserva.'
              : readyFilter
                ? 'Nadie tiene su premio listo todavía.'
                : 'No hay clientes con ese filtro.'}
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {list.map((c: CustomerSummary & { stamps: number | null }) => {
            const lapsed = isLapsed(c, lapsedDays);
            const card = stampsOf(c);
            const todayRedemptions = canUndo && loyalty ? loyalty.redemptions.filter(r => r.phoneKey === lastTenDigits(c.phone)) : [];
            return (
              <li key={c.key} className="bg-slate-900 rounded-xl border border-slate-800 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{c.name}</p>
                    <p className="text-slate-500 text-xs font-mono mt-0.5">{c.phone}</p>
                  </div>
                  <p className="text-sm font-bold text-slate-200 whitespace-nowrap">
                    {c.pastCount > 0 ? `${c.pastCount} ${c.pastCount === 1 ? 'cita' : 'citas'}` : 'Nuevo'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  {c.next && (
                    <span className={`${chip} border-amber-500/30 bg-amber-500/10 text-amber-500`}>
                      Próxima: {formatDay(c.next.day)} · {formatTime(c.next.timeSlot)}
                    </span>
                  )}
                  {c.daysSinceLast !== null && (
                    <span className={`${chip} border-slate-700 bg-slate-800 text-slate-300`}>Última: {agoText(c.daysSinceLast)}</span>
                  )}
                  {showSpending && c.totalSpent > 0 && (
                    <span className={`${chip} border-slate-700 bg-slate-800 text-slate-300`}>{formatMXN(c.totalSpent)} en total</span>
                  )}
                  {card && (
                    <span className={`${chip} border-slate-700 bg-slate-800 text-slate-300`}>Sellos: {card.text}</span>
                  )}
                  {card && card.ready && (
                    <span className={`${chip} border-amber-500/40 bg-amber-500/15 text-amber-400 font-bold`}>Premio listo</span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <a
                    href={buildCustomerWhatsAppLink(c.phone, buildGreetingMessage(c, businessName))}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 whitespace-nowrap border border-green-600 text-green-400 hover:bg-green-600/10 text-sm font-bold px-4 py-2 rounded-lg transition-colors"
                  >
                    <MessageCircle size={16} aria-hidden="true" /> Escribir
                  </a>
                  {lapsed && (
                    <a
                      href={buildCustomerWhatsAppLink(c.phone, buildComeBackMessage(c, businessName, `${businessUrl}/booking`))}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 whitespace-nowrap bg-green-600 hover:bg-green-700 text-paper text-sm font-bold px-4 py-2 rounded-lg transition-colors"
                    >
                      <MessageCircle size={16} aria-hidden="true" /> Invitar a volver
                    </a>
                  )}
                  {card && card.ready && (
                    <>
                      <a
                        href={buildCustomerWhatsAppLink(c.phone, buildLoyaltyWhatsApp(c.name, businessName, reward))}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 whitespace-nowrap border border-green-600 text-green-400 hover:bg-green-600/10 text-sm font-bold px-4 py-2 rounded-lg transition-colors"
                      >
                        <MessageCircle size={16} aria-hidden="true" /> Avisar del premio
                      </a>
                      <button
                        onClick={() => openRedeem(c.name, c.phone)}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap bg-amber-600 hover:bg-amber-500 text-white text-sm font-bold px-4 py-2 rounded-lg transition-colors"
                      >
                        <Gift size={16} aria-hidden="true" /> Entregar premio
                      </button>
                    </>
                  )}
                  {todayRedemptions.map(r => (
                    <button
                      key={r.id}
                      onClick={() => undo(r.id)}
                      disabled={undoing !== ''}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap border border-slate-600 text-slate-300 hover:bg-slate-800 text-sm px-4 py-2 rounded-lg transition-colors disabled:opacity-40"
                    >
                      <Undo2 size={16} aria-hidden="true" /> Deshacer premio de hoy
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {redeem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-premio">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 w-full max-w-md space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h3 id="titulo-premio" className="text-lg font-bold text-white">Entregar premio a {redeem.name}</h3>
              <button onClick={closeRedeem} aria-label="Cerrar" className="text-slate-500 hover:text-white">
                <X size={20} />
              </button>
            </div>
            <p className="text-sm text-slate-300">{w('Las citas que cuentan para este premio:')}</p>
            {redeem.dates === null && !redeem.error && <p className="text-sm text-slate-500">Cargando…</p>}
            {redeem.dates && redeem.dates.length > 0 && (
              <ul className="text-sm text-slate-200 space-y-1 max-h-60 overflow-y-auto">
                {redeem.dates.map(d => (
                  <li key={`${d.date}-${d.time}`}>{loyaltyDateLine(d)}</li>
                ))}
              </ul>
            )}
            {redeem.error && <p className="text-sm text-red-400">{redeem.error}</p>}
            <p className="text-xs text-slate-400">{REDEEM_NOTE}</p>
            <div className="flex justify-end gap-3">
              <button onClick={closeRedeem} className="px-4 py-2 rounded-lg text-slate-300 hover:bg-slate-800">Cerrar</button>
              <button
                onClick={confirmRedeem}
                disabled={!redeem.dates || redeem.dates.length === 0 || redeem.saving}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold disabled:opacity-40"
              >
                Confirmar entrega
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminCustomers;
