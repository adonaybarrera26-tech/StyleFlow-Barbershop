// Pruebas de las pantallas de la tarjeta de lealtad: leen los archivos. Spec: .kiro/specs/24-tarjeta-lealtad/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const leer = (archivo: string): string => fs.readFileSync(path.join(process.cwd(), archivo), 'utf8');

const portada = leer('pages/Home.tsx');
const misReservas = leer('pages/user/MyBookingsPage.tsx');
const tarjeta = leer('components/LoyaltyCard.tsx');
const panel = leer('pages/admin/AdminDashboard.tsx');
const clientes = leer('pages/admin/AdminCustomers.tsx');
const ajustes = leer('pages/admin/AdminLoyaltySettings.tsx');

// El texto de una función o efecto: desde `inicio` hasta la primera línea que cierra con la misma sangría
const bloque = (texto: string, inicio: string): string => {
  const desde = texto.indexOf(inicio);
  assert.ok(desde >= 0, `no está: ${inicio}`);
  const linea = texto.lastIndexOf('\n', desde) + 1;
  const sangria = texto.slice(linea, desde).match(/^\s*/)?.[0] ?? '';
  const cierre = texto.indexOf(`\n${sangria}};`, desde);
  const cierreEfecto = texto.indexOf(`\n${sangria}}, [`, desde);
  const fin = [cierre, cierreEfecto].filter(i => i > 0).sort((a, b) => a - b)[0];
  assert.ok(fin > desde, `no cierra: ${inicio}`);
  return texto.slice(desde, texto.indexOf('\n', fin + 1));
};

// ---------------- Portada ----------------

