// Pruebas del nombre Tarjeta Link en la app. Spec: .kiro/specs/44-tarjeta-link-en-la-app/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const leer = (archivo: string): string => fs.readFileSync(path.join(process.cwd(), archivo), 'utf8');

// "web app", "web-app", "web%20app", "web_app", "web   app"…
const WEB_APP = /web[\s%20+_-]*app/i;

const DEMO = 'public/demos/resena-de-ejemplo.html';

// Lo que ve la gente en la demo, con el mensaje de WhatsApp ya decodificado.
const demoDecodificada = (): string => {
  const html = leer(DEMO);
  const mensajes = [...html.matchAll(/[?&]text=([^"&]+)/g)].map(m => decodeURIComponent(m[1]));
  return [html, ...mensajes].join('\n');
};

test('R1.1 — la portada dice Tarjeta Link arriba y en el pie, y ya no "web app"', () => {
  const portada = leer('pages/Welcome.tsx');
  assert.doesNotMatch(portada, WEB_APP);
  assert.match(portada, /^\s*Tarjeta Link\s*$/m);
  assert.match(portada, /Tarjeta Link\{PLATFORM\.name \? ` por \$\{PLATFORM\.name\}` : ''\}/);
});

test('R1.2 — la portada conserva el título, el aviso y los nombres de los planes', () => {
  const portada = leer('pages/Welcome.tsx');
  assert.match(portada, /Citas <span[^>]*>en línea<\/span>/);
  assert.match(portada, /¿Vienes a reservar\?/);
  assert.match(portada, /Plan \{p\.name\}/);
  assert.match(portada, /name: 'Completa'/);
  assert.match(portada, /name: 'Básica'/);
  assert.match(portada, /tagline: 'Con agenda'/);
  assert.match(portada, /tagline: 'Sin agenda'/);
});

test('R1.3 — "Acerca de" dice Tarjeta Link en los cuatro casos del pie', () => {
  const acerca = leer('pages/AboutProject.tsx');
  assert.doesNotMatch(acerca, WEB_APP);
  assert.match(acerca, /tr\('Tarjeta Link de reservas por', 'Tarjeta Link bookings by'\)/);
  assert.match(acerca, /hasAgenda \? 'Tarjeta Link de citas por' : 'Tarjeta Link por'/);
});

test('R1.4 — la demo de reseña dice Tarjeta Link, también en el mensaje de WhatsApp', () => {
  const demo = demoDecodificada();
  assert.doesNotMatch(demo, WEB_APP);
  assert.match(leer(DEMO), /<meta name="description" content="[^"]*Tarjeta Link[^"]*">/);
  assert.match(demo, /En tu Tarjeta Link pones el enlace de reseñas/);
  // El enlace completo es fijo: el mensaje exacto de R1.4 y nada más (R2.1: sin datos de la persona).
  const wa = leer(DEMO).match(/<a class="btn btn-wa" href="([^"]*)"/);
  assert.ok(wa, 'falta el botón de WhatsApp');
  assert.equal(
    wa[1],
    'https://wa.me/525666554057?text=' + encodeURIComponent('Hola, vi la demo de reseñas en Google y quiero mi Tarjeta Link de citas'),
  );
});

test('R1.5, R2.1 — "Ver planes y precios" enlaza a la página actual, sin datos', () => {
  const demo = leer(DEMO);
  const boton = demo.match(/<a class="btn btn-alt" href="([^"]*)">Ver planes y precios<\/a>/);
  assert.ok(boton, 'falta el botón "Ver planes y precios"');
  assert.equal(boton[1], 'https://balamlogic.com/servicios/tarjeta-link/');
});

test('R2.1 — el enlace de WhatsApp de la demo sigue abriendo otra pestaña con rel seguro', () => {
  const demo = leer(DEMO);
  const wa = demo.match(/<a class="btn btn-wa"[^>]*>/);
  assert.ok(wa, 'falta el botón de WhatsApp');
  assert.match(wa[0], /href="https:\/\/wa\.me\/525666554057\?text=/);
  assert.match(wa[0], /target="_blank"/);
  assert.match(wa[0], /rel="noreferrer"/);
});

test('R1.6 — el README presenta la app como Tarjeta Link y dice "web app" una sola vez', () => {
  const lineas = leer('README.md').split('\n');
  assert.equal(lineas[0], '# StyleFlow Citas 📅');
  assert.match(lineas[2], /^Tarjeta Link/);
  assert.equal((lineas.join('\n').match(/web app/gi) ?? []).length, 1);
  assert.match(lineas.join('\n'), /antes web app/);
  assert.match(lineas.find(l => l.includes('`completa`')) ?? '', /la Tarjeta Link con agenda/);
});

test('barrido — ninguna pantalla, imagen de vista previa ni función dice "web app"', () => {
  const carpetas = ['pages', 'components', 'services', 'worker', 'public', 'supabase/functions'];
  const archivos: string[] = ['index.html'];
  const recorrer = (dir: string): void => {
    for (const e of fs.readdirSync(path.join(process.cwd(), dir), { withFileTypes: true })) {
      const ruta = `${dir}/${e.name}`;
      if (e.isDirectory()) recorrer(ruta);
      else if (/\.(tsx?|jsx?|mjs|html|json|css|svg|txt)$/.test(e.name)) archivos.push(ruta);
    }
  };
  carpetas.forEach(recorrer);
  // Se permite a propósito el comentario de mcp-demo (nadie lo ve; la spec lo deja fuera).
  const PERMITIDO = 'supabase/functions/mcp-demo/index.ts';
  const encontrados = archivos.filter(f => f !== PERMITIDO && WEB_APP.test(leer(f)));
  assert.deepEqual(encontrados, [], `todavía dicen "web app": ${encontrados.join(', ')}`);
});
