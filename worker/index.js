// Vista previa de enlaces y SEO por negocio.
//
// Cuando alguien comparte app.balamlogic.com/<negocio> en WhatsApp, Instagram o Facebook, esas apps NO
// ejecutan la página: solo leen las etiquetas del HTML. Como la app es una sola página para todos los
// negocios, todos se veían igual ("Reserva tu cita"). Este Worker se pone delante de la página, busca el
// negocio de la dirección en Supabase y cambia el título, la descripción y la imagen por los suyos.
// Google también lee estas etiquetas.
//
// Si algo falla (Supabase tarda, el negocio no existe, un error), se entrega la página tal cual,
// sin cambios: el Worker nunca debe dejar la app sin abrir.
//
// Imágenes: public/og/<slug>.png (se hacen con scripts/generar-vista-previa.mjs).

const SUPABASE_URL = 'https://hiyxtvjgcycltbmusfem.supabase.co';
// Llave pública (publishable): la misma que ya viaja en la app (constants.ts). La protegen las reglas de la base.
const SUPABASE_KEY = 'sb_publishable_CCzzeqXSqsGYiy9VZuanHA_yn62TZqY';

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const RESERVADOS = new Set(['restablecer', 'assets', 'demos', 'og', 'conectar-ia']);
const MARCAS = /<!--vista-previa-->[\s\S]*?<!--\/vista-previa-->/;
const TIEMPO_MAXIMO_MS = 2000;

export const escapar = texto =>
  String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// Corta en una palabra completa, sin pasarse del largo
export const recortar = (texto, largo) => {
  const limpio = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (limpio.length <= largo) return limpio;
  const corte = limpio.slice(0, largo - 1);
  return corte.slice(0, Math.max(corte.lastIndexOf(' '), largo - 25)).replace(/[\s,.;:·-]+$/, '') + '…';
};

export const tituloDe = negocio => {
  const nombre = recortar(negocio.name, 50);
  if (negocio.plan === 'basica') return `${nombre} · Servicios y contacto`;
  if (negocio.category === 'tours') return `${nombre} · Reserva tu tour`;
  // Los estudios de pole, yoga o baile apartan "clases", no "citas" (igual que en la app: services/words.ts)
  if (negocio.category === 'estudio') return `${nombre} · Reserva tu clase`;
  return `${nombre} · Reserva tu cita`;
};

export const descripcionDe = negocio =>
  recortar(negocio.tagline, 155) || 'Elige tu servicio, tu fecha y tu hora desde el celular.';

// Tipo de negocio para Google (schema.org). Si el giro no está aquí, se usa el genérico "LocalBusiness".
const TIPOS = {
  barberia: 'HairSalon',
  spa: 'DaySpa',
  estetica: 'BeautySalon',
  salon: 'BeautySalon',
  dentista: 'Dentist',
  nutriologo: 'HealthAndBeautyBusiness',
  medico: 'Physician',
  estudio: 'SportsActivityLocation',
  tatuajes: 'TattooParlor',
  tours: 'TravelAgency',
};

