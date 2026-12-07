import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, MapPin, Clock, Instagram, Facebook, Phone, ArrowRight, Ticket, ShieldCheck, Users, Camera, Navigation } from 'lucide-react';
import { useBusiness } from '../../services/BusinessContext';
import { useLanguage } from '../../services/LanguageContext';
import { getServices, getUpcomingDepartures } from '../../services/dataService';
import { assetUrl } from '../../services/themes';
import { buildWhatsAppLink, buildCallLink, buildMapsLink } from '../../services/format';
import {
  dateBlock,
  formatDuration,
  formatAmount,
  formatPrice,
  formatSlot,
  meetingPoint,
  nextDepartureOf,
  relativeDay,
  seatLevel,
  seatText,
  seatsLeft
} from '../../services/tours';
import { Departure, Service } from '../../types';
import CitySkyline from '../../components/CitySkyline';
import Gallery from '../../components/Gallery';

// Portada de un negocio de tours: el visor de cámara con la ciudad de noche, las próximas salidas
// (como tira de película), cada recorrido con su ruta, la galería de fotos y el contacto.

// Reloj del visor: cuenta hacia arriba como una cámara grabando
const useTimecode = () => {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const id = window.setInterval(() => setSeconds(s => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `00:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
};

const levelColor: Record<ReturnType<typeof seatLevel>, string> = {
  open: 'text-emerald-400',
  filling: 'text-amber-300',
  last: 'text-red-400',
  soldout: 'text-slate-500'
};

// Barra de ocupación de una salida
const SeatBar: React.FC<{ departure: Departure }> = ({ departure }) => {
  const pct = Math.min(100, Math.round((departure.seatsTaken / departure.capacity) * 100));
  const level = seatLevel(departure);
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
      <div
        className={`h-full rounded-full ${level === 'last' ? 'bg-red-400' : level === 'soldout' ? 'bg-slate-600' : 'bg-amber-500'}`}
        style={{ width: `${Math.max(pct, 4)}%` }}
      />
    </div>
  );
};

// Foto del tour, o un cuadro de "película" con la ciudad si todavía no tiene foto
const TourCover: React.FC<{ tour: Service; index: number; total: number }> = ({ tour, index, total }) => (
  <div className="photo-frame viewfinder aspect-[4/3] w-full bg-slate-900">
    {tour.photoUrl ? (
      <img src={assetUrl(tour.photoUrl)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
    ) : (
      <CitySkyline className="h-full w-full" />
    )}
    <span className="vf-corner vf-tl" /><span className="vf-corner vf-tr" />
    <span className="exif absolute left-4 top-4 z-[4] rounded bg-slate-950/70 px-2 py-1 text-[10px] text-slate-200">
      {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
    </span>
  </div>
);

// Precio grande: la cantidad en grande y "MXN" chiquito al lado, para que no desacomode
const BigPrice = ({ amount, className }: { amount: number; className: string }) => (
  <p className={className}>
    {formatAmount(amount)} <span className="exif align-top text-[11px] text-slate-400">MXN</span>
  </p>
);

const TourHome: React.FC = () => {
  const { business, path, locations } = useBusiness();
  const { tr, pick, language, t } = useLanguage();
  const timecode = useTimecode();

  const [tours, setTours] = useState<Service[]>([]);
  const [departures, setDepartures] = useState<Departure[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getServices(business.id), getUpcomingDepartures(business.id).catch(() => [] as Departure[])])
      .then(([list, deps]) => {
        if (cancelled) return;
        setTours(list);
        setDepartures(deps);
      })
      .catch(err => console.error('No se pudieron cargar los tours', err))
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [business.id]);

  const tourById = useMemo(() => new Map(tours.map(s => [s.id, s])), [tours]);
  const upcoming = useMemo(() => departures.filter(d => tourById.has(d.serviceId)).slice(0, 8), [departures, tourById]);
  const minPrice = tours.length ? Math.min(...tours.flatMap(s => (s.childPrice != null ? [s.price, s.childPrice] : [s.price]))) : 0;

  // Barra fija (celular) cuando el botón de la portada ya salió de la pantalla
  const heroCta = useRef<HTMLAnchorElement>(null);
  const [showBar, setShowBar] = useState(false);
  useEffect(() => {
    const el = heroCta.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => setShowBar(!entry.isIntersecting), { threshold: 0 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const whatsappInfo = buildWhatsAppLink(
    business,
    language === 'en' ? 'Hi! I would like more information about your tours.' : 'Hola, me gustaría más información sobre sus recorridos.'
  );
  const heroPhoto = business.gallery[0];
  const tagline = pick(business.tagline, business.taglineEn);

  const contact = [
    { label: 'WhatsApp', href: whatsappInfo, icon: <MessageCircle size={20} />, external: true },
    { label: tr('Llamar', 'Call'), href: business.whatsappNumber ? buildCallLink(business) : '', icon: <Phone size={20} />, external: false },
    { label: 'Instagram', href: business.instagramUrl, icon: <Instagram size={20} />, external: true },
    { label: 'Facebook', href: business.facebookUrl, icon: <Facebook size={20} />, external: true }
  ].filter(c => c.href);

  return (
    <div className="-mx-4 -mt-4 pb-28 md:mx-0 md:mt-0 md:pb-12">
      {/* ---------- Portada: visor de cámara ---------- */}
      <section className="viewfinder relative overflow-hidden md:rounded-2xl" aria-labelledby="tour-hero-title">
        <div className="absolute inset-0 bg-slate-950">
          {heroPhoto ? (
            <img src={assetUrl(heroPhoto)} alt="" className="h-full w-full object-cover" />
          ) : (
            // En celular la ciudad ocupa la parte de arriba (completa) y el texto va abajo, sobre la calle oscura
            <CitySkyline className="absolute inset-x-0 top-0 h-[64%] w-full md:h-full" />
          )}
          {heroPhoto ? (
            <div className="absolute inset-0 bg-gradient-to-b from-slate-950/40 via-slate-950/10 to-slate-950" />
          ) : (
            <div className="hero-fade absolute inset-0" />
          )}
        </div>

        <span className="vf-corner vf-tl" /><span className="vf-corner vf-tr" /><span className="vf-corner vf-bl" /><span className="vf-corner vf-br" />
        <span className="vf-focus" aria-hidden="true" />

        {/* Datos del visor */}
        <div className="exif absolute left-5 right-5 top-5 z-[4] flex items-center justify-between text-[10px] text-slate-100 md:text-xs" aria-hidden="true">
          <span className="flex items-center gap-2"><span className="rec-dot" /> REC {timecode}</span>
          <span className="opacity-80">ISO 3200 · f/1.8 · 1/30</span>
        </div>

        <div className="relative z-[4] flex min-h-[78vh] flex-col justify-end px-6 pb-10 pt-28 md:min-h-[560px] md:px-12 md:pb-14">
          {business.logoUrl && (
            <img
              src={assetUrl(business.logoUrl)}
              alt=""
              className="mb-5 h-16 w-16 rounded-full object-cover shadow-[0_0_0_2px_rgb(var(--accent-500)),0_0_0_6px_rgb(var(--accent-500)/0.18),0_12px_30px_-8px_rgb(0_0_0/0.8)] md:h-20 md:w-20"
            />
          )}
          <p className="exif mb-4 flex items-center gap-2 text-[11px] text-amber-300">
            <MapPin size={13} aria-hidden="true" /> CDMX · 19.4326° N · 99.1332° {language === 'en' ? 'W' : 'O'}
          </p>
          <h1 id="tour-hero-title" className="text-[3.6rem] leading-[var(--h-leading)] text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)] md:text-[6.5rem]">
            {business.name}
          </h1>
          {tagline && <p className="lead-text mt-4 max-w-xl text-lg text-slate-200 md:text-xl">{tagline}</p>}

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              ref={heroCta}
              to={path('/booking')}
              className="sticker inline-flex items-center gap-3 rounded-xl bg-amber-500 px-7 py-4 font-display text-2xl uppercase tracking-wider text-black hover:bg-amber-400"
            >
              <Ticket size={22} aria-hidden="true" />
              {tr('Reserva tu lugar', 'Book your spot')}
            </Link>
            {upcoming.length > 0 && (
              <a href="#salidas" className="inline-flex items-center gap-2 font-semibold text-slate-200 underline decoration-amber-500 decoration-2 underline-offset-4 hover:text-white">
                {tr('Ver próximas salidas', 'See upcoming dates')} <ArrowRight size={16} aria-hidden="true" />
              </a>
            )}
          </div>

          {tours.length > 0 && (
            <dl className="exif mt-10 grid max-w-lg grid-cols-3 gap-4 border-t border-slate-700/70 pt-5 text-[11px] text-slate-400">
              <div>
                <dt>{tr('RECORRIDOS', 'TOURS')}</dt>
                <dd className="mt-1 font-display text-3xl text-white">{tours.length}</dd>
              </div>
              <div>
                <dt>{tr('DESDE', 'FROM')}</dt>
                <BigPrice amount={minPrice} className="mt-1 font-display text-3xl text-white" />
              </div>
              <div>
                <dt>{tr('DURACIÓN', 'LENGTH')}</dt>
                <dd className="mt-1 font-display text-3xl text-white">{formatDuration(tours[0].durationMinutes)}</dd>
              </div>
            </dl>
          )}
        </div>
      </section>

      <div className="px-4 md:px-0">
        {/* ---------- Próximas salidas (tira de película) ---------- */}
        <section id="salidas" className="mt-16 scroll-mt-24" aria-labelledby="salidas-titulo">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="exif text-[11px] text-amber-400">{tr('CARTELERA', 'NOW BOOKING')}</p>
              <h2 id="salidas-titulo" className="mt-1 text-5xl text-white md:text-6xl">{tr('Próximas salidas', 'Upcoming tours')}</h2>
            </div>
          </div>

          {!loaded ? (
            <div className="mt-6 flex gap-3 overflow-hidden" aria-hidden="true">
              {[0, 1, 2].map(i => <div key={i} className="h-44 w-60 shrink-0 animate-pulse rounded-xl bg-slate-900" />)}
            </div>
          ) : upcoming.length === 0 ? (
            <div className="mt-6 rounded-xl border border-slate-800 bg-slate-900 p-6">
              <p className="text-slate-300">
                {tr('Estamos preparando las próximas fechas. Escríbenos y te avisamos en cuanto abramos lugares.', 'New dates are coming soon. Message us and we will let you know as soon as spots open.')}
              </p>
              <a href={whatsappInfo} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 font-semibold text-amber-400 hover:text-amber-300">
                <MessageCircle size={18} aria-hidden="true" /> {tr('Avísame por WhatsApp', 'Notify me on WhatsApp')}
              </a>
            </div>
          ) : (
            <div className="-mx-4 mt-6 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0 [scrollbar-width:thin]">
              <div className="w-max min-w-full">
              <div className="film-strip h-3 bg-amber-500/90" aria-hidden="true" />
              <ul className="flex gap-3 bg-amber-500/90 px-3 py-1">
                {upcoming.map(d => {
                  const tour = tourById.get(d.serviceId)!;
                  const block = dateBlock(d, language);
                  const rel = relativeDay(d, language);
                  const soldOut = seatsLeft(d) <= 0;
                  return (
                    <li key={d.id} className="w-60 shrink-0">
                      <Link
                        to={path('/booking')}
                        state={soldOut ? undefined : { departureId: d.id }}
                        aria-disabled={soldOut}
                        onClick={e => { if (soldOut) e.preventDefault(); }}
                        className={`flex h-full flex-col rounded-md bg-slate-950 p-4 transition-transform ${soldOut ? 'opacity-60' : 'hover:-translate-y-0.5'}`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="exif flex w-14 shrink-0 flex-col items-center rounded border border-slate-700 py-1.5 text-center">
                            <span className="text-[9px] text-amber-400">{block.weekday}</span>
                            <span className="font-display text-3xl leading-none text-white">{block.day}</span>
                            <span className="text-[9px] text-slate-400">{block.month}</span>
                          </div>
                          <div className="min-w-0">
                            {rel && <span className="exif text-[10px] text-amber-400">{rel.toUpperCase()} · </span>}
                            <span className="exif text-[10px] text-slate-400">{formatSlot(d.timeSlot, language)}</span>
                            <p className="mt-1 font-display text-xl leading-tight text-white">{pick(tour.title, tour.titleEn)}</p>
                          </div>
                        </div>
                        <div className="mt-auto space-y-2 pt-4">
                          <SeatBar departure={d} />
                          <div className="flex items-center justify-between text-xs">
                            <span className={`font-semibold ${levelColor[seatLevel(d)]}`}>{seatText(d, language)}</span>
                            <span className="font-bold text-amber-400">{formatPrice(tour.price)}</span>
                          </div>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <div className="film-strip h-3 bg-amber-500/90" aria-hidden="true" />
              </div>
            </div>
          )}
        </section>

        {/* ---------- Los recorridos ---------- */}
        {tours.length > 0 && (
          <section className="mt-20" aria-labelledby="recorridos-titulo">
            <p className="exif text-[11px] text-amber-400">{tr('RECORRIDOS', 'OUR TOURS')}</p>
            <h2 id="recorridos-titulo" className="mt-1 text-5xl text-white md:text-6xl">{tr('Elige tu historia', 'Pick your story')}</h2>

            <ul className="mt-8 grid gap-8 md:grid-cols-2">
              {tours.map((tour, index) => {
                const next = nextDepartureOf(tour.id, departures);
                const meet = meetingPoint(tour, next, locations);
                const stops = tour.stops || [];
                return (
                  <li key={tour.id} className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
                    <TourCover tour={tour} index={index} total={tours.length} />
                    <div className="-mt-16 relative z-[4] px-5 pb-6">
                      <h3 className="font-display text-4xl leading-none text-white">{pick(tour.title, tour.titleEn)}</h3>
                      <div className="exif mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-300">
                        <span className="flex items-center gap-1"><Clock size={12} className="text-amber-500" aria-hidden="true" /> {formatDuration(tour.durationMinutes)}</span>
                        {next && (
                          <span className="flex items-center gap-1 text-amber-300">
                            <Camera size={12} aria-hidden="true" /> {tr('Próxima', 'Next')}: {dateBlock(next, language).day} {dateBlock(next, language).month} · {formatSlot(next.timeSlot, language)}
                          </span>
                        )}
                      </div>

                      {pick(tour.description || '', tour.descriptionEn) && (
                        <p className="mt-4 leading-relaxed text-slate-300">{pick(tour.description || '', tour.descriptionEn)}</p>
                      )}

                      {/* Ruta: lugares que se visitan */}
                      {stops.length > 0 && (
                        <div className="mt-5">
                          <p className="exif text-[10px] text-slate-500">{tr('LA RUTA', 'THE ROUTE')}</p>
                          <ol className="mt-3 space-y-0">
                            {stops.map((stop, i) => (
                              <li key={`${stop}-${i}`} className="relative flex items-start gap-3 pb-3 last:pb-0">
                                {i < stops.length - 1 && <span className="absolute left-[7px] top-4 h-full border-l border-dashed border-slate-600" aria-hidden="true" />}
                                <span className={`relative mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${i === 0 || i === stops.length - 1 ? 'border-amber-500 bg-amber-500' : 'border-amber-500 bg-slate-900'}`} aria-hidden="true" />
                                <span className="text-sm text-slate-200">{stop}</span>
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {meet && (
                        <a
                          href={buildMapsLink(meet.address || meet.mapsUrl ? meet : business)}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-5 flex items-start gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3 transition-colors hover:border-amber-500"
                        >
                          <Navigation size={16} className="mt-0.5 shrink-0 text-amber-500" aria-hidden="true" />
                          <span>
                            <span className="exif block text-[10px] text-slate-500">{tr('PUNTO DE ENCUENTRO', 'MEETING POINT')}</span>
                            <span className="block text-sm font-semibold text-white">{meet.name}</span>
                            {meet.address && <span className="block text-xs text-slate-400">{meet.address}</span>}
                          </span>
                        </a>
                      )}

                      {/* Precios y botón */}
                      <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-t border-slate-800 pt-5">
                        <div className="flex gap-6">
                          <div>
                            <p className="exif text-[10px] text-slate-500">{tr('ADULTO', 'ADULT')}</p>
                            <BigPrice amount={tour.price} className="font-display text-3xl leading-none text-amber-400" />
                          </div>
                          {tour.childPrice != null && (
                            <div>
                              <p className="exif text-[10px] text-slate-500">{tr('NIÑO', 'CHILD')}{tour.childLabel ? ` · ${tour.childLabel}` : ''}</p>
                              <BigPrice amount={tour.childPrice} className="font-display text-3xl leading-none text-amber-400" />
                            </div>
                          )}
                        </div>
                        {next ? (
                          <Link
                            to={path('/booking')}
                            state={{ tourId: tour.id }}
                            className="sticker inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 font-bold text-black hover:bg-amber-400"
                          >
                            {tr('Reservar', 'Book')} <ArrowRight size={16} aria-hidden="true" />
                          </Link>
                        ) : (
                          <a
                            href={buildWhatsAppLink(business, language === 'en'
                              ? `Hi! When is the next "${pick(tour.title, tour.titleEn)}" tour?`
                              : `Hola, ¿cuándo es la próxima salida de "${tour.title}"?`)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:border-amber-500"
                          >
                            <MessageCircle size={16} aria-hidden="true" /> {tr('Pedir fechas', 'Ask for dates')}
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* ---------- Qué incluye ---------- */}
        {business.perks.length > 0 && (
          <section className="mt-20" aria-labelledby="incluye-titulo">
            <p className="exif text-[11px] text-amber-400">{tr('LA EXPERIENCIA', 'THE EXPERIENCE')}</p>
            <h2 id="incluye-titulo" className="mt-1 text-5xl text-white">{tr('Qué incluye', "What's included")}</h2>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2">
              {business.perks.map((perk, i) => (
                <li key={perk} className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
                  <span className="exif flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-500/60 text-[11px] text-amber-400">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="font-semibold text-slate-100">{perk}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ---------- Galería ---------- */}
        <div className="flex justify-center">
          <Gallery
            images={business.gallery}
            businessName={business.name}
            title={tr('A través de la lente', 'Through the lens')}
            subtitle={tr('Fotos de nuestros recorridos. Toca una para verla grande.', 'Photos from our tours. Tap one to see it larger.')}
          />
        </div>

        {/* ---------- Cómo funciona ---------- */}
        <section className="mt-20" aria-labelledby="como-titulo">
          <p className="exif text-[11px] text-amber-400">{tr('EN 3 PASOS', 'IN 3 STEPS')}</p>
          <h2 id="como-titulo" className="mt-1 text-5xl text-white">{tr('Cómo reservar', 'How to book')}</h2>
          <ol className="mt-6 grid gap-3 md:grid-cols-3">
            {[
              { icon: <Camera size={20} />, es: 'Elige el recorrido y la fecha que te late.', en: 'Pick the tour and the date you like.' },
              { icon: <Users size={20} />, es: 'Di cuántos van: adultos y niños.', en: 'Tell us how many: adults and children.' },
              { icon: <Ticket size={20} />, es: 'Recibe tu boleto con folio y llega al punto de encuentro.', en: 'Get your ticket with a code and meet us at the meeting point.' }
            ].map((step, i) => (
              <li key={i} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
                <span className="exif text-[11px] text-slate-500">0{i + 1}</span>
                <span className="mt-2 flex text-amber-500" aria-hidden="true">{step.icon}</span>
                <p className="mt-3 text-slate-200">{tr(step.es, step.en)}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ---------- Contacto ---------- */}
        <section className="mt-20 text-center" aria-labelledby="contacto-titulo">
          <h2 id="contacto-titulo" className="text-5xl text-white">{tr('¿Dudas?', 'Questions?')}</h2>
          <p className="mt-2 text-slate-400">{tr('Escríbenos, con gusto te ayudamos a armar tu plan.', "Message us, we'll gladly help you plan your night.")}</p>
          <ul className="mt-6 flex flex-wrap justify-center gap-3">
            {contact.map(c => (
              <li key={c.label}>
                <a
                  href={c.href}
                  target={c.external ? '_blank' : undefined}
                  rel={c.external ? 'noreferrer' : undefined}
                  className="flex h-20 w-24 flex-col items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 text-sm font-semibold text-slate-200 transition-colors hover:border-amber-500 hover:text-white"
                >
                  <span className="text-amber-500">{c.icon}</span>
                  {c.label}
                </a>
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-16 text-center">
          <Link to={path('/admin')} className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-300">
            <ShieldCheck size={16} aria-hidden="true" />
            {t('adminPanel')}
          </Link>
        </div>
      </div>

      {/* Barra fija (celular) */}
      {showBar && (
        <div className="fixed bottom-[70px] left-0 right-0 z-40 border-t border-slate-800 bg-slate-950/95 p-3 backdrop-blur md:hidden">
          <Link
            to={path('/booking')}
            className="sticker mx-auto flex max-w-md items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 font-display text-xl uppercase tracking-wider text-black hover:bg-amber-400"
          >
            <Ticket size={20} aria-hidden="true" />
            {tr('Reserva tu lugar', 'Book your spot')}
          </Link>
        </div>
      )}
    </div>
  );
};

export default TourHome;
