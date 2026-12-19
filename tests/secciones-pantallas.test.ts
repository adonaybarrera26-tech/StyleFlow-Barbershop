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

// ---------------- Inicio ----------------

const portada = leer('pages/Home.tsx');
// La sección del inicio: desde su condición hasta el bloque de contacto que sigue
const seccionInicio = (): string => {
  const desde = portada.indexOf('{sections && sectionServices !== null && (');
  assert.ok(desde >= 0, 'la sección no se pinta con sections && sectionServices !== null');
  return portada.slice(desde, portada.indexOf('</section>', desde));
};

test('R2.4 — el inicio decide con sectionsOn y solo lee las actividades en Básica (como hoy) o con las secciones prendidas', () => {
  assert.match(portada, /const sections = sectionsOn\(business, isTours\(business\.category\)\);/);
  assert.match(portada, /import \{ ACTIVITY_TYPES, countByType, sectionsOn, typeCountLabel, typePlural \} from '\.\.\/services\/activityTypes';/);
  const efecto = bloque(portada, 'useEffect(() => {\n    if (hasAgenda && !sections) return;');
  assert.match(efecto, /getServices\(business\.id\)/);
  assert.match(efecto, /\}, \[business\.id, hasAgenda, sections\]\);/);
  assert.equal((portada.match(/getServices\(/g) ?? []).length, 1, 'una sola lectura de actividades');
  // Con las secciones apagadas, la lista va a la de precios de Básica, como hoy
  assert.match(efecto, /if \(sections\) setSectionServices\(list\);\s*else setServices\(list\);/);
  // La lista de precios de Básica sigue con su estado de hoy
  assert.match(portada, /const \[services, setServices\] = useState<Service\[\]>\(\[\]\);/);
  assert.match(portada, /\{!hasAgenda && services\.length > 0 && \(/);
});

test('R2.5 — sectionServices empieza en null, solo se llena si la lectura sale bien y la sección no sale mientras carga ni si falla', () => {
  assert.match(portada, /const \[sectionServices, setSectionServices\] = useState<Service\[\] \| null>\(null\);/);
  const efecto = bloque(portada, 'useEffect(() => {\n    if (hasAgenda && !sections) return;');
  assert.match(efecto, /if \(sections\) setSectionServices\(list\);/);
  const atrapa = efecto.slice(efecto.indexOf('.catch('));
  assert.ok(atrapa.length > 0, 'la lectura no tiene catch');
  assert.doesNotMatch(atrapa, /setSectionServices/, 'el catch no llena la lista');
  assert.equal((portada.match(/setSectionServices\(/g) ?? []).length, 1, 'solo la lectura buena llena la lista');
  assert.equal((portada.match(/sectionServices !== null/g) ?? []).length, 1);
});

test('R2.1 — debajo de reservar y WhatsApp, "¿Qué buscas?" con las tres secciones en orden fijo y su conteo', () => {
  const sec = seccionInicio();
  assert.ok(portada.indexOf('{sections && sectionServices !== null && (') > portada.indexOf('¿Dudas? Escríbenos por WhatsApp'), 'va debajo del WhatsApp');
  assert.ok(portada.indexOf('{sections && sectionServices !== null && (') < portada.indexOf('Llamar, mapa y redes sociales'), 'va antes del contacto');
  assert.match(sec, /¿Qué buscas\?/);
  assert.match(sec, /\{ACTIVITY_TYPES\.map\(tipo => \{/);
  assert.match(sec, /const n = countByType\(sectionServices, locations\.map\(l => l\.id\)\)\[tipo\];/);
  assert.match(sec, /\{typePlural\(tipo\)\}/);
  assert.match(sec, /\{typeCountLabel\(tipo, n\)\}/);
});

test('R2.2, R2.3 y R6.3 — con actividades es un enlace a Reservar con el tipo de la lista fija; con 0 es texto apagado que dice Pronto', () => {
  const sec = seccionInicio();
  assert.match(sec, /\{n > 0 \? \(\s*<Link\s+to=\{path\('\/booking\?tipo=' \+ tipo\)\}/);
  const apagado = sec.slice(sec.indexOf(') : ('));
  assert.ok(apagado.length > 0, 'falta el caso sin actividades');
  assert.match(apagado, /^\) : \(\s*<div /);
  assert.doesNotMatch(apagado, /<Link|<a |<button|href=|onClick|role=|tabIndex/, 'sin actividades no es enlace ni botón');
  assert.match(apagado, /\{typeCountLabel\(tipo, n\)\}/, 'dice "Pronto" (typeCountLabel con 0)');
  assert.doesNotMatch(portada, /useSearchParams|location\.search|tipo=\$\{/, 'el tipo nunca sale de la dirección');
});

test('R2.6 — el botón grande de reservar no cambia', () => {
  assert.equal((portada.match(/to=\{path\('\/booking'\)\}/g) ?? []).length, 2);
});

// ---------------- Reservar ----------------

const reservar = leer('pages/user/BookingPage.tsx');
// El paso de elegir actividades: desde su "if" hasta el paso que sigue
const pasoActividades = reservar.slice(reservar.indexOf("if (step === 'services') {"), reservar.indexOf("if (step === 'pro') {"));

test('R6.3 y R3.2 — lee ?tipo= con parseTypeParam y solo lo usa para elegir la pestaña', () => {
  assert.match(reservar, /import \{ useLocation, useNavigate, useSearchParams \} from 'react-router-dom';/);
  assert.match(reservar, /const tipoParam = parseTypeParam\(useSearchParams\(\)\[0\]\.get\('tipo'\)\);/);
  assert.equal((reservar.match(/tipoParam/g) ?? []).length, 2, 'tipoParam solo se declara y se pasa a pickTab');
  assert.equal((reservar.match(/get\('tipo'\)/g) ?? []).length, 1, 'el valor crudo solo pasa por parseTypeParam');
  assert.match(reservar, /import \{ ACTIVITY_TYPES, ActivityType, chosenNote, parseTypeParam, pickTab, pickedByType, removedNote, sectionsOn, servicesForTab, typeTab, typeTitle, typesAt \} from '\.\.\/\.\.\/services\/activityTypes';/);
});

test('R3.1, R3.2 y R3.3 — la pestaña se calcula en cada render con pickTab, solo con las secciones prendidas', () => {
  assert.match(reservar, /const sections = sectionsOn\(business, false\);/);
  assert.match(reservar, /const available = sections \? typesAt\(services, selectedLocation\?\.id \?\? null\) : \[\];/);
  assert.match(reservar, /const \[tab, setTab\] = useState<ActivityType>\('clase'\);/);
  assert.match(reservar, /const \[tabTouched, setTabTouched\] = useState\(false\);/);
  assert.match(reservar, /const activeTab = sections \? pickTab\(tabTouched \? tab : tipoParam, available\) : null;/);
  assert.match(reservar, /const visibleServices = servicesForTab\(services, selectedLocation\?\.id \?\? null, activeTab\);/);
  assert.doesNotMatch(reservar, /services\.filter\(s => !s\.locationId \|\| s\.locationId === selectedLocation\?\.id\)/, 'la lista sale de servicesForTab');
  // Cambiar de sucursal no toca la pestaña (pickTab la corrige sola)
  const sucursal = bloque(reservar, 'const chooseLocation = (location: BusinessLocation) => {');
  assert.doesNotMatch(sucursal, /setTab/);
  assert.match(pasoActividades, /\{visibleServices\.map\(service => \{/);
});

test('R3.1, R3.4 y R3.7 — tres pestañas (botones con aria-pressed y disabled) arriba de la lista, con lo elegido de cada una', () => {
  const desde = pasoActividades.indexOf('{sections && (');
  assert.ok(desde >= 0, 'las pestañas no van dentro de {sections && (');
  assert.ok(desde < pasoActividades.indexOf('{visibleServices.map('), 'las pestañas van arriba de la lista');
  const pestanas = pasoActividades.slice(desde, pasoActividades.indexOf('{visibleServices.map('));
  assert.match(pestanas, /\{ACTIVITY_TYPES\.map\(t => \(\s*<button/);
  assert.match(pestanas, /type="button"/);
  assert.match(pestanas, /aria-pressed=\{t === activeTab\}/);
  assert.match(pestanas, /disabled=\{!available\.includes\(t\)\}/);
  assert.match(pestanas, /onClick=\{\(\) => \{ setTab\(t\); setTabTouched\(true\); \}\}/);
  assert.match(pestanas, /\{typeTab\(t, pickedByType\(selectedServices\)\[t\], available\.includes\(t\)\)\}/);
  assert.doesNotMatch(pestanas, /setSelectedServices/, 'R3.4: cambiar de pestaña no quita lo elegido');
  // R3.4: el total suma lo elegido en todas las pestañas, no solo la que se ve
  assert.match(reservar, /const totalPrice = selectedServices\.reduce\(/);
  assert.doesNotMatch(reservar, /const totalPrice = visibleServices/);
});

test('R3.6 — el título dice el tipo elegido; sin secciones sigue "Elige tus servicios"', () => {
  assert.match(pasoActividades, /\{activeTab \? typeTitle\(activeTab\) : 'Elige tus servicios'\}/);
  assert.doesNotMatch(pasoActividades, />Elige tus servicios</);
});

test('R3.5 — los avisos agregan lo elegido o lo quitado solo con las secciones; las reglas no cambian', () => {
  const tocar = bloque(reservar, 'const toggleService = (service: Service) => {');
  assert.match(tocar, /const check = canAddService\(selectedServices, service, classTimes\);/);
  assert.match(tocar, /setClassNote\(sections \? `\$\{check\.message\} \$\{chosenNote\(selectedServices\)\}` : check\.message\);/);
  assert.match(tocar, /const note = `Las clases de maestros distintos se reservan por separado\. Dejé solo «\$\{service\.title\}»\.`;/);
  assert.match(tocar, /setSelectedServices\(\[service\]\);\n\s*setClassNote\(sections \? `\$\{note\} \$\{removedNote\(selectedServices\)\}` : note\);/);
  assert.match(tocar, /if \(service\.professionalId && selectedServices\.some\(s => s\.professionalId && s\.professionalId !== service\.professionalId\)\)/);
});

test('R3.8 — reagendar sigue empezando en el horario', () => {
  assert.match(reservar, /useState<Step>\(reschedule \? 'time' : needsLocation \? 'location' : 'services'\)/);
});
