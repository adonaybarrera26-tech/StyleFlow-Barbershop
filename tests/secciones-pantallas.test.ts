// Pruebas de las pantallas de las secciones Clases, Servicios y Talleres: leen los archivos.
// Spec: .kiro/specs/28-clases-servicios-talleres/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const leer = (archivo: string): string => fs.readFileSync(path.join(process.cwd(), archivo), 'utf8');

const datos = leer('services/dataService.ts');
const panel = leer('pages/admin/AdminDashboard.tsx');

// El texto de una función: desde `inicio` hasta la primera línea que cierra con la misma sangría
const bloque = (texto: string, inicio: string): string => {
  const desde = texto.indexOf(inicio);
  assert.ok(desde >= 0, `no está: ${inicio}`);
  const linea = texto.lastIndexOf('\n', desde) + 1;
  const sangria = texto.slice(linea, desde).match(/^\s*/)?.[0] ?? '';
  const cierre = [`\n${sangria}};`, `\n${sangria}});`, `\n${sangria}}, [`]
    .map(c => texto.indexOf(c, desde))
    .filter(i => i > 0)
    .sort((a, b) => a - b)[0];
  assert.ok(cierre > desde, `no cierra: ${inicio}`);
  return texto.slice(desde, texto.indexOf('\n', cierre + 1));
};

// ---------------- Datos ----------------

test('R1.4 — mapBusiness lee activity_sections: solo true prende las secciones', () => {
  const negocio = bloque(datos, 'const mapBusiness = (row: any): Business => ({');
  assert.match(negocio, /activitySections: row\.activity_sections === true/);
});

test('R1.4 — mapService lee activity_type: vacía sigue vacía y un valor desconocido se lee como clase', () => {
  const servicio = bloque(datos, 'const mapService = (row: any): Service => ({');
  assert.match(servicio, /activityType: row\.activity_type == null \? null : toActivityType\(row\.activity_type\)/);
  assert.match(datos, /import \{ toActivityType \} from '\.\/activityTypes';/);
});

test('R4.2 — saveService pide sectionField sin valor por defecto y lo pasa a serviceBody', () => {
  assert.match(datos, /export const saveService = async \(businessId: string, service: Service, classFields: boolean, sectionField: boolean\): Promise<void> =>/);
  const guardar = bloque(datos, 'export const saveService = async');
  assert.match(guardar, /const body = serviceBody\(service, classFields, sectionField\);/);
});

// ---------------- Panel ----------------

// El formulario de Servicios y la lista de tarjetas
const formulario = panel.slice(panel.indexOf('{editingService && ('), panel.indexOf('onClick={handleSaveService}'));
const enTarjetas = panel.indexOf('{services.map(service => (');
const tarjetas = panel.slice(enTarjetas, panel.indexOf('{activeTab === \'locations\'', enTarjetas));

// La condición del último "{X && (" antes de una marca
const condicionAntes = (texto: string, marca: string): string => {
  const en = texto.indexOf(marca);
  assert.ok(en >= 0, `no está: ${marca}`);
  const ultimo = [...texto.slice(0, en).matchAll(/\{([^{}]*?) && \(/g)].pop();
  assert.ok(ultimo, `${marca} no está dentro de un bloque condicional`);
  return ultimo[1].trim();
};

test('R4.1 — el panel decide el campo con sectionsOn y lo pinta solo con sectionField, con su etiqueta ligada', () => {
  assert.match(panel, /const sectionField = sectionsOn\(business, tours\);/);
  assert.match(panel, /import \{ ACTIVITY_TYPES, sectionsOn, toActivityType, typeName \} from '\.\.\/\.\.\/services\/activityTypes';/);
  assert.equal(condicionAntes(formulario, 'htmlFor="servicio-seccion"'), 'sectionField');
  assert.match(formulario, /<label htmlFor="servicio-seccion"[^>]*>Sección<\/label>/);
  assert.match(formulario, /<select\s+id="servicio-seccion"\s+value=\{toActivityType\(editingService\.activityType\)\}/);
  assert.match(formulario, /onChange=\{e => setEditingService\(\{\.\.\.editingService, activityType: toActivityType\(e\.target\.value\)\}\)\}/);
  assert.match(formulario, /\{ACTIVITY_TYPES\.map\(t => <option key=\{t\} value=\{t\}>\{typeName\(t\)\}<\/option>\)\}/);
  assert.equal((panel.match(/servicio-seccion/g) ?? []).length, 2, 'el campo sale una sola vez');
});

test('R4.1 — el botón de alta no cambia: una actividad nueva no trae sección y se muestra como Clase', () => {
  assert.match(panel, /onClick=\{\(\) => setEditingService\(\{\}\)\}/);
});

test('R4.2 — activityType entra al servicio que se guarda solo con sectionField, y saveService lo recibe', () => {
  const guardar = bloque(panel, 'const handleSaveService = async');
  assert.match(guardar, /\.\.\.\(sectionField \? \{ activityType: editingService\.activityType \} : \{\}\)/);
  assert.equal((guardar.match(/activityType/g) ?? []).length, 2, 'activityType solo entra por la condición de sectionField');
  assert.match(guardar, /await saveService\(business\.id, newService, classFields, sectionField\);/);
});

test('R4.3 — cada tarjeta de la lista dice su sección, solo con sectionField', () => {
  assert.match(tarjetas, /typeName\(toActivityType\(service\.activityType\)\)/);
  assert.equal(condicionAntes(tarjetas, 'typeName(toActivityType(service.activityType))'), 'sectionField');
  assert.doesNotMatch(tarjetas, /classFields|classBusiness/, 'las tarjetas no usan las reglas de clases');
});
