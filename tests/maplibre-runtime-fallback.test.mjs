import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const runtime = await readFile(new URL('../public/maplibre-runtime.js', import.meta.url), 'utf8');
const map = await readFile(new URL('../components/MapLibreCanvas.tsx', import.meta.url), 'utf8');

test('MapLibre runtime loads the vendored build first, then pinned CDNs', () => {
  assert.match(runtime, /"\/vendor\/maplibre-gl-6\.20\.0\.mjs"/);
  assert.match(runtime, /https:\/\/unpkg\.com\/maplibre-gl@6\.20\.0\/dist\/maplibre-gl\.mjs/);
  assert.match(runtime, /https:\/\/cdn\.jsdelivr\.net\/npm\/maplibre-gl@6\.20\.0\/dist\/maplibre-gl\.mjs/);
  assert.match(runtime, /importWithTimeout\(url, 6_500\)/);
  assert.match(runtime, /window\.__foresightMapLibre = await loadMapLibreRuntime\(\)/);
});

test('MapLibre stylesheet loads vendored first, then retries CDNs', () => {
  assert.match(map, /'\/vendor\/maplibre-gl-6\.20\.0\.css'/);
  assert.match(map, /https:\/\/unpkg\.com\/maplibre-gl@6\.20\.0\/dist\/maplibre-gl\.css/);
  assert.match(map, /https:\/\/cdn\.jsdelivr\.net\/npm\/maplibre-gl@6\.20\.0\/dist\/maplibre-gl\.css/);
  assert.match(map, /addEventListener\('error',[\s\S]*?maplibreCssFallback/);
});

test('tile failure retries the local-first style boundedly instead of a remote style swap', () => {
  // Phase 29d: the style is inline/local, so there is no remote style to
  // stall; missing enhancement tiles trigger a bounded re-apply of the
  // same local style while continents/points stay visible.
  assert.match(map, /style: buildBasemapStyle\(localeRef\.current\)/);
  assert.match(map, /scheduleTileRetry/);
  assert.match(map, /map\.setStyle\(buildBasemapStyle\(localeRef\.current\)\)/);
  assert.match(map, /nextTileRetryDelayMs/);
  assert.match(map, /if \(startupTimeout !== null\) window\.clearTimeout\(startupTimeout\);[\s\S]*?startupTimeout = window\.setTimeout/);
  assert.match(map, /if \(tileRetryTimeout !== null\) window\.clearTimeout\(tileRetryTimeout\)/);
});
