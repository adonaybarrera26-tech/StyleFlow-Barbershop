import React from 'react';
import { MessageCircle, MapPin, CalendarCheck, Phone } from 'lucide-react';
import { motion } from 'motion/react';
import { PLATFORM } from '../constants';
import { buildWhatsAppLink, buildMapsLink } from '../services/format';
import { useBusiness } from '../services/BusinessContext';
import { useLanguage } from '../services/LanguageContext';
import { isTours } from '../services/categories';

const AboutProject: React.FC = () => {
  const { business, locations, hasAgenda } = useBusiness();
  const { tr } = useLanguage();
  // Tours: se habla de recorridos y puntos de encuentro (no de citas ni sucursales)
  const tours = isTours(business.category);
  // La tarjeta de contacto solo se muestra si el negocio capturó dirección, teléfono o sucursales
  const hasContact = Boolean(business.address || business.displayPhone || locations.length > 0);

  return (
    <div className="max-w-4xl mx-auto space-y-12 py-8 px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="text-center space-y-4"
      >
        <h1 className="text-4xl font-black text-white">{business.name}</h1>
        <p className="text-amber-500 font-bold tracking-widest text-xs uppercase bg-amber-500/10 px-4 py-1 rounded-full inline-block">
          {tours ? tr('Recorridos en línea', 'Book online') : hasAgenda ? 'Citas en línea' : 'Servicios y contacto'}
        </p>
      </motion.div>

      <div className={`grid grid-cols-1 gap-8 ${hasAgenda ? 'md:grid-cols-2' : 'max-w-xl mx-auto'}`}>
        {hasAgenda && (
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.1 }}
          className="bg-slate-900/50 p-8 rounded-3xl border border-slate-800 space-y-6"
        >
          <div className="flex items-center gap-4 text-white">
            <CalendarCheck className="text-amber-500" />
            <h2 className="text-xl font-bold">{tr('¿Cómo reservar?', 'How to book')}</h2>
          </div>
          <p className="text-slate-400 leading-relaxed">
            {tours
              ? tr('Reserva desde tu celular en cuatro pasos: elige tu tour, la fecha, cuántas personas van y tus datos.', 'Book from your phone in four steps: pick your tour, the date, how many people and your details.')
              : locations.length > 1
              ? 'Reserva desde tu celular en cuatro pasos: elige tu sucursal, tu servicio, tu fecha y tu hora.'
              : 'Reserva desde tu celular en tres pasos: elige tu servicio, tu fecha y tu hora.'}
          </p>
          <ul className="space-y-3 text-sm text-slate-300">
            <li className="flex items-center gap-2">✓ {tr('Reservas en línea las 24 horas', 'Book online 24/7')}</li>
            <li className="flex items-center gap-2">✓ {tours ? tr('Ve y cancela tus reservas en “Mis reservas”', 'See or cancel your bookings in “My bookings”') : 'Ve y cancela tus citas en “Mis reservas”'}</li>
            {tours && <li className="flex items-center gap-2">✓ {tr('Boleto con folio y punto de encuentro con mapa', 'Ticket with booking code and meeting point map')}</li>}
            <li className="flex items-center gap-2">✓ {tr('Aviso al negocio por WhatsApp con un toque', 'Message the organizer on WhatsApp in one tap')}</li>
            <li className="flex items-center gap-2">✓ {tr('Precios en pesos mexicanos', 'Prices in Mexican pesos')}</li>
          </ul>
        </motion.div>
        )}

        {hasContact && (
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.2 }}
          className="bg-slate-900/50 p-8 rounded-3xl border border-slate-800 space-y-6"
        >
          <div className="flex items-center gap-4 text-white">
            <MapPin className="text-amber-500" />
            <h2 className="text-xl font-bold">{tours ? tr('Puntos de encuentro y contacto', 'Meeting points and contact') : 'Ubicación y contacto'}</h2>
          </div>
          <div className="space-y-4 text-slate-300">
            {locations.length > 0 ? (
              locations.map(l => {
                const place = l.address || l.mapsUrl ? l : business;
                return (
                  <div key={l.id} className="flex items-start gap-3">
                    <MapPin size={18} className="text-amber-500 mt-0.5 shrink-0" />
                    <a
                      href={buildMapsLink(place)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm leading-relaxed underline-offset-4 hover:underline"
                    >
                      {locations.length > 1 && <span className="block font-semibold text-white">{l.name}</span>}
                      {place.address}
                    </a>
                  </div>
                );
              })
            ) : (
              business.address && (
                <div className="flex items-start gap-3">
                  <MapPin size={18} className="text-amber-500 mt-0.5 shrink-0" />
                  <a
                    href={buildMapsLink(business)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm leading-relaxed underline-offset-4 hover:underline"
                  >
                    {business.address}
                  </a>
                </div>
              )
            )}
            {business.displayPhone && (
              <div className="flex items-center gap-3">
                <Phone size={18} className="text-amber-500 shrink-0" />
                <span className="text-sm">{business.displayPhone}</span>
              </div>
            )}
          </div>
        </motion.div>
        )}
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.3 }}
        className="bg-amber-500/10 border border-amber-500/20 p-8 rounded-3xl text-center space-y-6"
      >
        <h2 className="text-2xl font-bold text-white">{tr('¿Tienes dudas?', 'Questions?')}</h2>
        <a
          href={buildWhatsAppLink(business, tours ? tr('Hola, me gustaría más información sobre sus recorridos.', 'Hi! I would like more information about your tours.') : 'Hola, me gustaría tener más información sobre sus servicios.')}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-green-600 hover:bg-green-700 text-paper font-bold transition-colors shadow-lg shadow-green-900/20"
        >
          <MessageCircle size={20} />
          {tr('Escríbenos por WhatsApp', 'Message us on WhatsApp')}
        </a>
      </motion.div>

      <p className="text-center text-xs text-slate-600">
        {PLATFORM.name && (
          <>
            {tours ? tr('Tarjeta Link de reservas por', 'Tarjeta Link bookings by') : hasAgenda ? 'Tarjeta Link de citas por' : 'Tarjeta Link por'}{' '}
            <a href={PLATFORM.url} target="_blank" rel="noreferrer" className="underline hover:text-slate-400">
              {PLATFORM.name}
            </a>
            {' · '}
          </>
        )}
        {/* El texto completo de la licencia MIT (con el aviso de derechos de autor original) va en LICENSE.txt dentro de la app */}
        <a href={`${import.meta.env.BASE_URL}LICENSE.txt`} target="_blank" rel="noreferrer" className="underline hover:text-slate-400">
          Licencia MIT
        </a>
      </p>
    </div>
  );
};

export default AboutProject;
