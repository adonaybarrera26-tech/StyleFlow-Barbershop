import React from 'react';
import { Link } from 'react-router-dom';
import { DEMO_BUSINESSES, DEMO_BUSINESSES_BASICA, PLATFORM, DemoBusiness } from '../constants';

// Lista de negocios de ejemplo de un plan
const DemoList: React.FC<{ id: string; title: string; help: string; demos: DemoBusiness[] }> = ({ id, title, help, demos }) =>
  demos.length === 0 ? null : (
    <section aria-labelledby={`${id}-titulo`} className="space-y-3 text-left">
      <h2 id={`${id}-titulo`} className="text-2xl text-white text-center">
        {title}
      </h2>
      <p className="text-slate-400 text-sm text-center">{help}</p>
      <ul className="space-y-2">
        {demos.map(demo => (
          <li key={demo.slug}>
            <Link
              to={`/${demo.slug}`}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 hover:border-amber-500"
            >
              <span className="font-semibold text-white">{demo.name}</span>
              <span className="text-sm text-slate-400">{demo.kind}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );

// Portada general: se ve al abrir el sitio sin el nombre de un negocio
const Welcome: React.FC = () => (
  <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center p-6 text-center">
    <div className="w-full max-w-md space-y-6">
      <h1 className="text-5xl text-white">Citas en línea</h1>
      <p className="text-slate-300 leading-relaxed">
        Para reservar una cita, abre el enlace de tu negocio. Termina con el nombre del negocio, por ejemplo:{' '}
        <span className="text-amber-400">…/nombre-del-negocio</span>
      </p>

      <DemoList id="demos-completa" title="Plan Completa: con agenda" help="Tus clientes eligen servicio, día y hora, y apartan solos." demos={DEMO_BUSINESSES} />
      <DemoList id="demos-basica" title="Plan Básica: sin agenda" help="Tus datos, servicios con precios, promos y QR. Te escriben por WhatsApp." demos={DEMO_BUSINESSES_BASICA} />

      {PLATFORM.name && (
        <a href={PLATFORM.url} className="inline-block text-amber-500 underline">
          Conoce {PLATFORM.name}
        </a>
      )}
    </div>
  </div>
);

export default Welcome;
