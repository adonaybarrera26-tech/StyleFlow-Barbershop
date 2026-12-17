// Pruebas de las pantallas de las secciones Clases, Servicios y Talleres: leen los archivos.
// Spec: .kiro/specs/28-clases-servicios-talleres/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const leer = (archivo: string): string => fs.readFileSync(path.join(process.cwd(), archivo), 'utf8');

const datos = leer('services/dataService.ts');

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
