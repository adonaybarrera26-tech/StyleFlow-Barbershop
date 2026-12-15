// Pruebas de las etiquetas del formulario de Servicios. Leen el código de la pantalla (no hay pruebas de React).
// Spec: .kiro/specs/23-servicios-etiquetas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// npm test corre desde la raíz del repo
const panel = fs.readFileSync(path.resolve('pages', 'admin', 'AdminDashboard.tsx'), 'utf8');
// Solo el formulario de Servicios: desde que se abre (editingService &&) hasta el botón de Guardar
const inicio = panel.indexOf('{editingService && (');
const formulario = panel.slice(inicio, panel.indexOf('onClick={handleSaveService}', inicio));

// Lo que hay dentro de <label htmlFor="id">…</label>
const etiqueta = (id: string): string => {
  const m = formulario.match(new RegExp(`<label\\s+htmlFor="${id}"[^>]*>([\\s\\S]*?)</label>`));
  assert.ok(m, `no hay <label htmlFor="${id}">`);
  return m[1];
};

// El primer campo (input, select o textarea) después de la etiqueta
const campoQueSigue = (id: string): string => {
  const desde = formulario.indexOf(`htmlFor="${id}"`);
  const m = formulario.slice(desde).match(/<(input|select|textarea)\b[\s\S]*?\/?>/);
  assert.ok(m, `no hay campo después de la etiqueta ${id}`);
  return m[0];
};

test('R1.1 — cada campo tiene su etiqueta visible, ligada con htmlFor e id, en servicio y en tour', () => {
  assert.ok(inicio > 0, 'no se encontró el formulario de Servicios');
  const esperado: Record<string, string[]> = {
    'servicio-nombre': ["tours ? 'Nombre del tour' : 'Nombre del servicio'"],
    'servicio-precio': ["tours ? 'Precio por adulto (MXN)' : 'Precio (MXN)'"],
    'servicio-duracion': ['Duración (minutos)'],
    'servicio-descripcion': ['Descripción (opcional)']
  };
  for (const [id, textos] of Object.entries(esperado)) {
    const dentro = etiqueta(id);
    for (const texto of textos) assert.ok(dentro.includes(texto), `la etiqueta ${id} no dice ${texto}`);
    assert.match(campoQueSigue(id), new RegExp(`\\bid="${id}"`), `el campo que sigue a la etiqueta ${id} no tiene id="${id}"`);
  }
});

test('R1.1 — la duración solo sale con agenda', () => {
  const desde = formulario.indexOf('htmlFor="servicio-duracion"');
  const antes = formulario.slice(0, desde);
  // El último bloque condicional que se abre antes de la etiqueta es el de hasAgenda
  const ultimo = [...antes.matchAll(/\{([^{}]*?) && \(/g)].pop();
  assert.ok(ultimo, 'la duración no está dentro de un bloque condicional');
  assert.equal(ultimo[1].trim(), 'hasAgenda', 'la duración no está dentro de hasAgenda &&');
  // y ese bloque no se cerró antes de la etiqueta
  assert.ok(!antes.slice(ultimo.index!).includes(')}'), 'el bloque hasAgenda && se cerró antes de la duración');
});
