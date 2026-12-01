// TEMPORAL: abre la app construida con el CSP nuevo y junta todo lo que el navegador bloquee.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const dir = path.resolve('../nuevo/dist');
const headers = {};
for (const line of fs.readFileSync(path.join(dir, '_headers'), 'utf8').split('\n')) {
  const m = /^\s{2,}([A-Za-z-]+):\s*(.+)$/.exec(line);
  if (m) headers[m[1]] = m[2].trim();
}
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let file = path.join(dir, decodeURIComponent(url.pathname));
  if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dir, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', ...headers });
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(4101, r));

const lines = [];
const log = t => { lines.push(t); console.log(t); };
log(`CSP en uso: ${headers['Content-Security-Policy']}`);

// 1) Buscar eval / new Function en lo construido
const assets = path.join(dir, 'assets');
for (const f of fs.readdirSync(assets).filter(n => n.endsWith('.js'))) {
  const code = fs.readFileSync(path.join(assets, f), 'utf8');
  const hits = [...code.matchAll(/new Function\(|[^.\w]eval\(|setTimeout\(["'`]|setInterval\(["'`]/g)];
  log(`${f} (${Math.round(code.length / 1024)} KB): ${hits.length} usos de eval/new Function`);
  for (const h of hits.slice(0, 6)) log(`    ...${code.slice(Math.max(0, h.index - 70), h.index + 90).replace(/\s+/g, ' ')}...`);
}

// 2) Abrir páginas con el CSP puesto
const browser = await chromium.launch();
const PAGES = ['/', '/demo-barberia', '/demo-barberia/booking', '/demo-spa/booking', '/mexico-a-traves-de-una-lente', '/mexico-a-traves-de-una-lente/booking', '/demo-pole/about', '/demo-barberia/mis-reservas', '/demo-barberia/admin/login', '/demo-la-surda-basica'];
for (const url of PAGES) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const violaciones = [];
  const errores = [];
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective} -> ${e.blockedURI}`));
  });
  page.on('console', m => { if (m.type() === 'error') errores.push(m.text().slice(0, 200)); });
  page.on('pageerror', e => errores.push(`JS ${String(e).slice(0, 200)}`));
  await page.goto(`http://localhost:4101${url}`, { waitUntil: 'networkidle', timeout: 45000 }).catch(e => errores.push(`goto ${e.message.slice(0, 100)}`));
  await page.waitForTimeout(2500);
  const info = await page.evaluate(() => ({ csp: window.__csp, turnstile: typeof window.turnstile, raiz: document.getElementById('root')?.children.length || 0, iframes: [...document.querySelectorAll('iframe')].map(i => i.src.slice(0, 60)) }));
  log(`${url}: app=${info.raiz > 0 ? 'abre' : 'VACIA'} turnstile=${info.turnstile} iframes=${info.iframes.length} bloqueos=${info.csp.length} errores=${errores.length}`);
  for (const v of info.csp) log(`    BLOQUEO ${v}`);
  for (const e of errores.slice(0, 5)) log(`    ERROR ${e}`);
  await ctx.close();
}

// 3) Comprobar que el CSP de verdad bloquea (si no bloquea nada, la prueba no vale)
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective)); });
  await page.goto('http://localhost:4101/demo-barberia', { waitUntil: 'load' });
  await page.addScriptTag({ content: 'window.__inline = true' }).catch(() => {});
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => ({ csp: window.__csp, inline: !!window.__inline }));
  log(`CONTROL script en línea: se ejecutó=${r.inline} bloqueos=${JSON.stringify(r.csp)}  (debe ser false y con bloqueo)`);

  // 3b) Turnstile como lo carga la app (script con ?render=explicit y el widget en un div)
  const turnstile = await page.evaluate(async () => {
    window.__csp.length = 0;
    const errores = [];
    window.addEventListener('error', e => errores.push(String(e.message).slice(0, 120)));
    await new Promise((ok, fallo) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true; s.defer = true; s.onload = ok; s.onerror = () => fallo(new Error('no cargo'));
      document.head.appendChild(s);
    }).catch(e => errores.push(e.message));
    if (!window.turnstile) return { cargo: false, errores, csp: window.__csp };
    const caja = document.createElement('div');
    document.body.appendChild(caja);
    window.turnstile.render(caja, { sitekey: '0x4AAAAAAGbXadbFRXxn1oOi', size: 'normal', callback: () => {}, 'error-callback': () => true });
    await new Promise(r => setTimeout(r, 6000));
    return { cargo: true, iframes: [...document.querySelectorAll('iframe')].map(i => i.src.slice(0, 70)), errores, csp: window.__csp };
  });
  log(`TURNSTILE bajo el CSP nuevo: ${JSON.stringify(turnstile)}`);

  // 4) Ventana de impresión como la que arma la app: document.write con <style>, sin <script>
  const resultado = await page.evaluate(async () => {
    const w = window.open('', '_blank');
    if (!w) return 'popup bloqueado';
    w.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>t</title><style>b{color:rgb(255,0,0)}</style></head><body><b id="x">hola</b></body></html>');
    w.document.close();
    let llamado = false;
    w.print = () => { llamado = true; };
    await new Promise(r => setTimeout(r, 400));
    w.focus(); w.print();
    const color = getComputedStyle(w.document.getElementById('x')).color;
    const csp = w.__cspw || [];
    w.close();
    return `estilo propio=${color} print llamado=${llamado}`;
  });
  log(`VENTANA DE IMPRESIÓN: ${resultado}`);
  await ctx.close();
}
await browser.close();
server.close();
console.log(`::notice title=Verificacion CSP::${lines.join('\n').replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A')}`);
