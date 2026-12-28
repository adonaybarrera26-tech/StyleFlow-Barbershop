// Pruebas del enlace al aviso de privacidad. Spec: .kiro/specs/41-enlace-aviso/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const leer = (archivo: string): string => fs.readFileSync(path.join(process.cwd(), archivo), 'utf8');

const antesDelBoton = (texto: string, aviso: string, boton: string): void => {
  const i = texto.indexOf(aviso);
  assert.ok(i > 0, 'falta el aviso en el formulario');
  assert.equal(texto.indexOf(aviso, i + 1), -1, 'el aviso sale más de una vez');
  assert.ok(texto.indexOf(boton, i) > i, 'el aviso va antes del botón de confirmar');
};

test('R1.1 — la cita enseña el aviso en "Tus datos", antes de confirmar', () => {
  const cita = leer('pages/user/BookingPage.tsx');
  antesDelBoton(cita, '<PrivacyNotice />', 'onClick={handleBooking}');
  assert.ok(cita.indexOf('<PrivacyNotice />') > cita.indexOf('>Tus datos</h2>'));
});

test('R1.1, R1.2 — el tour lo enseña en su idioma, antes de confirmar', () => {
  antesDelBoton(leer('pages/tours/TourBookingPage.tsx'), "<PrivacyNotice language={language === 'en' ? 'en' : 'es'} />", 'onClick={submit}');
});

test('R1.1, R1.2, R2.1 — textos y enlace fijo, seguro y sin datos', () => {
  const aviso = leer('components/PrivacyNotice.tsx');
  assert.match(aviso, /Al reservar, tus datos se usan como dice el/);
  assert.match(aviso, /aviso de privacidad/);
  assert.match(aviso, /privacy notice \(in Spanish\)/);
  assert.match(aviso, /href="https:\/\/balamlogic\.com\/aviso-de-privacidad\/"/);
  assert.match(aviso, /target="_blank"/);
  assert.match(aviso, /rel="noopener noreferrer"/);
});

test('R1.3 — el README pide actualizar el aviso antes de cambiar lo que ve la IA', () => {
  assert.match(leer('README.md'), /primero se actualiza el aviso de privacidad/);
});
