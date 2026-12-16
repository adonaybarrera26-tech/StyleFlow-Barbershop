// Tarjeta de lealtad (sellos): lógica pura. Spec: .kiro/specs/24-tarjeta-lealtad/
// Los sellos los cuenta la base (get_loyalty_balances, get_my_loyalty): aquí solo se pintan y se escriben los textos.
// La tarjeta solo está en español. El texto base se escribe con "citas" y withNoun lo cambia a "clases" en un estudio;
// el premio es texto libre del negocio y se pega después, así que no cambia.
import type { LoyaltyBalance, LoyaltyDate, LoyaltyProgram, LoyaltyRedemption } from '../types';
import { withNoun, type BookingNoun } from './words';
import { formatDateShort, formatTime, lastTenDigits } from './format';
import { mexicoNow } from './classes';

export interface LoyaltyProgress {
  marked: number; // círculos marcados, de 0 a la meta
  left: number; // cuántos faltan
  ready: boolean; // ya juntó la meta
  rows: boolean[][]; // círculos en renglones de 10
}

export const loyaltyProgress = (stamps: number, goal: number): LoyaltyProgress => {
  const marked = Math.min(Math.max(Math.floor(stamps) || 0, 0), goal);
  const circles = Array.from({ length: goal }, (_, i) => i < marked);
  const rows: boolean[][] = [];
  for (let i = 0; i < circles.length; i += 10) rows.push(circles.slice(i, i + 10));
  return { marked, left: goal - marked, ready: stamps >= goal, rows };
};

// "Mis reservas" (R2.1 a R2.3)
export const loyaltyLine = (p: LoyaltyProgress, goal: number, reward: string, noun: BookingNoun): string => {
  if (p.ready) return `¡Ya tienes tu premio: ${reward}! Pídelo en tu próxima visita.`;
  if (p.marked === 0) return `${withNoun(`Tarjeta de lealtad: cada ${goal} citas te regalamos `, noun)}${reward}.`;
  const falta = p.left === 1 ? 'Te falta' : 'Te faltan';
  return `${withNoun(`Tarjeta de lealtad: llevas ${p.marked} de ${goal} citas · ${falta} ${p.left} para: `, noun)}${reward}`;
};

// Portada (R2.4)
export const loyaltyHomeLine = (goal: number, reward: string, noun: BookingNoun): string =>
  `${withNoun(`Tarjeta de lealtad: cada ${goal} citas te regalamos `, noun)}${reward}. Consulta tu avance en Mis reservas.`;

// Clientes y su Excel (R3.1, R3.11): "7 de 10"; con la meta o más, "10 de 10" y listo
export const loyaltyPanelLabel = (stamps: number, goal: number): { text: string; ready: boolean } => ({
  text: `${Math.min(Math.max(stamps, 0), goal)} de ${goal}`,
  ready: stamps >= goal,
});

// WhatsApp de "Premio listo" (R3.2), con el primer nombre como en services/customers.ts
export const buildLoyaltyWhatsApp = (name: string, businessName: string, reward: string): string =>
  `¡Hola ${name.trim().split(/\s+/)[0]}! Ya completaste tu tarjeta de lealtad en ${businessName}: tu premio es ${reward}. Pídelo en tu próxima visita.`;

// Un renglón de la confirmación de "Entregar premio" (R3.3). El nombre es del negocio y no pasa por w().
export const loyaltyDateLine = (d: LoyaltyDate): string => {
  const base = `${formatDateShort(new Date(`${d.date}T12:00:00`))} ${formatTime(d.time)}`;
  return d.services ? `${base} · ${d.services}` : base;
};

// Un canje se puede deshacer si es de hoy en Ciudad de México, como la política de la base (R3.5, R5.6)
export const isRedemptionUndoable = (createdAt: string, now: Date): boolean =>
  mexicoNow(new Date(createdAt)).todayKey === mexicoNow(now).todayKey;

const ERRORS: Record<string, string> = {
  not_enough_stamps: 'Todavía no completa su tarjeta.',
  loyalty_off: 'La tarjeta de lealtad no está activa en este negocio.',
  invalid_phone: 'El celular de este cliente no es válido: debe tener de 10 a 15 dígitos.',
  not_allowed: 'Tu acceso no permite entregar premios.',
  undo_not_today: 'Solo se puede deshacer un premio entregado hoy.',
  save_failed: 'No se pudo guardar la tarjeta de lealtad. Intenta de nuevo.',
};

export const REDEEM_FAILED = 'No se pudo entregar el premio. Intenta de nuevo.';
export const UNDO_FAILED = 'No se pudo deshacer el premio. Intenta de nuevo.';

export const loyaltyErrorMessage = (code: string | undefined | null, fallback: string = REDEEM_FAILED): string =>
  (code && ERRORS[code]) || fallback;

// Cada cliente con sus sellos, por la misma llave que la base: los últimos 10 dígitos (R5.4).
// Sin saldos (no se pudieron leer), stamps queda en null y la pantalla no pinta la tarjeta (R3.9).
export const customersWithStamps = <C extends { phone: string }>(
  customers: C[],
  balances: LoyaltyBalance[] | null,
): Array<C & { stamps: number | null }> => {
  if (!balances) return customers.map((c) => ({ ...c, stamps: null }));
  const byKey = new Map(balances.map((b) => [b.phoneKey, b.stamps]));
  return customers.map((c) => ({ ...c, stamps: byKey.get(lastTenDigits(c.phone)) ?? 0 }));
};

// Lo que el panel lee de la tarjeta en cada recarga (R3.7). null en el panel = sin tarjeta o no se pudo leer (R3.9).
export interface PanelLoyalty {
  program: LoyaltyProgram;
  balances: LoyaltyBalance[];
  redemptions: LoyaltyRedemption[]; // canjes de hoy; solo los lee Dueño o Gerencia, que pueden deshacerlos
}

// El código de error que manda la base al principio del mensaje ("not_enough_stamps", "invalid_phone"...)
export const loyaltyErrorCode = (e: unknown): string =>
  (e instanceof Error ? e.message.trim().match(/^[a-z_]+/)?.[0] : '') ?? '';
