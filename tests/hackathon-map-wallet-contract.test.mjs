import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('map: pinch and one-finger pan work everywhere, expand button exists', () => {
  const src = read('components/MapLibreCanvas.tsx');
  // Cooperative gestures blocked one-finger pan behind an overlay and
  // fought pinch on Ka's phone; they are off in every mode now.
  assert.match(src, /cooperativeGestures: false/);
  assert.doesNotMatch(src, /cooperativeGestures: true/);
  assert.doesNotMatch(src, /cooperativeGestures\?\.enable\(\)/);
  assert.match(src, /touchZoomRotate\?\.enable\(\)/);
  assert.match(src, /Expand map|توسيع الخريطة/);
  // Expand goes through the shared hook: Fullscreen API + CSS fallback.
  assert.match(src, /useMapExpand/);
  assert.match(read('lib/map/use-map-expand.ts'), /requestFullscreen/);
  assert.match(read('lib/map/use-map-expand.ts'), /pseudo/);
});

test('map: mobile inspector bottom sheet and collapsible HUD', () => {
  assert.match(read('components/FullScreenMapCanvas.tsx'), /map-mobile-inspector-sheet/);
  assert.match(read('components/MapSignalHud.tsx'), /aria-expanded=\{open\}/);
  assert.match(read('app/globals.css'), /\.fp-map-touch \{ min-height: 44px/);
});

test('wallet: focus refresh is throttled', () => {
  const wallet = read('components/WalletCenter.tsx');
  assert.match(wallet, /now - lastFocusRefreshAt < 60_000/);
});

