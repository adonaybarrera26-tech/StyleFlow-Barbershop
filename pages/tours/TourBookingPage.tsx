import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, Loader2, Minus, Plus, Ticket, MapPin, Clock, Users, CalendarDays, Camera } from 'lucide-react';
import { useBusiness } from '../../services/BusinessContext';
import { useLanguage } from '../../services/LanguageContext';
import { createTourBooking, getBusinessSettings, getServices, getUpcomingDepartures } from '../../services/dataService';
import { DEFAULT_SETTINGS, DEFAULT_WAIVER_TEXT } from '../../constants';
import { assetUrl } from '../../services/themes';
import {
  dateBlock,
  formatDuration,
  formatAmount,
  formatPrice,
  formatSlot,
  longDate,
  meetingPoint,
  partyText,
  relativeDay,
  seatLevel,
  seatText,
  seatsLeft
} from '../../services/tours';
import { BusinessSettings, Departure, MyBooking, Service, TicketState } from '../../types';
import CitySkyline from '../../components/CitySkyline';
import Captcha, { CaptchaHandle } from '../../components/Captcha';
import PrivacyNotice from '../../components/PrivacyNotice';
import { isCaptchaEnabled } from '../../services/turnstile';

// Reservar un tour: recorrido -> fecha de salida -> boletos (adultos y niños) -> datos.
// Cada boleto ocupa un lugar de la salida; la base de datos no deja apartar más lugares de los que quedan.

type Step = 'tour' | 'departure' | 'tickets' | 'details';
const STEPS: Step[] = ['tour', 'departure', 'tickets', 'details'];

// Celular: México (10 dígitos) o de otro país con su lada (hasta 15 dígitos)
const phoneDigits = (phone: string) => phone.replace(/\D/g, '');
const isValidPhone = (phone: string) => {
  const n = phoneDigits(phone).length;
  return n >= 10 && n <= 15;
};

const Counter: React.FC<{
  label: string;
  hint?: string;
  price: string;
  value: number;
  min: number;
  canAdd: boolean;
  onChange: (value: number) => void;
  addLabel: string;
  removeLabel: string;
}> = ({ label, hint, price, value, min, canAdd, onChange, addLabel, removeLabel }) => (
  <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-4">
    <div>
      <p className="font-display text-2xl leading-none text-white">{label}</p>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
      <p className="exif mt-2 text-xs text-amber-400">{price}</p>
    </div>
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => onChange(value - 1)}
        disabled={value <= min}
        aria-label={removeLabel}
        className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-700 text-slate-200 transition-colors hover:border-amber-500 disabled:opacity-30"
      >
        <Minus size={18} />
      </button>
      <span className="w-8 text-center font-display text-4xl leading-none text-white" aria-live="polite">{value}</span>
      <button
        type="button"
        onClick={() => onChange(value + 1)}
        disabled={!canAdd}
        aria-label={addLabel}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-500 text-black transition-colors hover:bg-amber-400 disabled:opacity-30"
      >
        <Plus size={18} />
      </button>
    </div>
  </div>
);

