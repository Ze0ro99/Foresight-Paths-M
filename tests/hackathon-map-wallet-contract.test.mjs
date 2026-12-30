import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('map: fullscreen disables cooperative gestures, expand button exists', () => {
  const src = read('components/MapLibreCanvas.tsx');
  assert.match(src, /document\.fullscreenElement\) map\?\.cooperativeGestures\?\.disable\(\)/);
  assert.match(src, /cooperativeGestures\?\.enable\(\)/);
  assert.match(src, /Expand map|توسيع الخريطة/);
  assert.match(src, /requestFullscreen/);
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

