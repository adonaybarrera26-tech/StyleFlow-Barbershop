import React, { useState } from 'react';
import { Star, MessageCircle, CheckCircle2, Settings, Share2 } from 'lucide-react';
import { Booking, Professional } from '../../types';
import { buildGenericReviewMessage, buildReviewRequestMessage } from '../../services/ticket';
import { buildCustomerWhatsAppLink, buildShareWhatsAppLink, formatTime, lastTenDigits } from '../../services/format';
import { localDay } from '../../services/customers';
import { REVIEW_WINDOW_DAYS, askedText, lastReviewByPhone, reviewCandidates } from '../../services/reviews';

interface Props {
  bookings: Booking[];
  businessName: string;
  reviewUrl: string; // el enlace guardado ('' = todavía no lo pone en Configuración)
  professionals: Professional[];
  tours: boolean;
  onMark: (b: Booking) => void; // marca "reseña pedida"
  onUndo: (b: Booking) => void; // quita la marca
  onOpenSettings: () => void;
  canConfigure?: boolean; // false (Recepción) = no puede poner el enlace; se le pide a quien administra el negocio
}

const pad = (n: number): string => String(n).padStart(2, '0');
const dayString = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const DAY_FORMAT = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'short' });

// Citas que ya terminaron (últimos 7 días) para pedir la reseña en Google por WhatsApp con un toque
const AdminReviews: React.FC<Props> = ({ bookings, businessName, reviewUrl, professionals, tours, onMark, onUndo, onOpenSettings, canConfigure = true }) => {
  const [showAll, setShowAll] = useState(false);
  const now = new Date();
  const today = dayString(now);
  const yesterday = dayString(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

  const ended = reviewCandidates(bookings, now);
  const pending = ended.filter(b => !b.reviewRequestedAt);
  const list = showAll ? ended : pending;
  const askedBefore = lastReviewByPhone(bookings);

  const proName = (b: Booking): string | undefined => professionals.find(p => p.id === b.professionalId)?.name;
  const linkFor = (b: Booking): string =>
    buildCustomerWhatsAppLink(b.customerPhone, buildReviewRequestMessage(b, { businessName, reviewUrl, professionalName: proName(b) }));
  const shareLink = buildShareWhatsAppLink(buildGenericReviewMessage({ businessName, reviewUrl, tours }));

  const dayLabel = (day: string): string => {
    if (day === today) return 'Hoy';
    if (day === yesterday) return 'Ayer';
    const [y, m, d] = day.split('-').map(Number);
    const text = DAY_FORMAT.format(new Date(y, m - 1, d)).replace('.', '');
    return text.charAt(0).toUpperCase() + text.slice(1);
  };

  const groups: { day: string; items: Booking[] }[] = [];
  for (const b of list) {
    const day = localDay(b.date);
    const group = groups.find(g => g.day === day);
    if (group) group.items.push(b);
    else groups.push({ day, items: [b] });
  }
  groups.forEach(g => g.items.sort((a, b) => a.timeSlot.localeCompare(b.timeSlot)));

  const chip = 'rounded-full border px-3 py-1 text-xs font-bold whitespace-nowrap transition-colors';

  return (
    <section className="bg-slate-900 rounded-xl border border-slate-800 p-4 sm:p-6 mb-6" aria-label="Reseñas en Google">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white">
          <Star size={20} className="text-amber-500" aria-hidden="true" /> Reseñas en Google
        </h2>
        {reviewUrl && ended.length > 0 && (
          <span className={`text-xs font-bold rounded-full px-3 py-1 border ${pending.length > 0 ? 'border-amber-500/30 bg-amber-500/10 text-amber-500' : 'border-green-500/30 bg-green-500/10 text-green-400'}`}>
            {pending.length > 0 ? `${pending.length} por pedir` : 'Todas pedidas'}
          </span>
        )}
      </div>

      {!reviewUrl ? (
        <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
          <p className="text-sm text-slate-300">
            {canConfigure
              ? <>Pega en Configuración el enlace de reseñas de tu Perfil de Negocio de Google y aquí podrás pedirle la reseña a cada cliente con un toque, en cuanto termine su {tours ? 'tour' : 'cita'}.</>
              : <>Todavía falta el enlace de reseñas de Google del negocio. Pídele a quien lo administra que lo ponga en Configuración y aquí podrás pedirle la reseña a cada cliente con un toque.</>}
          </p>
          {canConfigure && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="mt-3 inline-flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700"
          >
            <Settings size={14} aria-hidden="true" /> Poner mi enlace
          </button>
          )}
        </div>
      ) : (
        <>
          <p className="text-xs text-slate-500 mb-4">
            Cuando tu cliente ya terminó, toca “Pedir reseña”: se abre WhatsApp con el mensaje y tu enlace de Google. Pídela a todos por igual, sin regalos ni descuentos a cambio.
          </p>

          {ended.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Qué citas mostrar">
              <button
                type="button"
                onClick={() => setShowAll(false)}
                aria-pressed={!showAll}
                className={`${chip} ${!showAll ? 'border-amber-500 bg-amber-500/10 text-amber-500' : 'border-slate-700 text-slate-400 hover:text-slate-200'}`}
              >
                Por pedir ({pending.length})
              </button>
              <button
                type="button"
                onClick={() => setShowAll(true)}
                aria-pressed={showAll}
                className={`${chip} ${showAll ? 'border-amber-500 bg-amber-500/10 text-amber-500' : 'border-slate-700 text-slate-400 hover:text-slate-200'}`}
              >
                Todas ({ended.length})
              </button>
            </div>
          )}

          {ended.length === 0 ? (
            <p className="text-slate-400 text-sm">Aún no hay {tours ? 'reservas' : 'citas'} terminadas en los últimos {REVIEW_WINDOW_DAYS} días.</p>
          ) : list.length === 0 ? (
            <p className="text-slate-400 text-sm">Ya le pediste la reseña a todos los de los últimos {REVIEW_WINDOW_DAYS} días. 🙌</p>
          ) : (
            <div className="space-y-5">
              {groups.map(group => (
                <div key={group.day}>
                  <h3 className="text-sm font-bold text-amber-500 mb-2">{dayLabel(group.day)}</h3>
                  <ul className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden">
                    {group.items.map(b => {
                      const before = askedBefore.get(lastTenDigits(b.customerPhone || ''));
                      return (
                        <li key={b.id} className="p-3 sm:p-4 flex flex-wrap items-center gap-x-4 gap-y-3 bg-slate-900">
                          <div className="bg-slate-800 text-center py-1 px-2 rounded text-amber-500 font-bold border border-slate-700 whitespace-nowrap text-sm">
                            {formatTime(b.timeSlot)}
                          </div>
                          <div className="min-w-0 flex-1 basis-40">
                            <p className="font-bold text-white truncate">{b.customerName}</p>
                            <p className="text-xs text-slate-400 truncate">
                              {b.selectedServices.map(s => s.title).join(', ')}
                              {proName(b) ? ` · con ${proName(b)}` : ''}
                            </p>
                            {!b.reviewRequestedAt && before && (
                              <p className="text-xs text-slate-500 mt-0.5">Ya se la pediste {askedText(before, now)} en otra visita</p>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            {b.reviewRequestedAt ? (
                              <>
                                <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-bold text-green-400">
                                  <CheckCircle2 size={14} aria-hidden="true" /> Pedida {askedText(b.reviewRequestedAt, now)}
                                </span>
                                <a href={linkFor(b)} target="_blank" rel="noreferrer" className="text-xs text-slate-300 underline underline-offset-2 hover:text-white whitespace-nowrap">
                                  Mandar otra vez
                                </a>
                                <button type="button" onClick={() => onUndo(b)} className="text-xs text-slate-500 underline underline-offset-2 hover:text-slate-300">
                                  Deshacer
                                </button>
                              </>
                            ) : (
                              <a
                                href={linkFor(b)}
                                target="_blank"
                                rel="noreferrer"
                                onClick={() => onMark(b)}
                                className="inline-flex items-center gap-1.5 whitespace-nowrap bg-green-600 hover:bg-green-700 text-paper text-xs font-bold px-3 py-2 rounded-lg transition-colors"
                              >
                                <MessageCircle size={14} aria-hidden="true" /> Pedir reseña
                              </a>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 pt-4 border-t border-slate-800">
            <a
              href={shareLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 text-xs font-bold text-slate-300 hover:text-white"
            >
              <Share2 size={14} aria-hidden="true" /> Pedírsela a alguien sin {tours ? 'reserva' : 'cita'} (eliges el contacto en WhatsApp)
            </a>
          </div>
        </>
      )}
    </section>
  );
};

export default AdminReviews;
