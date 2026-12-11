import { Business } from '../types';

// Reglas de reserva de un negocio que el cliente debe saber antes y después de apartar.
// Las fija Balam Logic por negocio (columnas allow_reschedule y commits_payment de `businesses`).

// ¿Puede el cliente reagendar su cita por su cuenta? Sin dato = sí.
export const canReschedule = (business: Pick<Business, 'allowReschedule'>): boolean =>
  business.allowReschedule !== false;

// ¿Apartar compromete el pago aunque el cliente cancele o no asista?
export const commitsPayment = (business: Pick<Business, 'commitsPayment'>): boolean =>
  business.commitsPayment === true;

// Aviso para el cliente; texto vacío = el negocio no tiene reglas especiales.
export const policyNotice = (business: Pick<Business, 'allowReschedule' | 'commitsPayment'>): string => {
  const parts: string[] = [];
  if (commitsPayment(business)) {
    parts.push('Apartar tu lugar compromete el pago: si cancelas o no asistes, el pago sigue vigente.');
  }
  if (!canReschedule(business)) {
    parts.push('Las reservas no se reagendan.');
  }
  return parts.join(' ');
};
