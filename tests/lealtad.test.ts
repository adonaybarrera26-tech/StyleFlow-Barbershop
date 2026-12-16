// Pruebas de la lógica y los datos de la tarjeta de lealtad. Spec: .kiro/specs/24-tarjeta-lealtad/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  loyaltyProgress,
  loyaltyLine,
  loyaltyHomeLine,
  loyaltyPanelLabel,
  buildLoyaltyWhatsApp,
  loyaltyDateLine,
  isRedemptionUndoable,
  loyaltyErrorMessage,
  UNDO_FAILED,
  customersWithStamps,
} from '../services/loyalty';
import { withNoun } from '../services/words';

test('R2.1 — loyaltyProgress: círculos marcados, cuántos faltan y renglones de 10', () => {
  assert.deepEqual(
    { ...loyaltyProgress(0, 10), rows: undefined },
    { marked: 0, left: 10, ready: false, rows: undefined },
  );
  assert.equal(loyaltyProgress(1, 10).marked, 1);
  assert.equal(loyaltyProgress(7, 10).left, 3);
  assert.equal(loyaltyProgress(9, 10).left, 1);
  const lleno = loyaltyProgress(10, 10);
  assert.equal(lleno.ready, true);
  assert.equal(lleno.left, 0);
  const demas = loyaltyProgress(13, 10);
  assert.equal(demas.marked, 10, 'no pasa de la meta');
  assert.equal(demas.ready, true);
  assert.deepEqual(loyaltyProgress(7, 10).rows, [[true, true, true, true, true, true, true, false, false, false]]);
  const cincuenta = loyaltyProgress(12, 50);
  assert.equal(cincuenta.rows.length, 5, 'meta 50 en 5 renglones');
  assert.ok(cincuenta.rows.every((r) => r.length === 10));
  assert.equal(cincuenta.rows.flat().filter(Boolean).length, 12);
});

test('R2.1, R2.2 y R2.3 — loyaltyLine con los textos exactos, en clases y en citas', () => {
  const r = '1 clase gratis';
  assert.equal(loyaltyLine(loyaltyProgress(7, 10), 10, r, 'clase'), 'Tarjeta de lealtad: llevas 7 de 10 clases · Te faltan 3 para: 1 clase gratis');
  assert.equal(loyaltyLine(loyaltyProgress(1, 10), 10, r, 'clase'), 'Tarjeta de lealtad: llevas 1 de 10 clases · Te faltan 9 para: 1 clase gratis');
  assert.equal(loyaltyLine(loyaltyProgress(9, 10), 10, r, 'clase'), 'Tarjeta de lealtad: llevas 9 de 10 clases · Te falta 1 para: 1 clase gratis');
  assert.equal(loyaltyLine(loyaltyProgress(7, 10), 10, '1 corte gratis', 'cita'), 'Tarjeta de lealtad: llevas 7 de 10 citas · Te faltan 3 para: 1 corte gratis');
  assert.equal(loyaltyLine(loyaltyProgress(10, 10), 10, r, 'clase'), '¡Ya tienes tu premio: 1 clase gratis! Pídelo en tu próxima visita.');
  assert.equal(loyaltyLine(loyaltyProgress(13, 10), 10, r, 'clase'), '¡Ya tienes tu premio: 1 clase gratis! Pídelo en tu próxima visita.');
  assert.equal(loyaltyLine(loyaltyProgress(0, 10), 10, r, 'clase'), 'Tarjeta de lealtad: cada 10 clases te regalamos 1 clase gratis.');
  // El premio no pasa por withNoun
  assert.equal(loyaltyLine(loyaltyProgress(0, 10), 10, '1 cita gratis', 'clase'), 'Tarjeta de lealtad: cada 10 clases te regalamos 1 cita gratis.');
  assert.equal(loyaltyLine(loyaltyProgress(7, 10), 10, '1 cita gratis', 'clase'), 'Tarjeta de lealtad: llevas 7 de 10 clases · Te faltan 3 para: 1 cita gratis');
});

test('R3.8 — con 0 sellos: "0 de 10" en el panel y el texto de R2.3, sin número', () => {
  assert.deepEqual(loyaltyPanelLabel(0, 10), { text: '0 de 10', ready: false });
  const t = loyaltyLine(loyaltyProgress(0, 10), 10, '1 clase gratis', 'clase');
  assert.equal(t, 'Tarjeta de lealtad: cada 10 clases te regalamos 1 clase gratis.');
  assert.doesNotMatch(t, /llevas/);
});

test('R2.4 — loyaltyHomeLine en un estudio y en un negocio de citas', () => {
  assert.equal(loyaltyHomeLine(10, '1 clase gratis', 'clase'), 'Tarjeta de lealtad: cada 10 clases te regalamos 1 clase gratis. Consulta tu avance en Mis reservas.');
  assert.equal(loyaltyHomeLine(8, '1 corte gratis', 'cita'), 'Tarjeta de lealtad: cada 8 citas te regalamos 1 corte gratis. Consulta tu avance en Mis reservas.');
  assert.equal(loyaltyHomeLine(10, '1 cita gratis', 'clase'), 'Tarjeta de lealtad: cada 10 clases te regalamos 1 cita gratis. Consulta tu avance en Mis reservas.');
});

