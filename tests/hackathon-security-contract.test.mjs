import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('security: CSP pins CDN to the exact MapLibre version path', () => {
  const mw = read('middleware.ts');
  assert.match(mw, /unpkg\.com\/maplibre-gl@6\.20\.0\//);
  assert.doesNotMatch(mw, /https:\/\/unpkg\.com https/);
});

test('ci: lockfile is never rewritten and SoloHost validator is pinned', () => {
  const ci = read('.github/workflows/ci.yml');
  assert.doesNotMatch(ci, /npm install --package-lock-only/);
  assert.match(ci, /pi-node\/solohost\/[0-9a-f]{40}\//);
});