const TourBookingPage: React.FC = () => {
  const navigate = useNavigate();
  const routeState = useLocation().state as { tourId?: string; departureId?: string; prefill?: { customerName?: string; phone?: string } } | null;
  const { business, path, locations } = useBusiness();
  const { tr, pick, language } = useLanguage();

  const [tours, setTours] = useState<Service[]>([]);
  const [departures, setDepartures] = useState<Departure[]>([]);
  const [settings, setSettings] = useState<BusinessSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [step, setStep] = useState<Step>('tour');
  const [tourId, setTourId] = useState<string | null>(null);
  const [departureId, setDepartureId] = useState<string | null>(null);
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [customerName, setCustomerName] = useState(routeState?.prefill?.customerName ?? '');
  const [customerPhone, setCustomerPhone] = useState(routeState?.prefill?.phone ?? '');
  const [waiverAccepted, setWaiverAccepted] = useState(false);
  const [saving, setSaving] = useState(false);
  const captchaRef = useRef<CaptchaHandle>(null);
  const [formError, setFormError] = useState('');

  const load = async () => {
    const [list, deps, conf] = await Promise.all([
      getServices(business.id),
      getUpcomingDepartures(business.id),
      getBusinessSettings(business.id).catch(() => DEFAULT_SETTINGS)
    ]);
    setTours(list);
    setDepartures(deps);
    setSettings(conf);
    return { list, deps };
  };

  // Primera carga: si llega una salida o un tour elegido desde la portada, se salta a ese paso
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    load()
      .then(({ list, deps }) => {
        if (cancelled) return;
        const fromDeparture = routeState?.departureId ? deps.find(d => d.id === routeState.departureId && seatsLeft(d) > 0) : undefined;
        if (fromDeparture) {
          setTourId(fromDeparture.serviceId);
          setDepartureId(fromDeparture.id);
          setStep('tickets');
        } else if (routeState?.tourId && list.some(s => s.id === routeState.tourId)) {
          setTourId(routeState.tourId);
          setStep('departure');
        } else if (list.length === 1) {
          setTourId(list[0].id);
          setStep('departure');
        }
      })
      .catch(err => {
        console.error('No se pudieron cargar los tours', err);
        if (!cancelled) setLoadError(true);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business.id]);

  const tour = tours.find(s => s.id === tourId);
  const departure = departures.find(d => d.id === departureId);
  const tourDepartures = useMemo(() => departures.filter(d => d.serviceId === tourId), [departures, tourId]);
  const meet = meetingPoint(tour, departure, locations);
  const hasChildTicket = tour?.childPrice != null;
  const left = departure ? seatsLeft(departure) : 0;
  const party = adults + children;
  const maxParty = Math.min(left, 50);
  const total = tour ? adults * tour.price + children * (tour.childPrice || 0) : 0;
  const waiverText = settings.waiverText?.trim() || DEFAULT_WAIVER_TEXT;

  // Si cambian los lugares disponibles, los boletos no pueden pasarse
  useEffect(() => {
    if (!departure) return;
    if (party > maxParty) {
      const keepAdults = Math.max(1, Math.min(adults, maxParty));
      setAdults(keepAdults);
      setChildren(Math.max(0, Math.min(children, maxParty - keepAdults)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departure?.id, maxParty]);

  const chooseTour = (id: string) => {
    setTourId(id);
    setDepartureId(null);
    setFormError('');
    setStep('departure');
  };

  const chooseDeparture = (d: Departure) => {
    if (seatsLeft(d) <= 0) return;
    setDepartureId(d.id);
    setFormError('');
    if (!hasChildTicket) setChildren(0);
    setStep('tickets');
  };

  const goBack = () => {
    setFormError('');
    const index = STEPS.indexOf(step);
    // Con un solo tour no hay paso para elegirlo
    if (index <= 0 || (step === 'departure' && tours.length === 1)) {
      navigate(path('/'));
      return;
    }
    setStep(STEPS[index - 1]);
  };

  const refreshAfterError = async () => {
    try {
      await load();
    } catch (e) {
      console.error('No se pudieron actualizar las salidas', e);
    }
  };

  const submit = async () => {
    if (!tour || !departure) return;
    if (!customerName.trim() || !customerPhone.trim()) {
      setFormError(tr('Escribe tu nombre y tu número de celular.', 'Please enter your name and phone number.'));
      return;
    }
    if (!isValidPhone(customerPhone)) {
      setFormError(tr('Escribe un celular válido: 10 dígitos o con la lada de tu país.', 'Enter a valid phone number, with your country code if outside Mexico.'));
      return;
    }
    if (settings.waiverEnabled && !waiverAccepted) {
      setFormError(tr('Para reservar necesitas aceptar las condiciones.', 'You need to accept the terms to book.'));
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      // Comprobación anti-bots (Turnstile): casi siempre ya está lista; si no, espera unos segundos
      const captchaToken = isCaptchaEnabled() ? await captchaRef.current?.getToken() : undefined;
      const created = await createTourBooking(
        business.id,
        { customerName: customerName.trim(), customerPhone: customerPhone.trim(), departure, tour, adults, children },
        waiverAccepted,
        captchaToken
      );
      const ticket: MyBooking = {
        id: created.id,
        date: `${departure.date}T12:00:00`,
        timeSlot: departure.timeSlot,
        services: [tour],
        totalPrice: total,
        totalDuration: tour.durationMinutes,
        locationId: meet?.id ?? null,
        locationName: meet?.name,
        locationAddress: meet?.address,
        locationMapsUrl: meet?.mapsUrl,
        folio: created.folio,
        waiverAccepted,
        status: 'pending',
        departureId: departure.id,
        adults,
        children,
        partySize: party
      };
      const state: TicketState = { ticket, phone: customerPhone.trim(), customerName: customerName.trim() };
      navigate(path('/success'), { state });
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      if (code === 'not_enough_seats') {
        await refreshAfterError();
        setFormError(tr('Alguien apartó lugares antes que tú y ya no alcanzan. Revisa cuántos quedan.', 'Someone booked just before you and there are not enough spots left. Check what is available.'));
        setStep('tickets');
      } else if (code === 'departure_closed' || code === 'invalid_departure') {
        await refreshAfterError();
        setDepartureId(null);
        setFormError(tr('Esa salida ya no está disponible. Elige otra fecha, por favor.', 'That date is no longer available. Please pick another one.'));
        setStep('departure');
      } else if (code === 'invalid_tickets') {
        setFormError(tr('Revisa los boletos: al menos uno y como máximo 50.', 'Check your tickets: at least one and up to 50.'));
        setStep('tickets');
      } else if (code === 'waiver_required') {
        setFormError(tr('Para reservar necesitas aceptar las condiciones.', 'You need to accept the terms to book.'));
      } else if (code === 'invalid_phone') {
        setFormError(tr('Escribe un celular válido: 10 dígitos o con la lada de tu país.', 'Enter a valid phone number, with your country code if outside Mexico.'));
      } else if (code === 'invalid_name') {
        setFormError(tr('Escribe tu nombre.', 'Please enter your name.'));
      } else if (code === 'too_many_bookings') {
        setFormError(tr(
          `Ya tienes ${settings.maxBookingsPerPhone} reservas próximas con este número, que es el máximo. Cancela una en "Mis reservas" o espera a que pase.`,
          `You already have ${settings.maxBookingsPerPhone} upcoming bookings with this number, the maximum. Cancel one in "My bookings" or wait until it has passed.`
        ));
      } else if (code === 'rate_limited') {
        setFormError(tr('Están entrando muchas reservas en este momento. Espera unos minutos e intenta de nuevo.', 'Many bookings are coming in right now. Please wait a few minutes and try again.'));
      } else if (code === 'captcha_failed' || code === 'captcha_required' || code === 'captcha_unavailable') {
        setFormError(tr('No pudimos comprobar que eres una persona. Revisa tu internet e intenta de nuevo; si sigue igual, recarga la página.', "We couldn't confirm you're a person. Check your connection and try again; if it keeps happening, reload the page."));
      } else {
        setFormError(tr('No pudimos guardar tu reserva. Revisa tu internet e intenta de nuevo.', "We couldn't save your booking. Check your connection and try again."));
      }
    } finally {
      captchaRef.current?.reset(); // cada comprobación sirve una sola vez
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-slate-400" role="status" aria-label={tr('Cargando', 'Loading')}>
        <Loader2 className="animate-spin" size={32} />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-sm space-y-4 py-16 text-center">
        <h2 className="text-4xl text-white">{tr('No pudimos cargar los tours', "We couldn't load the tours")}</h2>
        <p className="text-slate-400">{tr('Revisa tu internet e intenta de nuevo.', 'Check your connection and try again.')}</p>
        <button onClick={() => window.location.reload()} className="rounded-xl bg-amber-500 px-6 py-3 font-bold text-black hover:bg-amber-400">
          {tr('Reintentar', 'Try again')}
        </button>
      </div>
    );
  }

  const stepIndex = STEPS.indexOf(step);
  const stepTitle: Record<Step, string> = {
    tour: tr('Elige tu recorrido', 'Choose your tour'),
    departure: tr('Elige la fecha', 'Choose the date'),
    tickets: tr('¿Cuántos van?', 'How many people?'),
    details: tr('Tus datos', 'Your details')
  };

  // Resumen que acompaña los pasos 3 y 4
  const summary = tour && departure && (
    <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
      <div className="pole h-2" aria-hidden="true" />
      <div className="space-y-3 p-5">
        <p className="font-display text-3xl leading-none text-white">{pick(tour.title, tour.titleEn)}</p>
        <div className="exif grid gap-2 text-xs text-slate-300">
          <span className="flex items-center gap-2"><CalendarDays size={14} className="text-amber-500" aria-hidden="true" /> {longDate(departure, language)}</span>
          <span className="flex items-center gap-2"><Clock size={14} className="text-amber-500" aria-hidden="true" /> {formatSlot(departure.timeSlot, language)} · {formatDuration(tour.durationMinutes)}</span>
          {meet && <span className="flex items-start gap-2"><MapPin size={14} className="mt-0.5 shrink-0 text-amber-500" aria-hidden="true" /> {meet.name}{meet.address ? ` · ${meet.address}` : ''}</span>}
          {step === 'details' && <span className="flex items-center gap-2"><Users size={14} className="text-amber-500" aria-hidden="true" /> {partyText(adults, children, language)}</span>}
        </div>
        {departure.note && <p className="text-sm text-amber-300">{departure.note}</p>}
        <div className="flex items-center justify-between border-t border-dashed border-slate-700 pt-3">
          <span className="text-sm text-slate-400">{tr('Total', 'Total')}</span>
          <span className="font-display text-3xl text-amber-400">{formatAmount(total)} <span className="exif align-top text-[11px] text-slate-400">MXN</span></span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-2xl pb-28 md:pb-10">
      {/* Encabezado con pasos */}
      <div className="mb-6 flex items-center gap-3">
        <button
          type="button"
          onClick={goBack}
          aria-label={tr('Regresar', 'Back')}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-700 text-slate-300 hover:border-amber-500 hover:text-white"
        >
          <ChevronLeft size={20} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="exif text-[11px] text-amber-400">
            {tr('PASO', 'STEP')} {stepIndex + 1} / {STEPS.length}
          </p>
          <h2 className="text-4xl leading-none text-white md:text-5xl">{stepTitle[step]}</h2>
        </div>
      </div>
      <div className="mb-8 grid grid-cols-4 gap-1.5" aria-hidden="true">
        {STEPS.map((s, i) => (
          <span key={s} className={`h-1 rounded-full ${i <= stepIndex ? 'bg-amber-500' : 'bg-slate-800'}`} />
        ))}
      </div>

      {formError && (
        <p className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300" role="alert">{formError}</p>
      )}

      {/* Paso 1: recorrido */}
      {step === 'tour' && (
        <ul className="space-y-4">
          {tours.length === 0 && (
            <li className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-slate-300">
              {tr('Todavía no hay recorridos publicados.', 'There are no tours published yet.')}
            </li>
          )}
          {tours.map(s => {
            const count = departures.filter(d => d.serviceId === s.id && seatsLeft(d) > 0).length;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => chooseTour(s.id)}
                  className="group flex w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 text-left transition-colors hover:border-amber-500"
                >
                  <span className="relative block w-28 shrink-0 overflow-hidden sm:w-40">
                    {s.photoUrl ? (
                      <img src={assetUrl(s.photoUrl)} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <CitySkyline className="h-full w-full" />
                    )}
                  </span>
                  <span className="flex flex-1 flex-col p-4">
                    <span className="font-display text-2xl leading-tight text-white">{pick(s.title, s.titleEn)}</span>
                    <span className="exif mt-1 text-[11px] text-slate-400">
                      {formatDuration(s.durationMinutes)} · {formatPrice(s.price)}
                      {s.childPrice != null ? ` · ${tr('niño', 'child')} ${formatPrice(s.childPrice)}` : ''}
                    </span>
                    <span className={`mt-3 text-xs font-semibold ${count > 0 ? 'text-amber-400' : 'text-slate-500'}`}>
                      {count > 0
                        ? tr(`${count} ${count === 1 ? 'fecha disponible' : 'fechas disponibles'}`, `${count} ${count === 1 ? 'date available' : 'dates available'}`)
                        : tr('Sin fechas por ahora', 'No dates yet')}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Paso 2: salida */}
      {step === 'departure' && tour && (
        <div className="space-y-4">
          <p className="text-slate-300">
            <span className="font-semibold text-white">{pick(tour.title, tour.titleEn)}</span> · {formatDuration(tour.durationMinutes)}
          </p>
          {tourDepartures.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-slate-300">
              {tr('Por ahora no hay fechas para este recorrido. Escríbenos por WhatsApp y te avisamos.', 'No dates for this tour right now. Message us on WhatsApp and we will let you know.')}
            </div>
          ) : (
            <ul className="space-y-3">
              {tourDepartures.map(d => {
                const block = dateBlock(d, language);
                const rel = relativeDay(d, language);
                const soldOut = seatsLeft(d) <= 0;
                const level = seatLevel(d);
                const place = meetingPoint(tour, d, locations);
                return (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => chooseDeparture(d)}
                      disabled={soldOut}
                      className={`flex w-full items-center gap-4 rounded-xl border p-4 text-left transition-colors ${
                        departureId === d.id ? 'border-amber-500 bg-amber-500/10' : 'border-slate-800 bg-slate-900 hover:border-amber-500'
                      } disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      <span className="exif flex w-16 shrink-0 flex-col items-center rounded-lg border border-slate-700 py-2 text-center">
                        <span className="text-[10px] text-amber-400">{block.weekday}</span>
                        <span className="font-display text-4xl leading-none text-white">{block.day}</span>
                        <span className="text-[10px] text-slate-400">{block.month}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-white">
                          {rel ? `${rel} · ` : ''}{formatSlot(d.timeSlot, language)}
                        </span>
                        {place && <span className="block truncate text-xs text-slate-400">{place.name}</span>}
                        {d.note && <span className="block text-xs text-amber-300">{d.note}</span>}
                      </span>
                      <span className={`shrink-0 text-right text-xs font-bold ${
                        level === 'soldout' ? 'text-slate-500' : level === 'last' ? 'text-red-400' : level === 'filling' ? 'text-amber-300' : 'text-emerald-400'
                      }`}>
                        {seatText(d, language)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Paso 3: boletos */}
      {step === 'tickets' && tour && departure && (
        <div className="space-y-4">
          {summary}
          <p className={`exif text-xs ${seatLevel(departure) === 'last' ? 'text-red-400' : 'text-slate-400'}`}>
            {seatText(departure, language)}
          </p>
          <Counter
            label={tr('Adultos', 'Adults')}
            price={formatPrice(tour.price)}
            value={adults}
            min={hasChildTicket ? 0 : 1}
            canAdd={party < maxParty}
            onChange={v => { setAdults(Math.max(0, v)); setFormError(''); }}
            addLabel={tr('Agregar un adulto', 'Add an adult')}
            removeLabel={tr('Quitar un adulto', 'Remove an adult')}
          />
          {hasChildTicket && (
            <Counter
              label={tr('Niños', 'Children')}
              hint={tour.childLabel || undefined}
              price={formatPrice(tour.childPrice || 0)}
              value={children}
              min={0}
              canAdd={party < maxParty}
              onChange={v => { setChildren(Math.max(0, v)); setFormError(''); }}
              addLabel={tr('Agregar un niño', 'Add a child')}
              removeLabel={tr('Quitar un niño', 'Remove a child')}
            />
          )}
          <button
            type="button"
            onClick={() => { if (party >= 1) { setFormError(''); setStep('details'); } }}
            disabled={party < 1 || party > maxParty}
            className="sticker flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-4 font-display text-2xl uppercase tracking-wider text-black hover:bg-amber-400 disabled:opacity-40"
          >
            {tr('Continuar', 'Continue')} · {formatPrice(total)}
          </button>
        </div>
      )}

      {/* Paso 4: datos */}
      {step === 'details' && tour && departure && (
        <div className="space-y-5">
          {summary}
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <label className="block">
              <span className="text-sm font-semibold text-slate-300">{tr('Nombre de quien reserva', 'Name for the booking')}</span>
              <input
                type="text"
                value={customerName}
                onChange={e => { setCustomerName(e.target.value); setFormError(''); }}
                autoComplete="name"
                maxLength={120}
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-amber-500"
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-slate-300">{tr('Celular (WhatsApp)', 'Phone (WhatsApp)')}</span>
              <input
                type="tel"
                inputMode="tel"
                value={customerPhone}
                onChange={e => { setCustomerPhone(e.target.value); setFormError(''); }}
                autoComplete="tel"
                placeholder={tr('55 1234 5678', '+1 555 123 4567')}
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-amber-500"
              />
              <span className="mt-1 block text-xs text-slate-500">
                {tr('Con este número ves, o cancelas, tu reserva en "Mis reservas".', 'Use this number to see or cancel your booking in "My bookings".')}
              </span>
            </label>
          </div>

          {settings.waiverEnabled && (
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h3 className="font-bold text-white">{tr('Condiciones del recorrido', 'Tour terms')}</h3>
              <div className="max-h-40 overflow-y-auto whitespace-pre-line rounded-xl border border-slate-800 bg-slate-950 p-4 text-sm leading-relaxed text-slate-300">
                {waiverText}
              </div>
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={waiverAccepted}
                  onChange={e => { setWaiverAccepted(e.target.checked); setFormError(''); }}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-amber-500"
                />
                <span className="text-sm text-slate-200">{tr('He leído y acepto las condiciones.', 'I have read and accept the terms.')}</span>
              </label>
            </div>
          )}

          <p className="flex items-start gap-2 text-xs text-slate-400">
            <Camera size={14} className="mt-0.5 shrink-0 text-amber-500" aria-hidden="true" />
            {tr('El pago se acuerda por WhatsApp con el organizador. Al reservar apartas tus lugares.', 'Payment is arranged on WhatsApp with the organizer. Booking holds your spots.')}
          </p>

          <PrivacyNotice language={language === 'en' ? 'en' : 'es'} />

          {isCaptchaEnabled() && <Captcha ref={captchaRef} language={language === 'en' ? 'en' : 'es'} />}

          <button
            type="button"
            onClick={submit}
            disabled={saving}
            className="sticker flex w-full items-center justify-center gap-3 rounded-xl bg-amber-500 py-4 font-display text-2xl uppercase tracking-wider text-black hover:bg-amber-400 disabled:opacity-60"
          >
            {saving ? <Loader2 className="animate-spin" size={22} aria-hidden="true" /> : <Ticket size={22} aria-hidden="true" />}
            {tr('Apartar mis lugares', 'Book my spots')}
          </button>
        </div>
      )}
    </div>
  );
};

export default TourBookingPage;