test('R3.11 — loyaltyPanelLabel no pasa de la meta', () => {
  assert.deepEqual(loyaltyPanelLabel(7, 10), { text: '7 de 10', ready: false });
  assert.deepEqual(loyaltyPanelLabel(10, 10), { text: '10 de 10', ready: true });
  assert.deepEqual(loyaltyPanelLabel(13, 10), { text: '10 de 10', ready: true });
});

test('R3.2 — buildLoyaltyWhatsApp con el primer nombre', () => {
  assert.equal(
    buildLoyaltyWhatsApp('  Mariana López ', 'C.A.M.I Interlomas', '1 clase gratis'),
    '¡Hola Mariana! Ya completaste tu tarjeta de lealtad en C.A.M.I Interlomas: tu premio es 1 clase gratis. Pídelo en tu próxima visita.',
  );
});

test('R3.3 — loyaltyDateLine con un servicio, con dos y sin servicios', () => {
  assert.equal(loyaltyDateLine({ date: '2026-12-08', time: '10:00', services: 'Pole nivel 1' }), '08/12/2026 10:00 a.m. · Pole nivel 1');
  assert.equal(loyaltyDateLine({ date: '2026-12-08', time: '19:30', services: 'Aéreo, Pole nivel 1' }), '08/12/2026 7:30 p.m. · Aéreo, Pole nivel 1');
  assert.equal(loyaltyDateLine({ date: '2026-12-08', time: '10:00', services: null }), '08/12/2026 10:00 a.m.');
});

test('R3.3 — los textos de la confirmación con w() en un estudio', () => {
  assert.equal(withNoun('Las citas que cuentan para este premio:', 'clase'), 'Las clases que cuentan para este premio:');
  assert.equal(withNoun('No pudimos leer sus citas. Intenta de nuevo.', 'clase'), 'No pudimos leer sus clases. Intenta de nuevo.');
});

test('R3.5 — isRedemptionUndoable: hoy en Ciudad de México, también de noche', () => {
  // 16 dic 2026, 10:00 a.m. en Ciudad de México (16:00 UTC)
  const ahora = new Date('2026-12-16T16:00:00Z');
  assert.equal(isRedemptionUndoable('2026-12-16T15:00:00Z', ahora), true);
  assert.equal(isRedemptionUndoable('2026-12-15T15:00:00Z', ahora), false, 'ayer');
  // 15 dic, 11:30 p.m. en Ciudad de México = 16 dic 05:30 UTC: es de ayer
  assert.equal(isRedemptionUndoable('2026-12-16T05:30:00Z', ahora), false);
  // De noche: 16 dic, 11:45 p.m. en Ciudad de México (17 dic 05:45 UTC); un canje de las 11:30 p.m. es de hoy
  const noche = new Date('2026-12-17T05:45:00Z');
  assert.equal(isRedemptionUndoable('2026-12-17T05:30:00.123+00:00', noche), true);
  assert.equal(isRedemptionUndoable('2026-12-16T05:30:00+00:00', noche), false, 'ayer a las 11:30 p.m.');
});

test('R3.4, R1.6, R4.3, R5.6 y R5.9 — loyaltyErrorMessage con los textos exactos', () => {
  assert.equal(loyaltyErrorMessage('not_enough_stamps'), 'Todavía no completa su tarjeta.');
  assert.equal(loyaltyErrorMessage('loyalty_off'), 'La tarjeta de lealtad no está activa en este negocio.');
  assert.equal(loyaltyErrorMessage('invalid_phone'), 'El celular de este cliente no es válido: debe tener de 10 a 15 dígitos.');
  assert.equal(loyaltyErrorMessage('not_allowed'), 'Tu acceso no permite entregar premios.');
  assert.equal(loyaltyErrorMessage('undo_not_today'), 'Solo se puede deshacer un premio entregado hoy.');
  assert.equal(loyaltyErrorMessage('save_failed'), 'No se pudo guardar la tarjeta de lealtad. Intenta de nuevo.');
  assert.equal(loyaltyErrorMessage('lo_que_sea'), 'No se pudo entregar el premio. Intenta de nuevo.');
  assert.equal(loyaltyErrorMessage(undefined), 'No se pudo entregar el premio. Intenta de nuevo.');
  // Al deshacer, un error sin texto propio dice que no se pudo deshacer, no entregar
  assert.equal(loyaltyErrorMessage('lo_que_sea', UNDO_FAILED), 'No se pudo deshacer el premio. Intenta de nuevo.');
  assert.equal(loyaltyErrorMessage('undo_not_today', UNDO_FAILED), 'Solo se puede deshacer un premio entregado hoy.');
});