const esEnlace = texto => /^https?:\/\/[^\s"<>]+$/i.test(String(texto ?? '').trim());
// Un perfil de red social de verdad (instagram.com/negocio), no solo la página principal (instagram.com)
const esPerfil = texto => esEnlace(texto) && /^https?:\/\/[^/]+\/[^/?#]+/i.test(String(texto).trim());

// Los negocios de demostración (demo-...) tienen direcciones y redes de ejemplo: no se le dicen a Google
export const esDemo = slug => String(slug).startsWith('demo-');

// Datos del negocio para Google (dirección, teléfono, redes), con lo que el negocio ya muestra en su página.
// Se escribe como JSON; el "<" se cambia por \u003c para que ningún texto pueda cerrar la etiqueta <script>.
export const datosEstructurados = ({ negocio, origen, ruta, imagen }) => {
  const dato = {
    '@context': 'https://schema.org',
    '@type': TIPOS[negocio.category] || 'LocalBusiness',
    name: negocio.name,
    url: origen + ruta.replace(/\/+$/, ''),
    image: imagen,
  };
  const descripcion = recortar(negocio.tagline, 200);
  if (descripcion) dato.description = descripcion;
  const telefono = recortar(negocio.display_phone, 30);
  if (telefono) dato.telephone = telefono;
  const direccion = recortar(negocio.address, 200);
  if (direccion) dato.address = { '@type': 'PostalAddress', streetAddress: direccion, addressCountry: 'MX' };
  const redes = [negocio.instagram_url, negocio.facebook_url, negocio.tiktok_url].filter(esPerfil).map(e => e.trim());
  if (redes.length) dato.sameAs = redes;
  if (esEnlace(negocio.maps_url)) dato.hasMap = negocio.maps_url.trim();
  return JSON.stringify(dato).replace(/</g, '\\u003c');
};

// Las páginas de administración y de cuenta del cliente no deben salir en Google
const privada = ruta => /^\/[^/]+\/(admin|success|mis-reservas)(\/|$)/.test(ruta);

export const etiquetas = ({ negocio, origen, ruta, imagen }) => {
  const titulo = escapar(tituloDe(negocio));
  const descripcion = escapar(descripcionDe(negocio));
  const direccion = escapar(origen + ruta.replace(/\/+$/, ''));
  const foto = escapar(imagen);
  const lineas = [
    `<title>${titulo}</title>`,
    `<meta name="description" content="${descripcion}" />`,
    `<link rel="canonical" href="${direccion}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${escapar(negocio.name)}" />`,
    `<meta property="og:locale" content="es_MX" />`,
    `<meta property="og:title" content="${titulo}" />`,
    `<meta property="og:description" content="${descripcion}" />`,
    `<meta property="og:url" content="${direccion}" />`,
    `<meta property="og:image" content="${foto}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapar(negocio.name)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${titulo}" />`,
    `<meta name="twitter:description" content="${descripcion}" />`,
    `<meta name="twitter:image" content="${foto}" />`,
  ];
  if (privada(ruta)) lineas.push('<meta name="robots" content="noindex, nofollow" />');
  // Solo en la portada de un negocio real (no en reservar, acerca de, etc. ni en las demos)
  if (!esDemo(negocio.slug) && ruta.replace(/\/+$/, '') === `/${negocio.slug}`) {
    lineas.push(`<script type="application/ld+json">${datosEstructurados({ negocio, origen, ruta, imagen })}</script>`);
  }
  return `<!--vista-previa-->\n    ${lineas.join('\n    ')}\n    <!--/vista-previa-->`;
};

// Busca el negocio en Supabase (la lectura es pública). Regresa null si no existe o si tarda de más.
async function buscarNegocio(slug) {
  const direccion =
    `${SUPABASE_URL}/rest/v1/businesses?slug=eq.${encodeURIComponent(slug)}` +
    `&select=slug,name,category,tagline,plan,address,display_phone,maps_url,instagram_url,facebook_url,tiktok_url&limit=1`;
  const respuesta = await fetch(direccion, {
    headers: { apikey: SUPABASE_KEY, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
    // Cloudflare guarda la respuesta 5 minutos: así no se le pregunta a Supabase en cada visita
    cf: { cacheTtl: 300, cacheEverything: true },
  });
  if (!respuesta.ok) return null;
  const filas = await respuesta.json();
  return Array.isArray(filas) && filas[0] && filas[0].name ? filas[0] : null;
}

// La imagen del negocio si existe; si no, la general
async function imagenDe(slug, origen, assets) {
  const propia = `${origen}/og/${slug}.png`;
  const respuesta = await assets.fetch(new Request(propia, { method: 'HEAD' }));
  const tipo = respuesta.headers.get('content-type') || '';
  // Si el archivo no existe, la página devuelve index.html (es una app de una sola página): eso no es imagen
  return tipo.startsWith('image/') ? propia : `${origen}/og/default.png`;
}

// Primer tramo de la dirección como lo lee la app: sin barras de más y decodificado ("/conectar%2Dia" es "/conectar-ia")
const primerTramo = ruta => {
  const tramo = ruta.split('/').find(Boolean) || '';
  try {
    return decodeURIComponent(tramo).toLowerCase();
  } catch {
    return tramo.toLowerCase();
  }
};

const protegerPantallaIA = respuesta => {
  const encabezados = new Headers(respuesta.headers);
  const csp = encabezados.get('content-security-policy') || '';
  const partes = csp.split(';').map(p => p.trim()).filter(p => p && !/^frame-ancestors\b/i.test(p));
  encabezados.set('content-security-policy', [...partes, "frame-ancestors 'none'"].join('; '));
  encabezados.set('x-frame-options', 'DENY');
  encabezados.set('referrer-policy', 'no-referrer');
  encabezados.set('x-robots-tag', 'noindex, nofollow');
  encabezados.set('cache-control', 'no-store');
  return new Response(respuesta.body, { status: respuesta.status, statusText: respuesta.statusText, headers: encabezados });
};

async function atender(request, env) {
  const url = new URL(request.url);
  const partes = url.pathname.split('/');
  const slug = (partes[1] || '').toLowerCase();

  // Autorizar a la IA de una dueña: ahí se escribe la contraseña. Nadie puede mostrarla dentro de otra página (ni
  // balamlogic.com), la dirección (trae el número de autorización) no se manda a otros sitios y no sale en Google.
  if (primerTramo(url.pathname) === 'conectar-ia') return protegerPantallaIA(await env.ASSETS.fetch(request));

  // Solo cambiamos páginas de un negocio: ni archivos (.js, .png...), ni la portada, ni rutas reservadas
  const esPaginaDeNegocio =
    request.method === 'GET' &&
    SLUG.test(slug) &&
    !RESERVADOS.has(slug) &&
    !/\.[a-z0-9]+$/i.test(url.pathname);
  if (!esPaginaDeNegocio) return env.ASSETS.fetch(request);

  const respuesta = await env.ASSETS.fetch(request);
  const tipo = respuesta.headers.get('content-type') || '';
  if (!tipo.includes('text/html')) return respuesta;

  const negocio = await buscarNegocio(slug).catch(() => null);
  if (!negocio) return respuesta;

  const html = await respuesta.text();
  if (!MARCAS.test(html)) return new Response(html, { status: respuesta.status, headers: respuesta.headers });

  const imagen = await imagenDe(slug, url.origin, env.ASSETS).catch(() => `${url.origin}/og/default.png`);
  const nuevo = html.replace(MARCAS, () => etiquetas({ negocio, origen: url.origin, ruta: url.pathname, imagen }));

  // Se conservan los encabezados de seguridad (CSP, etc.) que Cloudflare agrega a la página
  const encabezados = new Headers(respuesta.headers);
  encabezados.delete('content-length');
  encabezados.delete('etag');
  return new Response(nuevo, {
    status: respuesta.status,
    statusText: respuesta.statusText,
    headers: encabezados,
  });
}

export default {
  async fetch(request, env) {
    try {
      return await atender(request, env);
    } catch (error) {
      // Cualquier falla: la página sale normal
      return env.ASSETS.fetch(request);
    }
  },
};
