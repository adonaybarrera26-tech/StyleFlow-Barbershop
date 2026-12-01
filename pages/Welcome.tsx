import React, { useLayoutEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DEMO_BUSINESSES, DEMO_BUSINESSES_BASICA, PLATFORM, DemoBusiness } from '../constants';
import { applyTheme, DEFAULT_LOOK, PLATFORM_LOOK } from '../services/themes';

// Portada general: se ve al abrir el sitio sin el nombre de un negocio.
// La ven dos tipos de personas: dueños de negocio que quieren ver la app (los ejemplos)
// y clientes que llegaron sin el enlace de su negocio (la nota de "¿Vienes a reservar?").

type PlanId = 'completa' | 'basica';

interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  help: string;
  features: string[];
  demos: DemoBusiness[];
}

const PLANS: Plan[] = [
  {
    id: 'completa',
    name: 'Completa',
    tagline: 'Con agenda',
    help: 'Tus clientes eligen servicio, día y hora, y apartan solos.',
    features: ['Agenda en línea 24/7', 'Confirmar y recordar por WhatsApp', 'Avisos de cada cita por Telegram', 'Panel con citas y clientes'],
    demos: DEMO_BUSINESSES,
  },
  {
    id: 'basica',
    name: 'Básica',
    tagline: 'Sin agenda',
    help: 'Tus datos, servicios con precios, promos y QR. Te escriben por WhatsApp.',
    features: ['Servicios con precios', 'Promociones', 'Código QR para tu local', 'Botón directo a WhatsApp'],
    demos: DEMO_BUSINESSES_BASICA,
  },
].filter(plan => plan.demos.length > 0) as Plan[];

const BASE = import.meta.env.BASE_URL;
// Imagen de cada negocio: la misma que sale al compartir su enlace (public/og/<slug>.png)
const previewOf = (slug: string) => `${BASE}og/${slug}.png`;

const Check: React.FC = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 shrink-0 fill-current text-amber-500">
    <path d="M8.1 14.3 3.9 10.1l1.4-1.4 2.8 2.8 6.6-6.6 1.4 1.4z" />
  </svg>
);

const Arrow: React.FC = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 fill-current transition-transform group-hover:translate-x-1">
    <path d="M11.3 4.3 9.9 5.7 13.2 9H3v2h10.2l-3.3 3.3 1.4 1.4L17 10z" />
  </svg>
);

// Si falta la imagen de un negocio, se usa la general
const fallbackImage = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  if (!img.src.endsWith('/og/default.png')) img.src = `${BASE}og/default.png`;
};