test('R3.1, R3.9 y R5.4 — customersWithStamps busca por los últimos 10 dígitos', () => {
  const clientes = [
    { key: '5500002424', name: 'Ana', phone: '+52 1 55 0000 2424' },
    { key: '5500002425', name: 'Bea', phone: '5500002425' },
  ];
  const con = customersWithStamps(clientes, [{ phoneKey: '5500002424', stamps: 13 }]);
  assert.equal(con[0].stamps, 13, 'sin tope');
  assert.equal(con[1].stamps, 0, 'no viene en los saldos');
  assert.equal(con[0].name, 'Ana');
  const sin = customersWithStamps(clientes, null);
  assert.ok(sin.every((c) => c.stamps === null), 'sin saldos no hay sellos');
});

// ---------------- Tarea 3: datos (leen services/dataService.ts) ----------------
import fs from 'node:fs';
import path from 'node:path';

const datos = fs.readFileSync(path.join(process.cwd(), 'services', 'dataService.ts'), 'utf8');
const fn = (nombre: string): string => {
  const inicio = datos.indexOf(`export const ${nombre} = `);
  assert.ok(inicio >= 0, `no está ${nombre}`);
  const fin = datos.indexOf('\nexport const ', inicio + 1);
  const fin2 = datos.indexOf('\n// ----', inicio + 1);
  const corte = [fin, fin2].filter((n) => n > 0);
  return datos.slice(inicio, corte.length ? Math.min(...corte) : undefined);
};
const LEALTAD = [
  'getLoyaltyProgram', 'getMyLoyalty', 'getLoyaltySettings', 'saveLoyaltySettings', 'getLoyaltyBalances',
  'getLoyaltyDates', 'getTodayRedemptions', 'redeemLoyalty', 'undoRedemption',
];

test('R1.1 — sin Supabase, todas las funciones de la tarjeta regresan "sin tarjeta"', () => {
  for (const f of LEALTAD) {
    const cuerpo = fn(f);
    assert.match(cuerpo, /if \(!isSupabaseEnabled\(\)\) return( null| \[\])?;/, `${f}`);
  }
});

test('R4.3 — saveLoyaltySettings solo manda goal y reward con mutate PATCH y falla si no cambia nada', () => {
  const cuerpo = fn('saveLoyaltySettings');
  assert.ok(cuerpo.includes("mutate(`/rest/v1/loyalty_programs?business_id=eq.${businessId}`, 'PATCH', { goal: settings.goal, reward: settings.reward.trim() })"));
  assert.doesNotMatch(cuerpo, /enabled|starts_at/);
});

test('R5.6 — undoRedemption borra con mutate DELETE y convierte not_saved en undo_not_today', () => {
  const cuerpo = fn('undoRedemption');
  assert.ok(cuerpo.includes("mutate(`/rest/v1/loyalty_redemptions?id=eq.${id}&business_id=eq.${businessId}`, 'DELETE')"));
  assert.ok(cuerpo.includes("e instanceof Error && e.message === 'not_saved'") && cuerpo.includes("throw new Error('undo_not_today')"));
});

test('R3.1 — getLoyaltyBalances trata null del servidor como []', () => {
  const cuerpo = fn('getLoyaltyBalances');
  assert.ok(cuerpo.includes('/rest/v1/rpc/get_loyalty_balances'));
  assert.ok(cuerpo.includes('Array.isArray(rows) ? rows : []'));
});

test('R3.5 — getTodayRedemptions pide 48 horas y se queda con las de hoy en Ciudad de México', () => {
  const cuerpo = fn('getTodayRedemptions');
  assert.ok(cuerpo.includes('48 * 60 * 60 * 1000'));
  assert.ok(cuerpo.includes('created_at=gte.'));
  assert.ok(cuerpo.includes('isRedemptionUndoable(r.createdAt, now)'));
});

test('R3.3, R3.13 y R2.1 — las llamadas a la base', () => {
  assert.ok(fn('getLoyaltyDates').includes('/rest/v1/rpc/get_loyalty_dates'));
  assert.ok(fn('redeemLoyalty').includes('/rest/v1/rpc/redeem_loyalty'));
  assert.ok(fn('getMyLoyalty').includes('/rest/v1/rpc/get_my_loyalty'));
  assert.ok(fn('getLoyaltyProgram').includes('/rest/v1/rpc/get_loyalty_program'));
  for (const f of ['getLoyaltyBalances', 'getLoyaltyDates', 'redeemLoyalty', 'getTodayRedemptions', 'getLoyaltySettings']) {
    assert.ok(fn(f).includes('asAdmin: true'), `${f} va con la sesión del panel`);
  }
});

test('R5.7 — cleanupOldBookings no borra nada', () => {
  const cuerpo = fn('cleanupOldBookings');
  assert.ok(cuerpo.includes('No borrar citas pasadas: son los sellos de la tarjeta de lealtad (R5.7).'));
  assert.doesNotMatch(cuerpo, /mutate|DELETE|supabaseRequest/);
});
