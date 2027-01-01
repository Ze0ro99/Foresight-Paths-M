import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const map = readFileSync(new URL('../components/MapLibreCanvas.tsx', import.meta.url), 'utf8');
const workspace = readFileSync(new URL('../components/FullScreenMapCanvas.tsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');

test('MapLibre offers one labelled expand control with a CSS fallback', () => {
  // The tiny unlabelled MapLibre FullscreenControl duplicated the expand
  // button and silently did nothing where element fullscreen is refused
  // (Pi Browser / iPhone Safari), so it was removed.
  assert.doesNotMatch(map, /addControl\(new runtime\.FullscreenControl/);
  assert.match(map, /data-testid="map-expand-toggle"/);
  assert.match(map, /useMapExpand/);
  assert.match(map, /fp-maplibre-fullscreen-root/);
  assert.match(styles, /\.fp-map-expanded/);
});

test('MapLibre remeasures after map container and fullscreen changes', () => {
  assert.match(map, /new ResizeObserver\(handleMapResize\)/);
  assert.match(map, /resizeObserver\.observe\(containerRef\.current\)/);
  assert.match(map, /map\.resize\(\)/);
  assert.match(map, /fullscreenchange/);
});

test('map viewport uses dynamic mobile viewport units with a legacy fallback', () => {
  assert.match(workspace, /fp-map-viewport/);
  assert.match(styles, /height: calc\(100vh - 3\.5rem\)/);
  assert.match(styles, /height: calc\(100dvh - 3\.5rem\)/);
});

test('classic fallback zoom controls are not hidden on small screens', () => {
  assert.match(workspace, /className="flex items-center gap-1 rounded border border/);
  assert.doesNotMatch(workspace, /className="hidden md:flex items-center gap-1 rounded border/);
});

test('map controls meet mobile touch target and safe-area spacing requirements', () => {
  assert.match(styles, /min-width: 44px/);
  assert.match(styles, /min-height: 44px/);
  assert.match(styles, /safe-area-inset-top/);
});
