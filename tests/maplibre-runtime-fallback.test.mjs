import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const runtime = await readFile(new URL('../public/maplibre-runtime.js', import.meta.url), 'utf8');
const map = await readFile(new URL('../components/MapLibreCanvas.tsx', import.meta.url), 'utf8');

test('MapLibre runtime retries through a second pinned CDN when the primary host is slow or unavailable', () => {
  assert.match(runtime, /https:\/\/unpkg\.com\/maplibre-gl@6\.20\.0\/dist\/maplibre-gl\.mjs/);
  assert.match(runtime, /https:\/\/cdn\.jsdelivr\.net\/npm\/maplibre-gl@6\.20\.0\/dist\/maplibre-gl\.mjs/);
  assert.match(runtime, /importWithTimeout\(url, 6_500\)/);
  assert.match(runtime, /window\.__foresightMapLibre = await loadMapLibreRuntime\(\)/);
});

test('MapLibre stylesheet retries from jsDelivr after an unpkg load error', () => {
  assert.match(map, /https:\/\/unpkg\.com\/maplibre-gl@6\.20\.0\/dist\/maplibre-gl\.css/);
  assert.match(map, /https:\/\/cdn\.jsdelivr\.net\/npm\/maplibre-gl@6\.20\.0\/dist\/maplibre-gl\.css/);
  assert.match(map, /addEventListener\('error',[\s\S]*?maplibreCssFallback/);
});

test('a stalled OpenFreeMap style switches to a public MapLibre vector style before the classic fallback', () => {
  assert.match(map, /FALLBACK_VECTOR_STYLE_URL = 'https:\/\/demotiles\.maplibre\.org\/style\.json'/);
  assert.match(map, /styleFallbackTimeout = window\.setTimeout/);
  assert.match(map, /map\.setStyle\(FALLBACK_VECTOR_STYLE_URL\)/);
  assert.match(map, /\}, 8_000\);/);
  assert.match(map, /if \(startupTimeout !== null\) window\.clearTimeout\(startupTimeout\);[\s\S]*?startupTimeout = window\.setTimeout/);
  assert.match(map, /if \(styleFallbackTimeout !== null\) window\.clearTimeout\(styleFallbackTimeout\)/);
});
