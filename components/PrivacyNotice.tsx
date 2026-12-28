import React from 'react';

// Aviso de privacidad antes de confirmar una reserva. Abre en otra pestaña para no perder lo capturado.
const PrivacyNotice: React.FC<{ language?: 'es' | 'en' }> = ({ language = 'es' }) => {
  const en = language === 'en';
  return (
    <p className="text-center text-xs text-slate-400">
      {en ? 'When you book, your data is used as described in the ' : 'Al reservar, tus datos se usan como dice el '}
      <a
        href="https://balamlogic.com/aviso-de-privacidad/"
        target="_blank"
        rel="noopener noreferrer"
        className="text-slate-300 underline underline-offset-2 hover:text-white"
      >
        {en ? 'privacy notice (in Spanish)' : 'aviso de privacidad'}
      </a>
      .
    </p>
  );
};

export default PrivacyNotice;
