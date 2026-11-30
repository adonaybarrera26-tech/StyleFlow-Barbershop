import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

// La app está en español (México). Los negocios con inglés activo (columna "english") muestran el botón ES / EN:
// la persona elige su idioma y se recuerda en su navegador. Sin inglés activo, todo se ve en español.
export type Lang = 'es' | 'en';

const translations: Record<string, Record<Lang, string>> = {
  bookNow: { es: 'Reservar cita', en: 'Book now' },
  adminPanel: { es: 'Panel de administración', en: 'Admin panel' },
  services: { es: 'Nuestros servicios', en: 'Our services' },
  aboutUs: { es: 'Acerca de', en: 'About' },
  contact: { es: 'Contáctanos', en: 'Contact us' },
  footerText: { es: 'Todos los derechos reservados.', en: 'All rights reserved.' },
  signature: { es: 'Sistema de citas en línea', en: 'Online booking system' }
};

const STORAGE_KEY = 'styleflow_lang';

// Idioma guardado o, la primera vez, el del celular (un turista con el celular en inglés ve la página en inglés)
const initialPreference = (): Lang => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'es' || saved === 'en') return saved;
  } catch (e) {
    /* sin almacenamiento: se usa el idioma del celular */
  }
  return typeof navigator !== 'undefined' && /^en\b/i.test(navigator.language || '') ? 'en' : 'es';
};

interface LanguageContextType {
  language: Lang;
  // El negocio tiene inglés activo (se muestra el botón ES / EN)
  englishAvailable: boolean;
  setEnglishAvailable: (value: boolean) => void;
  setLanguage: (lang: Lang) => void;
  // Textos generales por clave
  t: (key: string) => string;
  // Texto en los dos idiomas: tr('Reservar', 'Book')
  tr: (es: string, en: string) => string;
  // Lo que el negocio capturó en los dos idiomas: si falta el inglés, se usa el español
  pick: (es: string, en?: string) => string;
  locale: string; // 'es-MX' o 'en-US' (fechas y horas)
  isRtl: boolean;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preferred, setPreferred] = useState<Lang>(initialPreference);
  const [englishAvailable, setEnglishAvailable] = useState(false);
  const language: Lang = englishAvailable ? preferred : 'es';

  useEffect(() => {
    document.documentElement.dir = 'ltr';
    document.documentElement.lang = language === 'en' ? 'en' : 'es-MX';
  }, [language]);

  const setLanguage = useCallback((lang: Lang) => {
    setPreferred(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (e) {
      /* sin almacenamiento: solo dura esta visita */
    }
  }, []);

  const value = useMemo<LanguageContextType>(() => {
    const en = language === 'en';
    return {
      language,
      englishAvailable,
      setEnglishAvailable,
      setLanguage,
      t: (key: string) => translations[key]?.[language] || key,
      tr: (es: string, enText: string) => (en ? enText : es),
      pick: (es: string, enText?: string) => (en && enText && enText.trim() ? enText : es),
      locale: en ? 'en-US' : 'es-MX',
      isRtl: false
    };
  }, [language, englishAvailable, setLanguage]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage debe usarse dentro de LanguageProvider');
  return context;
};
