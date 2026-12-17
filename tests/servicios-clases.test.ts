// Pruebas de las cosas de clases solo en negocios de clases (estudios). Spec: .kiro/specs/23-servicios-etiquetas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CLASS_CATEGORIES, isClassBusiness } from '../services/classes';
import { serviceBody, showClassFields } from '../services/serviceForm';
import type { Service } from '../types';

// npm test corre desde la raíz del repo. categories.ts importa íconos de React, así que se lee como texto.
const categoriasTexto = fs.readFileSync(path.resolve('services', 'categories.ts'), 'utf8');
const bloque = categoriasTexto.slice(categoriasTexto.indexOf('export const CATEGORIES'), categoriasTexto.indexOf('export const getCategory'));
// Cada giro empieza con "  llave: {" y su bloque llega hasta el giro que sigue
const giros = [...bloque.matchAll(/^ {2}(\w+): \{/gm)].map((m, i, todos) => ({
  llave: m[1],
  texto: bloque.slice(m.index!, i + 1 < todos.length ? todos[i + 1].index! : bloque.length)
}));

test('R2.1, R2.2 — solo el giro estudio es negocio de clases, en todos los giros', () => {
  assert.ok(giros.length >= 10, `se leyeron muy pocos giros (${giros.length})`);
  assert.deepEqual(CLASS_CATEGORIES, ['estudio']);
  for (const { llave } of giros) {
    assert.equal(isClassBusiness(llave), llave === 'estudio', `isClassBusiness('${llave}') está mal`);
  }
  // Sin giro o con un giro desconocido, es negocio de citas
  assert.equal(isClassBusiness(undefined), false);
  assert.equal(isClassBusiness(null), false);
  assert.equal(isClassBusiness(''), false);
  assert.equal(isClassBusiness('pole'), false);
});

test('R2.1, R2.2 — los giros que dicen "clase" son justo los negocios de clases', () => {
  const conClase = giros.filter(g => /noun:\s*'clase'/.test(g.texto)).map(g => g.llave).sort();
  assert.deepEqual(conClase, [...CLASS_CATEGORIES].sort(), 'los giros con noun "clase" ya no coinciden con CLASS_CATEGORIES');
});

// ── Formulario de Servicios: cupo, maestro y WhatsApp de la clase (R2.1) ──

const base: Service = {
  id: '23bca803-3435-441d-9826-36deafcabf55',
  title: 'Corte de cabello',
  price: 150,
  durationMinutes: 30,
  description: '',
  locationId: null,
  capacity: 2,
  professionalId: 'p-luis',
  whatsapp: '525512345678'
};
const LLAVES_DE_CLASE = ['capacity', 'professional_id', 'whatsapp'];

test('R2.1 — sin campos de clase, lo que se manda no trae cupo, maestro ni WhatsApp', () => {
  const cuerpo = serviceBody(base, false, false);
  for (const llave of LLAVES_DE_CLASE) assert.ok(!(llave in cuerpo), `el cuerpo trae ${llave}`);
  assert.equal(cuerpo.title, 'Corte de cabello');
  assert.equal(cuerpo.price, 150);
  assert.equal(cuerpo.duration_minutes, 30);
  assert.equal(cuerpo.location_id, null);
});

test('R2.1 — con campos de clase, lo que se manda trae cupo, maestro y WhatsApp', () => {
  const cuerpo = serviceBody(base, true, false);
  assert.equal(cuerpo.capacity, 2);
  assert.equal(cuerpo.professional_id, 'p-luis');
  assert.equal(cuerpo.whatsapp, '525512345678');
});

test('R2.1 — los datos de tours van igual que antes, solo si el servicio los trae', () => {
  assert.ok(!('stops' in serviceBody(base, false, false)), 'un servicio sin paradas manda stops');
  const tour = serviceBody({ ...base, capacity: null, professionalId: null, whatsapp: null, stops: ['Centro'], childPrice: 80, childLabel: '7 a 15', titleEn: 'Tour', descriptionEn: '', photoUrl: '' }, false, false);
  assert.deepEqual(tour.stops, ['Centro']);
  assert.equal(tour.child_price, 80);
  assert.equal(tour.child_label, '7 a 15');
  for (const llave of LLAVES_DE_CLASE) assert.ok(!(llave in tour), `el tour manda ${llave}`);
});

test('R2.1 — los campos de clase salen en un estudio, o fuera de él solo si el servicio guardado tiene alguno', () => {
  assert.equal(showClassFields(true, undefined), true, 'estudio, servicio nuevo');
  assert.equal(showClassFields(true, { ...base, capacity: null, professionalId: null, whatsapp: null }), true, 'estudio sin datos');
  assert.equal(showClassFields(false, undefined), false, 'barbería, servicio nuevo');
  assert.equal(showClassFields(false, { ...base, capacity: null, professionalId: null, whatsapp: null }), false, 'barbería sin datos');
  assert.equal(showClassFields(false, { ...base, capacity: undefined, professionalId: undefined, whatsapp: undefined }), false, 'barbería con los datos sin llave');
  assert.equal(showClassFields(false, { ...base, professionalId: null, whatsapp: null }), true, 'barbería solo con cupo');
  assert.equal(showClassFields(false, { ...base, capacity: null, whatsapp: null }), true, 'barbería solo con maestro');
  assert.equal(showClassFields(false, { ...base, capacity: null, professionalId: null }), true, 'barbería solo con WhatsApp');
});

test('R2.1 — vaciar los campos en el borrador no los esconde, y al guardar se mandan vacíos para borrarlos', () => {
  const guardado: Service = { ...base, whatsapp: null }; // con cupo y maestro
  const borrador: Service = { ...guardado, capacity: null, professionalId: null, whatsapp: null }; // el dueño los vació
  const conCampos = showClassFields(false, guardado);
  assert.equal(conCampos, true);
  const cuerpo = serviceBody(borrador, conCampos, false);
  assert.equal(cuerpo.capacity, null);
  assert.equal(cuerpo.professional_id, null);
  assert.equal(cuerpo.whatsapp, null);
});

// Pruebas de archivo: el panel y saveService usan las reglas de arriba
const leer = (...partes: string[]): string => fs.readFileSync(path.resolve(...partes), 'utf8');

test('R2.1 — saveService pide classFields sin valor por defecto y arma lo que manda con serviceBody', () => {
  const datos = leer('services', 'dataService.ts');
  assert.match(datos, /export const saveService = async \(businessId: string, service: Service, classFields: boolean, sectionField: boolean\)/, 'saveService no pide classFields: boolean (ni sectionField: boolean, #28)');
  const cuerpo = datos.slice(datos.indexOf('export const saveService'), datos.indexOf('export const saveService') + 1500);
  assert.match(cuerpo, /serviceBody\(service, classFields, sectionField\)/, 'saveService no usa serviceBody(service, classFields, sectionField)');
  assert.doesNotMatch(cuerpo, /capacity: service\.capacity/, 'saveService todavía arma el cupo por su cuenta');
});

test('R2.1 — el panel decide los campos con el servicio guardado y los usa en el formulario y al guardar', () => {
  const panel = leer('pages', 'admin', 'AdminDashboard.tsx');
  assert.match(panel, /const classBusiness = isClassBusiness\(business\.category\)/);
  assert.match(panel, /const savedService = services\.find\(s => s\.id === editingService\?\.id\)/, 'no busca el servicio guardado');
  assert.match(panel, /const classFields = hasAgenda && !tours && showClassFields\(classBusiness, savedService\)/, 'classFields no usa la expresión completa');
  assert.doesNotMatch(panel, /showClassFields\([^)]*editingService/, 'showClassFields recibe el borrador');
  assert.match(panel, /saveService\(business\.id, newService, classFields, sectionField\)/, 'el panel no pasa classFields (ni sectionField, #28) a saveService');

  // La revisión del WhatsApp de la clase solo con classFields
  const guardar = panel.slice(panel.indexOf('const handleSaveService'), panel.indexOf('await saveService('));
  assert.match(guardar, /if \(classFields && waRaw && !isValidMexicanPhone\(waRaw\)\)/, 'revisa el WhatsApp sin classFields');

  // Los 3 campos de clase, dentro de classFields
  const formulario = panel.slice(panel.indexOf('{editingService && ('), panel.indexOf('onClick={handleSaveService}'));
  for (const id of ['service-capacity', 'service-teacher', 'service-whatsapp']) {
    const antes = formulario.slice(0, formulario.indexOf(`htmlFor="${id}"`));
    const ultimo = [...antes.matchAll(/\{([^{}]*?) && \(/g)].pop();
    assert.ok(ultimo, `${id} no está dentro de un bloque condicional`);
    const condicion = ultimo[1].trim();
    assert.ok(condicion === 'classFields' || condicion === 'classFields && professionals.length > 0', `${id} está dentro de "${condicion}"`);
  }
  assert.match(formulario, /\{classFields && professionals\.length > 0 && \(/, 'el maestro ya no pide fichas en Equipo');
});

test('R2.1 — las tarjetas de la lista muestran cupo, maestro y WhatsApp como antes, solo si los hay', () => {
  const panel = leer('pages', 'admin', 'AdminDashboard.tsx');
  const tarjetas = panel.slice(panel.indexOf('{services.map(service => ('), panel.indexOf('{services.map(service => (') + 2500);
  assert.match(tarjetas, /\{hasAgenda && !tours && service\.capacity != null && /);
  assert.match(tarjetas, /\{hasAgenda && !tours && service\.professionalId && professionals\.find/);
  assert.match(tarjetas, /\{hasAgenda && !tours && service\.whatsapp && \(/);
  assert.doesNotMatch(tarjetas, /classFields|classBusiness/, 'las tarjetas cambiaron');
});
