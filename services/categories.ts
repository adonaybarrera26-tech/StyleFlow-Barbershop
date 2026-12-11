import { Scissors, Sparkles, Smile, Apple, Stethoscope, CalendarCheck, PenTool, Camera } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { HeroArt, ThemeKey } from './themes';

// Cada giro (category del negocio) trae un ícono y las frases de la cinta superior.
// Para agregar un giro nuevo, agrégalo aquí; si el giro no está en la lista, se usa "otro".
export type IconComponent = LucideIcon;

export interface CategoryPreset {
  label: string;
  icon: IconComponent;
  ticker: string[];
  theme: ThemeKey; // colores, letra y formas que usa por defecto (services/themes.ts)
  hero: HeroArt; // ilustración de la portada
  health?: boolean; // consultorios: se avisa que para reservar no hace falta contar nada de salud
  galleryTitle?: string; // título de la galería de la portada; sin dato = "Trabajos"
  noun?: 'clase'; // cómo se llama lo que se aparta: sin dato = "cita"; estudios de pole, yoga o baile = "clase" (services/words.ts)
  tours?: boolean; // recorridos: se reserva por salidas con fecha y hora fijas y por boletos (no por agenda)
  tickerEn?: string[]; // frases de la cinta en inglés (negocios con inglés activo)
}

export const CATEGORIES: Record<string, CategoryPreset> = {
  barberia: {
    label: 'Barbería',
    icon: Scissors,
    ticker: ['Corte fresco', 'Flow real', 'Reserva tu cita', 'Barba al punto'],
    theme: 'barberia',
    hero: 'vinyl',
  },
  spa: {
    label: 'Spa',
    icon: Sparkles,
    ticker: ['Respira hondo', 'Cuida de ti', 'Reserva tu cita', 'Un momento para ti'],
    theme: 'spa',
    hero: 'ripple',
  },
  estetica: {
    label: 'Estética',
    icon: Sparkles,
    ticker: ['Luce increíble', 'Cuida de ti', 'Reserva tu cita', 'Estilo y bienestar'],
    theme: 'spa',
    hero: 'ripple',
  },
  dentista: {
    label: 'Dentista',
    icon: Smile,
    ticker: ['Sonrisa sana', 'Cuida tu sonrisa', 'Reserva tu cita', 'Sin llamadas'],
    theme: 'clinica',
    hero: 'tooth',
    health: true,
  },
  nutriologo: {
    label: 'Nutriólogo',
    icon: Apple,
    ticker: ['Come rico', 'Tu plan, tu ritmo', 'Reserva tu cita', 'Sin llamadas'],
    theme: 'natural',
    hero: 'plate',
    health: true,
  },
  medico: {
    label: 'Consultorio médico',
    icon: Stethoscope,
    ticker: ['Tu salud primero', 'Reserva tu cita', 'Sin filas', 'Sin llamadas'],
    theme: 'clinica',
    hero: 'ripple',
    health: true,
  },
  estudio: {
    label: 'Estudio de pole, yoga o baile',
    icon: Sparkles,
    ticker: ['Descubre tu esencia', 'Fuerza y gracia', 'Reserva tu clase', 'Cupo limitado'],
    theme: 'esencia',
    hero: 'logo',
    noun: 'clase',
    galleryTitle: 'Galería',
  },
  salon: {
    label: 'Salón de belleza',
    icon: Scissors,
    ticker: ['Cortes, pestañas y uñas', 'Luce increíble', 'Reserva tu cita', 'Tu estilo, tu momento'],
    theme: 'oro',
    hero: 'logo',
  },
  tatuajes: {
    label: 'Estudio de tatuajes',
    icon: PenTool,
    ticker: ['Tinta con intención', 'Tu piel, tu historia', 'Reserva tu hora', 'Diseño a tu medida'],
    theme: 'tinta',
    hero: 'logo',
  },
  tours: {
    label: 'Tours y recorridos',
    icon: Camera,
    ticker: ['Recorridos nocturnos', 'Centro Histórico', 'Leyendas de la ciudad', 'Cupo limitado', '19.4326° N · 99.1332° O'],
    tickerEn: ['Night walking tours', 'Historic Center', 'Legends of the city', 'Limited spots', '19.4326° N · 99.1332° W'],
    theme: 'lente',
    hero: 'skyline',
    tours: true,
  },
  otro: {
    label: 'Servicios',
    icon: CalendarCheck,
    ticker: ['Reserva tu cita', 'Rápido y fácil', 'Desde tu celular', 'Sin llamadas'],
    theme: 'clinica',
    hero: 'ripple',
  },
};

export const getCategory = (key: string): CategoryPreset => CATEGORIES[key] || CATEGORIES.otro;

// Frases de la cinta superior. En el plan Básica (sin agenda) se quitan las que invitan a reservar o a no llamar.
export const getTicker = (category: string, hasAgenda: boolean, english = false): string[] => {
  const { ticker, tickerEn } = getCategory(category);
  if (hasAgenda) return english && tickerEn ? tickerEn : ticker;
  const kept = ticker.filter(phrase => !/reserva|llamadas|filas|cupo/i.test(phrase));
  return [...kept, 'Escríbenos por WhatsApp', 'Servicios y precios'];
};

// Negocio de tours: reserva por salidas y boletos
export const isTours = (category: string): boolean => getCategory(category).tours === true;
