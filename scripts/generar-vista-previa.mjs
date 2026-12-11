// Genera las imágenes de vista previa (1200x630) que salen al compartir el enlace de un negocio.
// Cada una usa los mismos colores, letra y logo que la app (services/themes.ts) y se guarda en
// public/og/<slug>.png. También hace public/og/default.png (la imagen general).
//
//   node scripts/generar-vista-previa.mjs                      todos los negocios (los lee de Supabase)
//   node scripts/generar-vista-previa.mjs --solo demo-spa,x    solo esos
//   node scripts/generar-vista-previa.mjs --negocios lista.json  usa un archivo en vez de Supabase
//
// Necesita Playwright (con Chromium) y esbuild instalados; no son parte de la app, solo de esta herramienta.
// Cuando se da de alta un negocio nuevo (o cambia su nombre, logo o color), se corre esto con su slug
// y se sube la imagen nueva en public/og/.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { build } = require('esbuild');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const valor = nombre => (args.includes(nombre) ? args[args.indexOf(nombre) + 1] : null);
const solo = valor('--solo') ? valor('--solo').split(',') : null;

const SUPABASE_URL = 'https://hiyxtvjgcycltbmusfem.supabase.co';
const SUPABASE_KEY = 'sb_publishable_CCzzeqXSqsGYiy9VZuanHA_yn62TZqY';

