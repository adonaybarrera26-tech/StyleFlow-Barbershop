// Pruebas de los flujos de GitHub Actions (.github/workflows). Spec: .kiro/specs/token-release-please/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// npm test corre desde la raíz del repo
const FLUJOS = path.resolve('.github', 'workflows');
const leer = (archivo: string): string => fs.readFileSync(path.join(FLUJOS, archivo), 'utf8');

test('R1.1 — release-please abre sus PRs con el secreto RELEASE_PLEASE_TOKEN, sin token de respaldo', () => {
  const flujo = leer('release-please.yml');
  assert.match(flujo, /^\s+token: \$\{\{ secrets\.RELEASE_PLEASE_TOKEN \}\}\s*$/m);
  // Sin "|| github.token": si el secreto falta o venció, el flujo debe fallar a la vista (R2.3)
  assert.doesNotMatch(flujo, /RELEASE_PLEASE_TOKEN\s*\|\|/);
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
