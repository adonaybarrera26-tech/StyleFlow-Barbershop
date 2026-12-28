// Prueba del Worker de vistas previas. Se corre con:  node worker/probar.mjs
// Usa la página ya construida (dist/index.html) si existe; si no, usa index.html de la raíz.
// En GitHub corre después de "npm run build", así avisa si alguien quita las marcas de index.html.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import worker, { escapar, recortar, tituloDe, esDemo } from './index.js';

const paginaConstruida = fs.existsSync('dist/index.html') ? 'dist/index.html' : 'index.html';
const INDEX = fs.readFileSync(paginaConstruida, 'utf8');
const SEGURIDAD = { 'content-security-policy': "default-src 'self'; frame-ancestors 'self' https://balamlogic.com; base-uri 'self'", 'referrer-policy': 'strict-origin-when-cross-origin', 'x-content-type-options': 'nosniff' };

// Páginas de ejemplo en "Supabase"
const NEGOCIOS = {
  'demo-spa': {
    slug: 'demo-spa', name: 'Sereno Spa', category: 'spa', plan: 'completa',
    tagline: 'Masajes, faciales y rituales para desconectarte. Reserva en un minuto.',
    address: 'Calle Hidalgo 12, Naucalpan, Estado de México', display_phone: '55 1234 5678',
    instagram_url: 'https://instagram.com/serenospa', facebook_url: '', tiktok_url: 'javascript:alert(1)',
    maps_url: 'https://maps.google.com/?q=sereno',
  },
  'spa-real': {
    slug: 'spa-real', name: 'Sereno Spa', category: 'spa', plan: 'completa',
    tagline: 'Masajes, faciales y rituales para desconectarte. Reserva en un minuto.',
    address: 'Calle Hidalgo 12, Naucalpan, Estado de México', display_phone: '55 1234 5678',
    instagram_url: 'https://instagram.com/serenospa', facebook_url: 'https://www.facebook.com/', tiktok_url: 'javascript:alert(1)',
    maps_url: 'https://maps.google.com/?q=sereno',
  },
  'demo-spa-basica': { slug: 'demo-spa-basica', name: 'Sereno Spa', category: 'spa', plan: 'basica', tagline: 'Masajes y faciales. Conoce nuestros servicios y escríbenos por WhatsApp.' },
  'tours-x': { slug: 'tours-x', name: 'México a través de una lente', category: 'tours', plan: 'completa', tagline: '' },
  raro: { slug: 'raro', name: 'Café "Ñandú" <b>&</b> Co', category: 'otro', plan: 'completa', tagline: 'x'.repeat(400) },
};

let supabaseCaido = false;
globalThis.fetch = async (direccion) => {
  if (supabaseCaido) throw new Error('sin red');
  const slug = new URL(direccion).searchParams.get('slug').replace('eq.', '');
  const fila = NEGOCIOS[slug];
  return new Response(JSON.stringify(fila ? [fila] : []), { status: 200, headers: { 'content-type': 'application/json' } });
};

// "Archivos" de la página: index.html para cualquier ruta (como la app de una sola página) y una imagen para demo-spa
const env = {
  ASSETS: {
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === '/og/demo-spa.png' || url.pathname === '/og/spa-real.png') return new Response('PNG', { headers: { 'content-type': 'image/png' } });
      if (url.pathname === '/assets/app.js') return new Response('console.log(1)', { headers: { 'content-type': 'text/javascript' } });
      return new Response(INDEX, { headers: { 'content-type': 'text/html; charset=utf-8', ...SEGURIDAD } });
    },
  },
};

const pedir = async (ruta, init) => {
  const respuesta = await worker.fetch(new Request(`https://app.balamlogic.com${ruta}`, init), env);
  return { respuesta, html: await respuesta.text() };
};
const etiqueta = (html, regex) => (regex.exec(html) || [])[1];

let hechas = 0;
const prueba = async (nombre, fn) => {
  try { await fn(); hechas++; console.log('ok  ', nombre); }
  catch (e) { console.error('FALLA', nombre, '\n', e.message); process.exitCode = 1; }
};

await prueba('index.html trae las marcas para las etiquetas', () => {
  assert.match(INDEX, /<!--vista-previa-->[\s\S]*<!--\/vista-previa-->/);
  assert.equal((INDEX.match(/<title>/g) || []).length, 1);
});