// ---- 1. Los temas de la app (se compila services/themes.ts a un archivo temporal) ----
const temp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'og-'));
await build({
  entryPoints: [path.join(raiz, 'services/themes.ts')],
  outfile: path.join(temp, 'themes.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  define: { 'import.meta.env.BASE_URL': '"/"' },
  // Los íconos no hacen falta para calcular colores
  plugins: [{
    name: 'sin-iconos',
    setup(b) {
      b.onResolve({ filter: /^lucide-react$/ }, () => ({ path: 'lucide', namespace: 'sin-iconos' }));
      b.onLoad({ filter: /.*/, namespace: 'sin-iconos' }, () => ({ contents: 'module.exports = new Proxy({}, { get: () => null });', loader: 'js' }));
    },
  }],
  logLevel: 'error',
});
const { computeTheme } = await import(pathToFileURL(path.join(temp, 'themes.mjs')).href);

// ---- 2. Los negocios ----
async function leerNegocios() {
  const archivo = valor('--negocios');
  if (archivo) return JSON.parse(fs.readFileSync(archivo, 'utf8'));
  const r = await fetch(`${SUPABASE_URL}/rest/v1/businesses?select=slug,name,category,theme,brand_color,logo_url,plan&order=created_at`, {
    headers: { apikey: SUPABASE_KEY },
  });
  if (!r.ok) throw new Error(`Supabase respondió ${r.status}`);
  return (await r.json()).map(n => ({ ...n, brandColor: n.brand_color, logoUrl: n.logo_url }));
}

// ---- 3. La tarjeta ----
const DISPLAY_DISPONIBLES = {
  "'Cinzel', Georgia, serif": "'Cardo', Georgia, serif",
  "'Josefin Sans', system-ui, sans-serif": "'Montserrat', system-ui, sans-serif", // la más parecida entre las que hay instaladas
};
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iniciales = nombre => nombre.split(/\s+/).filter(p => /^[\p{L}\d]/u.test(p) && p.length > 2).slice(0, 2).map(p => p[0].toUpperCase()).join('') || nombre[0].toUpperCase();

function logoComoDatos(logoUrl) {
  if (!logoUrl || /^https?:/i.test(logoUrl)) return null; // los logos con enlace externo no se descargan aquí
  const archivo = path.join(raiz, 'public', logoUrl.replace(/^\/+/, ''));
  if (!fs.existsSync(archivo)) return null;
  const tipo = { '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' }[path.extname(archivo).toLowerCase()];
  return tipo ? `data:${tipo};base64,${fs.readFileSync(archivo).toString('base64')}` : null;
}

function tarjeta(negocio, esGeneral) {
  const { preset, vars } = computeTheme({ theme: negocio.theme, category: negocio.category, brandColor: negocio.brandColor });
  const display = DISPLAY_DISPONIBLES[preset.fonts.display] || preset.fonts.display;
  const nombre = esGeneral ? 'Reserva tu cita en línea' : negocio.name;
  const etiqueta = esGeneral ? '' : negocio.plan === 'basica' ? 'Servicios y contacto' : negocio.category === 'tours' ? 'Reserva tu tour' : 'Reserva tu cita';
  const sub = esGeneral ? 'Elige tu servicio, tu fecha y tu hora desde el celular.' : `app.balamlogic.com/${negocio.slug}`;
  const largo = nombre.length;
  const tamano = largo <= 14 ? 112 : largo <= 22 ? 92 : 76;
  const logo = esGeneral ? null : logoComoDatos(negocio.logoUrl);
  const circulo = esGeneral
    ? ''
    : `<div class="circulo">${logo ? `<img src="${logo}" alt="" />` : `<span>${esc(iniciales(negocio.name))}</span>`}</div>`;
  const variables = Object.entries(vars).filter(([k]) => /^--(slate|accent|ink|on-accent|font-display)/.test(k)).map(([k, v]) => `${k}:${v}`).join(';');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    :root{${variables}}
    *{box-sizing:border-box;margin:0}
    body{width:1200px;height:630px;background:rgb(var(--slate-950));color:rgb(var(--ink));font-family:'Inter',system-ui,sans-serif;display:flex;align-items:center;overflow:hidden;position:relative}
    .marco{position:absolute;inset:22px;border:2px solid rgb(var(--accent-500) / .55);border-radius:6px}
    .circulo{flex:none;width:330px;height:330px;margin-left:96px;border-radius:50%;background:rgb(var(--slate-900));border:8px solid rgb(var(--accent-500));display:flex;align-items:center;justify-content:center;overflow:hidden}
    .circulo img{width:100%;height:100%;object-fit:cover}
    .circulo span{font-family:${display};font-size:150px;line-height:1;color:rgb(var(--accent-400))}
    .texto{flex:1;padding:0 90px 0 ${esGeneral ? '110px' : '70px'}}
    .etiqueta{display:inline-block;padding:12px 26px;border-radius:999px;background:rgb(var(--accent-500));color:rgb(var(--on-accent));font-weight:600;font-size:28px;letter-spacing:.02em;margin-bottom:30px}
    h1{font-family:${display};font-weight:${preset.headingWeight};font-size:${tamano}px;line-height:${preset.headingLeading > 1 ? preset.headingLeading : 1.02};color:rgb(var(--ink));${preset.caps ? 'text-transform:uppercase;' : ''}}
    p{margin-top:34px;font-size:30px;color:rgb(var(--slate-400))}
  </style></head><body><div class="marco"></div>${circulo}
  <div class="texto">${etiqueta ? `<div class="etiqueta">${esc(etiqueta)}</div>` : ''}<h1>${esc(nombre)}</h1><p>${esc(sub)}</p></div></body></html>`;
}

// ---- 4. Fotos ----
const negocios = await leerNegocios();
const lista = [{ slug: 'default', name: 'Reserva tu cita en línea', category: 'barberia', theme: '', brandColor: '', logoUrl: '', plan: 'completa', general: true },
  ...negocios].filter(n => !solo || solo.includes(n.slug));
if (!lista.length) throw new Error('No hay negocios para generar');

const salida = path.join(raiz, 'public/og');
fs.mkdirSync(salida, { recursive: true });
const navegador = await chromium.launch();
const pagina = await navegador.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const n of lista) {
  await pagina.setContent(tarjeta(n, n.general), { waitUntil: 'load' });
  await pagina.evaluate(() => document.fonts.ready);
  const archivo = path.join(salida, `${n.slug}.png`);
  await pagina.screenshot({ path: archivo });
  console.log(`${n.slug}.png  ${Math.round(fs.statSync(archivo).size / 1024)} KB`);
}
await navegador.close();
fs.rmSync(temp, { recursive: true, force: true });
