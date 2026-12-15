// Pruebas base de services/format.ts (comportamiento que ya existía antes del flujo con specs).
// Las pruebas de funciones nuevas llevan el requisito en el nombre: test('R2.1 — ...').
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatTime, isValidMexicanPhone, lastTenDigits, buildMapsLink, dateToNoonIso } from '../services/format';
import { formatSlot } from '../services/tours';
import { describeHours } from '../services/hours';

test('formatTime muestra la hora como se lee en México', () => {
  assert.equal(formatTime('09:00'), '9:00 a.m.');
  assert.equal(formatTime('12:30'), '12:30 p.m.');
  assert.equal(formatTime('00:15'), '12:15 a.m.');
  assert.equal(formatTime('18:05'), '6:05 p.m.');
});

test('isValidMexicanPhone acepta 10 dígitos, con lada 52 o 521, y rechaza lo demás', () => {
  assert.equal(isValidMexicanPhone('55 1234 5678'), true);
  assert.equal(isValidMexicanPhone('+52 55 1234 5678'), true);
  assert.equal(isValidMexicanPhone('521 55 1234 5678'), true);
  assert.equal(isValidMexicanPhone('1234 5678'), false);
  assert.equal(isValidMexicanPhone('44 55 1234 5678'), false);
  assert.equal(isValidMexicanPhone(''), false);
});

test('lastTenDigits trata como el mismo número todas sus formas', () => {
  assert.equal(lastTenDigits('55 1234 5678'), '5512345678');
  assert.equal(lastTenDigits('+52 55 1234 5678'), '5512345678');
  assert.equal(lastTenDigits('521-55-1234-5678'), '5512345678');
});

test('buildMapsLink usa el enlace del negocio o busca la dirección codificada', () => {
  assert.equal(buildMapsLink({ mapsUrl: 'https://maps.app.goo.gl/abc', address: 'x' }), 'https://maps.app.goo.gl/abc');
  const link = buildMapsLink({ mapsUrl: '', address: 'Calle 5 #12 & Hidalgo, Naucalpan' });
  assert.ok(link.startsWith('https://www.google.com/maps/search/?api=1&query='));
  // La dirección va codificada: un "&" en la dirección no puede romper el enlace
  assert.ok(!link.includes('#12 &'));
  assert.ok(link.includes(encodeURIComponent('Calle 5 #12 & Hidalgo, Naucalpan')));
});

test('dateToNoonIso fija la fecha local a mediodía', () => {
  assert.equal(dateToNoonIso(new Date(2026, 10, 26, 23, 59)), '2026-11-26T12:00:00');
  assert.equal(dateToNoonIso(new Date(2027, 0, 5, 0, 1)), '2027-01-05T12:00:00');
});

// Spec: .kiro/specs/21-medias-horas/
test('R2.2 — las horas a la media hora se escriben con sus minutos en español, inglés y en la portada', () => {
  assert.equal(formatTime('19:30'), '7:30 p.m.');
  assert.equal(formatTime('07:30'), '7:30 a.m.');
  assert.equal(formatSlot('19:30', 'en'), '7:30 PM');
  assert.equal(formatSlot('07:30', 'es'), '7:30 a.m.');
  const portada = describeHours({
    workStartTime: '07:30', workEndTime: '21:00', breakStartTime: null, breakEndTime: null,
    offDays: [0], slotInterval: 60, capacity: 1,
  });
  assert.equal(portada.line, 'Lun a Sáb · 7:30 a.m. a 9:00 p.m.');
});
