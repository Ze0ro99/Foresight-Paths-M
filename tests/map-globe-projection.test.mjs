import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const map = await readFile(new URL('../components/MapLibreCanvas.tsx', import.meta.url), 'utf8');

test('globe projection is opt-in and preserves the existing Mercator default', () => {
  assert.match(map, /useState<'mercator' \| 'globe'>\('mercator'\)/);
  assert.match(map, /map\.setProjection\?\.\(\{ type: nextProjection \}\)/);
});

test('projection control is accessible, localized and discoverable before the map is ready', () => {
  assert.match(map, /aria-pressed=\{projectionMode === 'globe'\}/);
  assert.match(map, /aria-pressed=\{projectionMode === 'mercator'\}/);
  assert.match(map, /aria-label=\{projectionCopy\.flatAriaLabel\}/);
  assert.match(map, /aria-label=\{projectionCopy\.globeAriaLabel\}/);
  assert.match(map, /PROJECTION_COPY: Record<AppLocale/);
  assert.match(map, /withLocaleTreeFallback/);
  for (const locale of ['ar', 'en', 'fr', 'id', 'vi']) {
    assert.match(map, new RegExp('^\\s*' + locale + ': \\{', 'm'));
  }
  // Rendered immediately (dimmed via data-map-status until ready) so the
  // phone bottom control row never pops in; early taps warn honestly.
  assert.match(map, /data-map-status=\{status\}/);
  assert.doesNotMatch(map, /\{status === 'ready' && \(\s*<div\s*role="group"/);
});

test('projection failures keep the existing projection and surface a recoverable notice', () => {
  assert.match(map, /catch \{\s*setProjectionWarning\(true\);\s*\}/);
  assert.match(map, /The requested map projection is unavailable/);
});
