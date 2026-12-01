// TEMPORAL: compara la app vieja (Tailwind desde el CDN) contra la nueva (Tailwind compilado).
// Abre las mismas páginas en las dos, les toma captura y cuenta cuántos pixeles cambian.
// También aplica el CSP de public/_headers y junta los errores que mande el navegador.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain'
};

function serve(dir, port) {
  const headers = {};
  try {
    const raw = fs.readFileSync(path.join(dir, '_headers'), 'utf8').split('\n');
    for (const line of raw) {
      const m = /^\s{2,}([A-Za-z-]+):\s*(.+)$/.exec(line);
      if (m) headers[m[1]] = m[2].trim();
    }
  } catch {}
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let file = path.join(dir, decodeURIComponent(url.pathname));
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dir, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', ...headers });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(port, () => r({ server, csp: headers['Content-Security-Policy'] || '(sin CSP)' })));
}

const SLUGS_ALL = ['demo-barberia', 'demo-spa', 'demo-dentista', 'demo-nutriologo', 'demo-pole', 'demo-tattoo', 'demo-la-surda-basica', 'mexico-a-traves-de-una-lente'];
const SLUGS = ['demo-la-surda-basica', 'demo-la-surda', 'demo-barberia'];
const PATHS = ['', '/booking'];
const pages = [];
for (const s of SLUGS) for (const p of PATHS) pages.push({ name: `${s}${p.replace('/', '-') || '-home'}`, url: `/${s}${p}`, vp: 'm' });
const VP = { m: { width: 390, height: 844 }, d: { width: 1280, height: 800 } };

const out = path.resolve('out');
fs.mkdirSync(out, { recursive: true });

const a = await serve(path.resolve('../viejo/dist'), 4101);
const b = await serve(path.resolve('../nuevo/dist'), 4102);
const browser = await chromium.launch();
const errors = { viejo: new Set(), nuevo: new Set() };

async function shoot(label, port, page) {
  const ctx = await browser.newContext({ viewport: VP[page.vp], reducedMotion: 'reduce', deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') errors[label].add(`${page.url}: ${m.text().slice(0, 220)}`); });
  p.on('pageerror', e => errors[label].add(`${page.url}: JS ${String(e).slice(0, 220)}`));
  await p.goto(`http://localhost:${port}${page.url}`, { waitUntil: 'networkidle', timeout: 45000 }).catch(e => errors[label].add(`${page.url}: goto ${e.message.slice(0, 120)}`));
  await p.waitForTimeout(1800);
  const file = path.join(out, `${page.name}-${label}.png`);
  await p.screenshot({ path: file, fullPage: true });
  const css = await p.evaluate(() => [...document.styleSheets].reduce((n, s) => { try { return n + s.cssRules.length; } catch { return n; } }, 0));
  await ctx.close();
  return { file, css };
}

const rows = [];
for (const page of pages) {
  const old = await shoot('viejo', 4101, page);
  const neu = await shoot('nuevo', 4102, page);
  const A = PNG.sync.read(fs.readFileSync(old.file));
  const B = PNG.sync.read(fs.readFileSync(neu.file));
  if (A.width !== B.width || A.height !== B.height) {
    rows.push(`${page.name}: TAMAÑO DISTINTO viejo ${A.width}x${A.height} nuevo ${B.width}x${B.height}`);
    continue;
  }
  const diff = new PNG({ width: A.width, height: A.height });
  const n = pixelmatch(A.data, B.data, diff.data, A.width, A.height, { threshold: 0.1 });
  fs.writeFileSync(path.join(out, `${page.name}-diff.png`), PNG.sync.write(diff));
  const pct = (n / (A.width * A.height)) * 100;
  if (n > 0) {
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let y = 0; y < A.height; y++) for (let x = 0; x < A.width; x++) {
      const i = (y * A.width + x) * 4;
      if (diff.data[i] === 255 && diff.data[i + 1] === 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    rows.push(`   caja del cambio: x ${x0}-${x1}, y ${y0}-${y1}`);
    for (const [label, port] of [['viejo', 4101], ['nuevo', 4102]]) {
      const ctx = await browser.newContext({ viewport: VP[page.vp], reducedMotion: 'reduce' });
      const p = await ctx.newPage();
      await p.goto(`http://localhost:${port}${page.url}`, { waitUntil: 'networkidle' });
      await p.waitForTimeout(1500);
      const info = await p.evaluate(([cx, cy]) => {
        window.scrollTo(0, Math.max(0, cy - 300));
        const els = document.elementsFromPoint(cx, cy - window.scrollY).slice(0, 4);
        return els.map(e => { const c = getComputedStyle(e); return `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 80)} bg=${c.backgroundColor} color=${c.color} font=${c.fontFamily.slice(0, 30)} anim=${c.animationName} bgimg=${c.backgroundImage.slice(0, 60)}`; });
      }, [Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2)]);
      rows.push(`   [${label}] ${info.join(' || ')}`);
      await ctx.close();
    }
  }
  rows.push(`${page.name}: ${pct.toFixed(3)}% distinto (${n} px)${pct > 0.2 ? '  <-- REVISAR' : ''}`);
}

const dump = (set) => [...set].slice(0, 25).join('\n') || '(ninguno)';
const report = [
  'COMPARACION vieja (CDN) vs nueva (compilada)',
  `CSP vieja: ${a.csp.slice(0, 160)}...`,
  `CSP nueva: ${b.csp.slice(0, 160)}...`,
  '', ...rows,
  '', 'ERRORES DE CONSOLA vieja:', dump(errors.viejo),
  '', 'ERRORES DE CONSOLA nueva:', dump(errors.nuevo)
].join('\n');
fs.writeFileSync(path.join(out, 'reporte.txt'), report);
console.log(report);
// una sola anotación con todo el reporte, para leerla sin bajar archivos
console.log(`::notice title=Comparacion de estilos::${report.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A')}`);
await browser.close();
a.server.close(); b.server.close();
