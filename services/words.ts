import { getCategory } from './categories';

// Cómo se llama lo que el cliente aparta en cada giro: casi todos dicen "cita", pero un estudio de pole,
// yoga o baile dice "clase". Las dos palabras son femeninas, así que "tu cita" pasa a "tu clase" sin
// cambiar nada más de la frase. Las pantallas del cliente y los mensajes de WhatsApp pasan sus textos
// por w() para que cada negocio vea su propia palabra.
export type BookingNoun = 'cita' | 'clase';

let current: BookingNoun = 'cita';

export const nounFor = (category: string): BookingNoun =>
  getCategory(category).noun === 'clase' ? 'clase' : 'cita';

// El negocio que se está viendo (BusinessProvider lo fija cada vez que cambia de negocio)
export const setBookingNoun = (noun: BookingNoun): void => {
  current = noun;
};

export const getBookingNoun = (): BookingNoun => current;

export const withNoun = (text: string, noun: BookingNoun): string =>
  noun === 'cita'
    ? text
    : text
        .replace(/\bcita(s?)\b/g, 'clase$1')
        .replace(/\bCita(s?)\b/g, 'Clase$1')
        .replace(/\bCITA(S?)\b/g, 'CLASE$1');

// Texto con la palabra del negocio actual
export const w = (text: string): string => withNoun(text, current);

// Texto del botón principal de la barra fija de la portada
export const bookCta = (): string => (current === 'clase' ? 'Reserva tu clase' : 'Agendar cita');
