import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const map = await readFile(new URL('../components/MapLibreCanvas.tsx', import.meta.url), 'utf8');

test('vector map becomes ready when its style is initialized instead of waiting for every tile', () => {
  assert.match(map, /map\.on\('style\.load',\s*\(\)\s*=>\s*\{/);
  assert.doesNotMatch(map, /map\.on\('load',\s*\(\)\s*=>/);
  assert.match(map, /setStatus\('ready'\)/);
});

test('individual tile and source errors remain partial warnings instead of disabling vector mode', () => {
  const match = map.match(/map\.on\('error',\s*\(event\)\s*=>\s*\{([\s\S]*?)\n        \}\);/);
  assert.ok(match, 'MapLibre error listener should be present');
  // Phase 29d: only tile/source errors warn (glyph 404s made the warning
  // permanent); the warning state comes from the tile-health machine and
  // clears on tile success/idle.
  assert.match(match[1], /classifyMapError\(event\) !== 'tile'/);
  assert.match(match[1], /setTileWarning\(tileHealth\.warning\)/);
  assert.doesNotMatch(match[1], /onUseClassicRef|setStatus\('error'\)/);
});

test('a stalled style/runtime still falls back after a bounded startup timeout', () => {
  assert.match(map, /},\s*25_000\);/);
  assert.match(map, /if \(!disposed && !hasLoadedRef\.current\)/);
  assert.match(map, /onUseClassicRef\.current\(\)/);
  assert.match(map, /window\.clearTimeout\(startupTimeout\)/);
});

test('optional overlay setup failures preserve the already loaded vector basemap', () => {
  const start = map.indexOf("map.on('style.load'");
  const end = map.indexOf("      .catch(() =>", start);
  const styleHandler = map.slice(start, end);
  assert.match(styleHandler, /try\s*\{/);
  assert.match(styleHandler, /catch\s*\{/);
  assert.match(styleHandler, /setTileWarning\(true\)/);
  assert.match(styleHandler, /setCountryBoundaryStatus\('fallback'\)/);
  assert.match(styleHandler, /finally\s*\{/);
  assert.match(styleHandler, /setStatus\('ready'\)/);
});

test('runtime loading is shared across React remounts and a failed promise can be retried', () => {
  assert.match(map, /__foresightMapLibrePromise\?: Promise<MapLibreRuntime>/);
  assert.match(map, /if \(window\.__foresightMapLibrePromise\) return window\.__foresightMapLibrePromise/);
  assert.match(map, /delete window\.__foresightMapLibrePromise/);
  assert.match(map, /document\.querySelector\('script\[data-maplibre-runtime\]'\)\?\.remove\(\)/);
});

test('startup timeout is cleaned up when the map unmounts', () => {
  assert.match(map, /if \(startupTimeout !== null\) window\.clearTimeout\(startupTimeout\)/);
});
