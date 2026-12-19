// Pruebas de los flujos de GitHub Actions (.github/workflows). Spec: .kiro/specs/token-release-please/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// npm test corre desde la raíz del repo
const FLUJOS = path.resolve('.github', 'workflows');
const leer = (archivo: string): string => fs.readFileSync(path.join(FLUJOS, archivo), 'utf8');

test('R1.1, R2.3 — release-please abre sus PRs con el secreto RELEASE_PLEASE_TOKEN, sin respaldo y fallando a la vista', () => {
  const flujo = leer('release-please.yml');
  assert.match(flujo, /^\s+token: \$\{\{ secrets\.RELEASE_PLEASE_TOKEN \}\}\s*$/m);
  // Sin "|| github.token": si el secreto falta o venció, el flujo debe fallar a la vista (R2.3)
  assert.doesNotMatch(flujo, /RELEASE_PLEASE_TOKEN\s*\|\|/);
  assert.doesNotMatch(flujo, /continue-on-error:\s*true/);
  // El token automático de GitHub ya no hace falta: solo lectura, por si algún día se usara sin querer
  assert.doesNotMatch(flujo, /^\s+(contents|pull-requests|issues): write\s*$/m);
});

test('R2.1 — ningún flujo trae un token escrito', () => {
  for (const archivo of fs.readdirSync(FLUJOS)) {
    const flujo = leer(archivo);
    assert.doesNotMatch(flujo, /\b(ghp_|gho_|ghs_|ghu_|ghr_|github_pat_)[A-Za-z0-9_]{10,}/, `${archivo} trae un token`);
  }
});

test('R2.4 — release-please toma el token del ambiente versiones (solo main)', () => {
  const flujo = leer('release-please.yml');
  assert.match(flujo, /^\s+environment: versiones\s*$/m);
});

// Alertas de dependencias. Spec: .kiro/specs/30-react-router/
const leerJsonc = (archivo: string): Record<string, unknown> =>
  JSON.parse(fs.readFileSync(path.resolve(archivo), 'utf8').replace(/^\s*\/\/.*$/gm, ''));

test('R1.1 — las dependencias de la app se revisan con audit-ci.jsonc y fallan con alertas altas o críticas', () => {
  const flujo = leer('revisar.yml');
  // El paso de verdad corre (no está comentado) y, si falla, el check falla
  assert.match(flujo, /^\s+run: npx --yes audit-ci@\S+ --config \.\/audit-ci\.jsonc$/m);
  assert.doesNotMatch(flujo, /continue-on-error:\s*true/);
  const config = leerJsonc('audit-ci.jsonc');
  assert.equal(config.high, true); // "high" incluye las críticas
  assert.equal(config['skip-dev'], true);
});

test('R1.2 — las herramientas de construcción fallan con alertas críticas, sin excepciones', () => {
  assert.match(leer('revisar.yml'), /^\s+run: npx --yes audit-ci@\S+ --config \.\/audit-ci-herramientas\.jsonc$/m);
  // Nada más: ni allowlist ni skip-dev, que dejarían fuera alertas
  assert.deepEqual(leerJsonc('audit-ci-herramientas.jsonc'), {
    $schema: 'https://github.com/IBM/audit-ci/raw/main/docs/schema.json',
    critical: true,
  });
});

test('R1.3 — ningún flujo usa audit-ci sin versión exacta', () => {
  const usos = fs.readdirSync(FLUJOS).flatMap(archivo => leer(archivo).match(/audit-ci(@\S*)? --/g) ?? []);
  assert.equal(usos.length, 2);
  for (const uso of usos) assert.match(uso, /^audit-ci@\d+\.\d+\.\d+ --$/);
});

test('R3.1 — las únicas excepciones son las dos de xlsx, con fecha de vencimiento', () => {
  const lista = leerJsonc('audit-ci.jsonc').allowlist as Record<string, { expiry?: string }>[];
  assert.deepEqual(lista.flatMap(e => Object.keys(e)).sort(), ['GHSA-4r6h-8v6p-xvw6', 'GHSA-5pgg-2g8v-p4x9']);
  for (const excepcion of lista) for (const { expiry } of Object.values(excepcion)) assert.equal(expiry, '31 January 2027 23:59');
});