test('R2.4 — la portada pinta la tarjeta solo con agenda y programa activo, con loyaltyHomeLine', () => {
  assert.match(portada, /\{hasAgenda && loyalty && \(/);
  assert.match(portada, /loyaltyHomeLine\(loyalty\.goal, loyalty\.reward, getBookingNoun\(\)\)/);
  assert.match(portada, /to=\{path\('\/mis-reservas'\)\}/);
});

test('R1.1, R2.4 — un error al leer el programa deja la tarjeta en null y no pinta error', () => {
  const efecto = bloque(portada, 'useEffect(() => {\n    if (!hasAgenda)');
  assert.match(efecto, /getLoyaltyProgram\(business\.id\)/);
  assert.match(efecto, /\.catch\(\(\) => setLoyalty\(null\)\)/);
  assert.doesNotMatch(efecto, /setError|setNotification/);
});

// ---------------- Mis reservas ----------------

test('R2.1 — la tarjeta sale también sin citas próximas, fuera del bloque de citas', () => {
  assert.match(misReservas, /\{searchedPhone !== null && loyalty && <LoyaltyCard loyalty=\{loyalty\} \/>\}/);
  const linea = misReservas.split('\n').find(l => l.includes('<LoyaltyCard'))!;
  assert.doesNotMatch(linea, /bookings\.length/);
  assert.match(tarjeta, /loyaltyLine\(progress, loyalty\.goal, loyalty\.reward, getBookingNoun\(\)\)/);
  assert.match(tarjeta, /progress\.rows\.map/);
});

test('R2.5, R2.6 — la tarjeta va aparte de las citas y solo la búsqueda más reciente la guarda', () => {
  assert.match(misReservas, /const searchRef = useRef\(0\);/);
  const buscar = bloque(misReservas, 'const handleSearch = async');
  // Al empezar: número nuevo y sin tarjeta vieja
  assert.match(buscar, /e\.preventDefault\(\);\n\s*const n = \+\+searchRef\.current;\n\s*setLoyalty\(null\);/);
  // Un error de la tarjeta no se mezcla con el de las citas
  assert.match(buscar, /getMyLoyalty\(business\.id, phone\.trim\(\)\)\n\s*\.then\(card => \{ if \(n === searchRef\.current\) setLoyalty\(card\); \}\)\n\s*\.catch\(\(\) => \{ if \(n === searchRef\.current\) setLoyalty\(null\); \}\);/);
  assert.ok(buscar.indexOf('setBookings(list)') < buscar.indexOf('getMyLoyalty('), 'las citas se guardan antes de pedir la tarjeta');
  assert.doesNotMatch(buscar, /await getMyLoyalty/);
  // Cambiar el celular quita la tarjeta
  assert.match(misReservas, /onChange=\{\(e\) => \{ setPhone\(e\.target\.value\);[^}]*setLoyalty\(null\); \}\}/);
});

// ---------------- Panel: recarga de sellos ----------------

test('R3.6 y R3.9 — la tarjeta del panel se lee en un efecto aparte, con .catch, y no para el Maestro ni con role en null', () => {
  const recarga = bloque(panel, 'const reloadLoyalty = () => {');
  assert.match(recarga, /const allowed = role === 'owner' \|\| role === 'manager' \|\| role === 'reception';/);
  assert.match(recarga, /if \(!hasAgenda \|\| !allowed \|\| !isSupabaseEnabled\(\)\) \{\n\s*setLoyalty\(null\);\n\s*return;/);
  assert.match(recarga, /\.catch\(e => \{/);
  const cargar = bloque(panel, 'const loadData = async');
  assert.doesNotMatch(cargar, /getLoyalty/);
});

test('R3.7 — un efecto con bookings y role en sus dependencias recarga los sellos; loadData no los pide', () => {
  assert.match(panel, /useEffect\(\(\) => \{\n\s*reloadLoyalty\(\);\n\s*\}, \[[^\]]*\bbookings\b[^\]]*\]\);/);
  assert.match(panel, /useEffect\(\(\) => \{\n\s*reloadLoyalty\(\);\n\s*\}, \[[^\]]*\brole\b[^\]]*\]\);/);
  assert.doesNotMatch(bloque(panel, 'const loadData = async'), /reloadLoyalty/);
  assert.match(bloque(panel, 'const confirmDeleteBooking = async'), /loadData\(/);
  assert.match(panel, /onLoyaltyChanged=\{\(\) => reloadLoyalty\(\)\}/);
  // Al entregar y al deshacer, con éxito o con error
  assert.match(bloque(clientes, 'const confirmRedeem = async'), /finally \{[\s\S]*onLoyaltyChanged\(\);/);
  assert.match(bloque(clientes, 'const undo = async'), /finally \{[\s\S]*onLoyaltyChanged\(\);/);
});

test('R3.14 — cada recarga sube un contador y solo la más reciente guarda, en then y en catch', () => {
  assert.match(panel, /const loyaltyReq = useRef\(0\);/);
  const recarga = bloque(panel, 'const reloadLoyalty = () => {');
  assert.match(recarga, /^const reloadLoyalty = \(\) => \{\n\s*const n = \+\+loyaltyReq\.current;/);
  assert.match(recarga, /\.then\(result => \{\n\s*if \(n === loyaltyReq\.current\) setLoyalty\(result\);/);
  assert.match(recarga, /if \(n === loyaltyReq\.current\) setLoyalty\(null\);/);
  assert.equal((recarga.match(/setLoyalty\(/g) || []).length, 3);
});

// ---------------- Clientes ----------------

test('R3.1 — el filtro "Con premio listo" sale solo con tarjeta y filtra con el ready de loyaltyPanelLabel', () => {
  assert.match(clientes, /\{loyalty && \(\n\s*<button\n\s*onClick=\{\(\) => setReadyOnly/);
  assert.match(clientes, /Con premio listo/);
  assert.match(clientes, /const readyFilter = readyOnly && !!loyalty;/);
  assert.match(clientes, /loyaltyPanelLabel\(c\.stamps, goal\)/);
  assert.match(clientes, /\(!readyFilter \|\| !!stampsOf\(c\)\?\.ready\)/);
});

test('R3.2 — "Premio listo", el WhatsApp del premio y "Entregar premio" están dentro de la condición de ready', () => {
  const partes = clientes.split('{card && card.ready && (');
  assert.equal(partes.length, 3, 'dos bloques con card.ready');
  assert.match(partes[1], /^[\s\S]*?Premio listo/);
  const acciones = partes[2].slice(0, partes[2].indexOf('</>'));
  assert.match(acciones, /buildLoyaltyWhatsApp\(c\.name, businessName, reward\)/);
  assert.match(acciones, /Entregar premio/);
  assert.equal((clientes.match(/> Entregar premio/g) || []).length, 1, 'un solo botón');
});

test('R3.3, R3.13 — "Entregar premio" pide las fechas, las muestra con loyaltyDateLine y confirma con redeemLoyalty', () => {
  const abrir = bloque(clientes, 'const openRedeem = (');
  assert.match(abrir, /getLoyaltyDates\(businessId, phone\)/);
  assert.match(abrir, /w\('No pudimos leer sus citas\. Intenta de nuevo\.'\)/);
  assert.match(clientes, /\{w\('Las citas que cuentan para este premio:'\)\}/);
  assert.match(clientes, /loyaltyDateLine\(d\)/);
  assert.match(
    clientes,
    /const REDEEM_NOTE = 'Si no vino a alguna, bórrala en Citas con «Cancelar cita» y no le mandes el aviso de cancelación\. Si a esa fecha y hora tiene varias citas, bórralas todas\.';/
  );
  assert.doesNotMatch(clientes, /w\(REDEEM_NOTE\)/);
  const confirmar = bloque(clientes, 'const confirmRedeem = async');
  assert.match(confirmar, /await redeemLoyalty\(businessId, redeem\.phone\)/);
  assert.match(confirmar, /loyaltyErrorMessage\(loyaltyErrorCode\(e\)\)/);
});

test('R3.10 — sin fechas no se confirma, y el botón se desactiva mientras guarda', () => {
  assert.match(bloque(clientes, 'const confirmRedeem = async'), /if \(!redeem \|\| !redeem\.dates \|\| redeem\.dates\.length === 0 \|\| redeem\.saving\) return;/);
  assert.match(clientes, /disabled=\{!redeem\.dates \|\| redeem\.dates\.length === 0 \|\| redeem\.saving\}/);
  // Un error al leer las fechas deja dates en null
  assert.match(bloque(clientes, 'const openRedeem = ('), /\.catch\(\(\) => \{[\s\S]*dates: null/);
});

test('R3.5 — "Deshacer" solo para Dueño y Gerencia', () => {
  assert.match(clientes, /const todayRedemptions = canUndo && loyalty \?/);
  assert.match(panel, /canUndo=\{canManage\}/);
  assert.match(bloque(clientes, 'const undo = async'), /await undoRedemption\(businessId, id\)/);
  assert.match(bloque(clientes, 'const undo = async'), /loyaltyErrorMessage\(loyaltyErrorCode\(e\), UNDO_FAILED\)/);
});

test('R3.11 — el Excel lleva "Sellos" solo con tarjeta, y lista y Excel usan loyaltyPanelLabel', () => {
  assert.match(clientes, /\.\.\.\(loyalty \? \{ 'Sellos': stampsOf\(c\)\?\.text \?\? '' \} : \{\}\)/);
  assert.match(clientes, /Sellos: \{card\.text\}/);
  assert.match(clientes, /const card = stampsOf\(c\);/);
});

test('R3.12 — con el filtro y sin nadie, dice "Nadie tiene su premio listo todavía."', () => {
  assert.match(clientes, /readyFilter\n\s*\? 'Nadie tiene su premio listo todavía\.'/);
});

test('R3.9 — sin sellos (null) Clientes no pinta la tarjeta', () => {
  assert.match(clientes, /customersWithStamps\(summarizeCustomers\(bookings\), loyalty \? loyalty\.balances : null\)/);
  assert.match(clientes, /loyalty && c\.stamps !== null \? loyaltyPanelLabel/);
});

// ---------------- Configuración ----------------

test('R4.1 — Configuración pinta la tarjeta solo con agenda, para Dueño y Gerencia, y solo si está activa', () => {
  assert.match(panel, /\{hasAgenda && canManage && isSupabaseEnabled\(\) && \(\n\s*<AdminLoyaltySettings/);
  assert.match(ajustes, /if \(!active\) return null;/);
  assert.match(ajustes, /getLoyaltySettings\(businessId\)/);
});

test('R4.3 — el catch del guardado usa el texto de R4.3 y no limpia los campos', () => {
  assert.match(ajustes, /const SAVE_ERROR = 'No se pudo guardar la tarjeta de lealtad\. Intenta de nuevo\.';/);
  const guardar = bloque(ajustes, 'const save = async');
  const atrapar = guardar.slice(guardar.indexOf('} catch (e) {'), guardar.indexOf('} finally {'));
  assert.match(atrapar, /onError\(e, SAVE_ERROR\)/);
  assert.doesNotMatch(atrapar, /setGoal|setReward/);
});