await prueba('negocio con agenda: título, descripción e imagen propios', async () => {
  const { respuesta, html } = await pedir('/demo-spa');
  assert.equal(etiqueta(html, /<title>(.*?)<\/title>/), 'Sereno Spa · Reserva tu cita');
  assert.match(etiqueta(html, /name="description" content="(.*?)"/), /^Masajes, faciales/);
  assert.equal(etiqueta(html, /property="og:image" content="(.*?)"/), 'https://app.balamlogic.com/og/demo-spa.png');
  assert.equal(etiqueta(html, /property="og:url" content="(.*?)"/), 'https://app.balamlogic.com/demo-spa');
  assert.equal(etiqueta(html, /rel="canonical" href="(.*?)"/), 'https://app.balamlogic.com/demo-spa');
  assert.equal((html.match(/<title>/g) || []).length, 1, 'un solo título');
  assert.equal((html.match(/property="og:title"/g) || []).length, 1, 'un solo og:title');
  assert.equal(respuesta.headers.get('content-security-policy'), SEGURIDAD['content-security-policy'], 'se conserva el CSP');
  assert.equal(respuesta.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(html.includes('<div id="root">'), 'la app sigue ahí');
  assert.ok(!html.includes('noindex'));
});

const datosGoogle = html => {
  const m = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html);
  return m ? JSON.parse(m[1]) : null;
};

await prueba('portada del negocio: datos para Google (tipo, teléfono, dirección, redes)', async () => {
  const { html } = await pedir('/spa-real');
  const dato = datosGoogle(html);
  assert.ok(dato, 'hay JSON-LD');
  assert.equal(dato['@type'], 'DaySpa');
  assert.equal(dato.name, 'Sereno Spa');
  assert.equal(dato.url, 'https://app.balamlogic.com/spa-real');
  assert.equal(dato.image, 'https://app.balamlogic.com/og/spa-real.png');
  assert.equal(dato.telephone, '55 1234 5678');
  assert.equal(dato.address.streetAddress, 'Calle Hidalgo 12, Naucalpan, Estado de México');
  assert.equal(dato.address.addressCountry, 'MX');
  assert.deepEqual(dato.sameAs, ['https://instagram.com/serenospa'], 'solo perfiles https; la página principal de la red, los vacíos y javascript: no entran');
  assert.equal(dato.hasMap, 'https://maps.google.com/?q=sereno');
});

await prueba('datos para Google: solo en la portada y sin campos vacíos', async () => {
  assert.equal(datosGoogle((await pedir('/spa-real/booking')).html), null);
  assert.equal(datosGoogle((await pedir('/spa-real/about')).html), null);
  assert.ok(datosGoogle((await pedir('/spa-real/')).html), 'con diagonal al final también');
  const tours = datosGoogle((await pedir('/tours-x')).html);
  assert.equal(tours['@type'], 'TravelAgency');
  for (const campo of ['telephone', 'address', 'sameAs', 'hasMap', 'description']) assert.ok(!(campo in tours), `sin ${campo}`);
  assert.equal(datosGoogle((await pedir('/raro')).html)['@type'], 'LocalBusiness', 'giro desconocido usa el genérico');
});

await prueba('las demos no mandan datos a Google (sus direcciones son de ejemplo)', async () => {
  assert.ok(esDemo('demo-spa') && !esDemo('spa-real'));
  assert.equal(datosGoogle((await pedir('/demo-spa')).html), null);
  assert.equal(datosGoogle((await pedir('/demo-spa-basica')).html), null);
});

await prueba('datos para Google: un nombre con </script> no puede romper la página', async () => {
  NEGOCIOS.malo = { slug: 'malo', name: 'X</script><script>alert(1)</script>', category: 'otro', plan: 'completa', tagline: '</script>' };
  const { html } = await pedir('/malo');
  assert.ok(!html.includes('<script>alert(1)'), 'no se coló un script');
  assert.equal(datosGoogle(html).name, 'X</script><script>alert(1)</script>', 'el nombre sale completo al leer el JSON');
  delete NEGOCIOS.malo;
});

await prueba('plan básica y tours cambian el texto del título', async () => {
  assert.equal(etiqueta((await pedir('/demo-spa-basica')).html, /<title>(.*?)<\/title>/), 'Sereno Spa · Servicios y contacto');
  const tours = (await pedir('/tours-x/booking')).html;
  assert.equal(etiqueta(tours, /<title>(.*?)<\/title>/), 'México a través de una lente · Reserva tu tour');
  assert.match(etiqueta(tours, /name="description" content="(.*?)"/), /^Elige tu servicio/, 'sin tagline usa la descripción general');
  assert.equal(etiqueta(tours, /property="og:image" content="(.*?)"/), 'https://app.balamlogic.com/og/default.png', 'sin imagen propia usa la general');
});

