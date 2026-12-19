// Navegación con react-router 7. Spec: .kiro/specs/30-react-router/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const app = fs.readFileSync(path.resolve('App.tsx'), 'utf8');

test('R2.3 — los dos routers cambian de pantalla sin transición, para que el botón siga bloqueado hasta el ticket', () => {
  const routers = app.match(/<(BrowserRouter|HashRouter)\b[^]*?>\{children\}/g) ?? [];
  assert.equal(routers.length, 2);
  for (const router of routers) assert.match(router, /\buseTransitions=\{false\}/);
});

test('R3.1 — react-router instalado es 7.18.7 o más nuevo de la rama 7, sin la alerta GHSA-x8j4-g9rr-8j87', () => {
  const lock = JSON.parse(fs.readFileSync(path.resolve('package-lock.json'), 'utf8')) as { packages: Record<string, { version: string }> };
  for (const paquete of ['react-router', 'react-router-dom']) {
    const [mayor, menor, parche] = lock.packages[`node_modules/${paquete}`].version.split('.').map(Number);
    assert.equal(mayor, 7, paquete);
    assert.ok(menor > 18 || (menor === 18 && parche >= 7), paquete);
  }
});