// Tarjeta de un negocio de ejemplo.
// En celular es una fila compacta con el logo en círculo (recortado de la imagen de vista previa,
// que siempre pone el logo en el mismo lugar). En pantallas anchas se ve la imagen completa.
const DemoCard: React.FC<{ demo: DemoBusiness }> = ({ demo }) => (
  <li>
    <Link
      to={`/${demo.slug}`}
      className="group flex h-full items-center gap-4 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 p-3 transition hover:border-amber-500 focus-visible:border-amber-500 sm:block sm:p-0 sm:hover:-translate-y-0.5"
    >
      {/* Celular: logo en círculo */}
      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full bg-slate-800 sm:hidden">
        <img
          src={previewOf(demo.slug)}
          alt=""
          loading="lazy"
          decoding="async"
          onError={fallbackImage}
          className="absolute max-w-none"
          style={{ width: '375%', left: '-31.25%', top: '-48.4%' }}
        />
      </div>
      {/* Pantalla ancha: imagen completa */}
      <div className="relative hidden aspect-[40/21] bg-slate-800 sm:block">
        <img
          src={previewOf(demo.slug)}
          alt=""
          width={1200}
          height={630}
          loading="lazy"
          decoding="async"
          onError={fallbackImage}
          className="h-full w-full object-cover"
        />
        {demo.real && (
          <span className="absolute left-3 top-3 rounded-full bg-amber-500 px-2.5 py-1 text-xs font-bold text-black shadow">
            Cliente real
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-between gap-3 sm:px-4 sm:py-3">
        <div className="min-w-0">
          <p className="font-semibold leading-snug text-white">{demo.name}</p>
          <p className="text-sm text-slate-400">
            {demo.kind}
            {demo.real && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-black sm:hidden">Cliente real</span>}
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-amber-500">
          <span className="hidden sm:inline">Ver demo</span> <Arrow />
        </span>
      </div>
    </Link>
  </li>
);

const Welcome: React.FC = () => {
  // Esta página lleva los colores de Balam Logic (azul marino, cian y Montserrat); al salir se regresa al look base
  useLayoutEffect(() => {
    applyTheme(PLATFORM_LOOK);
    return () => {
      applyTheme(DEFAULT_LOOK);
    };
  }, []);

  const [params, setParams] = useSearchParams();
  // El plan se guarda en la dirección (?plan=basica) para poder mandar el enlace directo
  const planId: PlanId = params.get('plan') === 'basica' ? 'basica' : 'completa';
  const plan = PLANS.find(p => p.id === planId) ?? PLANS[0];

  const choose = (id: PlanId) => {
    const next = new URLSearchParams(params);
    if (id === 'completa') next.delete('plan');
    else next.set('plan', id);
    setParams(next, { replace: true });
  };

  return (
    <div className="min-h-screen text-slate-200">
      {/* Encabezado con el logo de Balam Logic (jaguar y nombre, como en balamlogic.com) */}
      <header className="glass-bar sticky top-0 z-30 border-b border-slate-800">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3">
          <a href={PLATFORM.url || '/'} className="flex items-center gap-3" aria-label={PLATFORM.name || 'Inicio'}>
            <img
              src={`${BASE}brand/jaguar.webp`}
              alt=""
              width={40}
              height={41}
              className="h-10 w-10 rounded-lg object-cover ring-1 ring-amber-500/30"
            />
            <span className="leading-none">
              <span className="block text-lg font-extrabold text-amber-500">Balam</span>
              <span className="mt-0.5 block text-[0.6rem] font-semibold tracking-[0.42em] text-white">LOGIC</span>
            </span>
          </a>
          {PLATFORM.name && (
            <a href={PLATFORM.url} className="text-sm font-semibold text-amber-500 hover:underline">
              Ir al sitio
            </a>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5">
        {/* Portada */}
        <section className="pb-8 pt-12 text-center sm:pt-16">
          <p className="mb-4 inline-block rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-amber-400">
            Web app de citas
          </p>
          <h1 className="text-[2.6rem] leading-tight text-white sm:text-7xl">
            Citas <span className="text-amber-500">en línea</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-slate-300">
            Así se ve la página de reservas de un negocio. Abre un ejemplo y pruébala como si fueras su cliente.
          </p>
        </section>

        {/* Para quien llegó sin el enlace de su negocio */}
        <aside className="mx-auto mb-12 flex max-w-xl items-start gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-left">
          <svg viewBox="0 0 24 24" aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 fill-current text-amber-500">
            <path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 16H5V9h14v11Zm-9-2.6-3.3-3.3 1.4-1.4 1.9 1.9 4.9-4.9 1.4 1.4z" />
          </svg>
          <p className="text-sm leading-relaxed text-slate-300">
            <strong className="text-white">¿Vienes a reservar?</strong> Abre el enlace que te compartió tu negocio. Termina
            con su nombre, por ejemplo: <span className="whitespace-nowrap text-amber-400">…/nombre-del-negocio</span>
          </p>
        </aside>

        {PLANS.length > 0 && (
          <section aria-labelledby="ejemplos-titulo" className="pb-16">
            <h2 id="ejemplos-titulo" className="text-center text-3xl text-white sm:text-4xl">
              Elige un plan y ve los ejemplos
            </h2>

            {/* Selector de plan */}
            {PLANS.length > 1 && (
              <div role="tablist" aria-label="Plan" className="mx-auto mt-6 grid max-w-md grid-cols-2 gap-1 rounded-2xl border border-slate-800 bg-slate-900 p-1">
                {PLANS.map(p => {
                  const active = p.id === plan.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="tab"
                      id={`tab-${p.id}`}
                      aria-selected={active}
                      aria-controls="panel-plan"
                      onClick={() => choose(p.id)}
                      className={`rounded-xl px-3 py-2.5 text-center transition ${
                        active ? 'bg-amber-500 text-black shadow' : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <span className="block font-bold">Plan {p.name}</span>
                      <span className={`block text-xs ${active ? 'text-black/75' : 'text-slate-400'}`}>{p.tagline}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div id="panel-plan" role="tabpanel" aria-labelledby={`tab-${plan.id}`}>
              <p className="mx-auto mt-6 max-w-xl text-center text-slate-300">{plan.help}</p>
              <ul className="mx-auto mt-4 flex max-w-2xl flex-wrap justify-center gap-2">
                {plan.features.map(f => (
                  <li key={f} className="flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 px-3 py-1.5 text-sm text-slate-200">
                    <Check /> {f}
                  </li>
                ))}
              </ul>

              <ul className="mt-8 grid gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {plan.demos.map(demo => (
                  <DemoCard key={demo.slug} demo={demo} />
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* Llamado final */}
        {PLATFORM.name && (
          <section className="mb-16 rounded-3xl border border-amber-500/30 bg-gradient-to-br from-amber-500/15 to-transparent p-8 text-center">
            <h2 className="text-3xl text-white sm:text-4xl">¿La quieres para tu negocio?</h2>
            <p className="mx-auto mt-3 max-w-md text-slate-300">
              Te la dejamos lista con tus servicios, horarios, fotos y colores.
            </p>
            <a
              href={PLATFORM.url}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3 font-bold text-black transition hover:bg-amber-400"
            >
              Conoce {PLATFORM.name}
            </a>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-800 py-6 text-center text-xs text-slate-500">
        Web app de citas{PLATFORM.name ? ` por ${PLATFORM.name}` : ''}
      </footer>
    </div>
  );
};

export default Welcome;