await prueba('subpáginas conservan el negocio; admin y cuenta no se indexan', async () => {
  const reservar = (await pedir('/demo-spa/booking')).html;
  assert.equal(etiqueta(reservar, /<title>(.*?)<\/title>/), 'Sereno Spa · Reserva tu cita');
  assert.ok(!reservar.includes('noindex'));
  for (const ruta of ['/demo-spa/admin/login', '/demo-spa/admin/dashboard', '/demo-spa/success', '/demo-spa/mis-reservas']) {
    assert.ok((await pedir(ruta)).html.includes('content="noindex, nofollow"'), ruta);
  }
});

await prueba('texto raro del negocio no rompe el HTML', async () => {
  const { html } = await pedir('/raro');
  assert.ok(!html.includes('<b>&</b>'));
  assert.ok(html.includes('Café &quot;Ñandú&quot; &lt;b&gt;&amp;&lt;/b&gt; Co'));
  assert.ok(etiqueta(html, /name="description" content="(.*?)"/).length <= 160 + 10);
});

await prueba('negocio que no existe, portada y archivos: sin cambios', async () => {
  const fantasma = await pedir('/no-existe');
  assert.equal(fantasma.html, INDEX);
  assert.equal((await pedir('/')).html, INDEX);
  assert.equal((await pedir('/restablecer')).html, INDEX);
  const js = await pedir('/assets/app.js');
  assert.equal(js.html, 'console.log(1)');
  assert.equal((await pedir('/demo-spa/logo.png')).html, INDEX, 'rutas con punto no se tocan');
});

await prueba('solo GET se modifica', async () => {
  const { html } = await pedir('/demo-spa', { method: 'HEAD' }).catch(() => ({ html: INDEX }));
  assert.ok(!html.includes('Sereno Spa'));
});

await prueba('si Supabase falla, la página sale normal', async () => {
  supabaseCaido = true;
  const { respuesta, html } = await pedir('/demo-spa');
  supabaseCaido = false;
  assert.equal(respuesta.status, 200);
  assert.equal(html, INDEX);
});

await prueba('#39 R2.3 — /conectar-ia no se puede meter en otra página, no manda su dirección y no sale en Google', async () => {
  const { respuesta, html } = await pedir('/conectar-ia?authorization_id=abc');
  assert.equal(html, INDEX);
  const csp = respuesta.headers.get('content-security-policy');
  assert.equal(csp, "default-src 'self'; base-uri 'self'; frame-ancestors 'none'");
  assert.equal(respuesta.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(respuesta.headers.get('x-frame-options'), 'DENY');
  assert.match(respuesta.headers.get('x-robots-tag'), /noindex/);
  assert.equal(respuesta.headers.get('x-content-type-options'), 'nosniff', 'conserva los demás');
  for (const ruta of ['/conectar%2Dia', '/Conectar-IA', '//conectar-ia/', '/c%6Fnectar-ia']) {
    assert.match((await pedir(ruta)).respuesta.headers.get('content-security-policy'), /frame-ancestors 'none'/, ruta);
  }
  assert.equal((await pedir('/%E0%A4%A')).respuesta.status, 200, 'una dirección mal escrita no truena');
  assert.match((await pedir('/demo-spa')).respuesta.headers.get('content-security-policy'), /balamlogic\.com/, 'las demás páginas quedan igual');
});

await prueba('ayudas de texto', () => {
  assert.equal(escapar(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  assert.equal(recortar('hola   mundo', 50), 'hola mundo');
  assert.ok(recortar('palabra '.repeat(40), 60).endsWith('…'));
  assert.ok(recortar('palabra '.repeat(40), 60).length <= 60);
  assert.equal(tituloDe({ name: 'A', plan: 'completa', category: 'spa' }), 'A · Reserva tu cita');
  assert.equal(tituloDe({ name: 'A', plan: 'completa', category: 'estudio' }), 'A · Reserva tu clase');
});

console.log(`\n${hechas} pruebas pasaron${process.exitCode ? ', hubo fallas' : ''}`);
