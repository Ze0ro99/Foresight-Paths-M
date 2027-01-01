import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  clampClassicZoomMult,
  panClassicCenter,
  pinchZoomMult,
  pointerDistance,
  resolveClassicViewBox,
  CLASSIC_MAX_ZOOM_MULT,
} from '../lib/map/map-gestures.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const mapLibre = read('components/MapLibreCanvas.tsx');
const fullScreen = read('components/FullScreenMapCanvas.tsx');
const hud = read('components/MapSignalHud.tsx');
const geo = read('components/GeospatialEvidenceLayer.tsx');
const styles = read('app/globals.css');
const expandHook = read('lib/map/use-map-expand.ts');

test('classic pinch math zooms by finger-spread ratio and clamps', () => {
  assert.equal(pointerDistance({ x: 0, y: 0 }, { x: 30, y: 40 }), 50);
  assert.equal(pinchZoomMult({ startDistance: 100, currentDistance: 200, startZoomMult: 1 }), 2);
  assert.equal(pinchZoomMult({ startDistance: 100, currentDistance: 50, startZoomMult: 2 }), 1);
  assert.equal(
    pinchZoomMult({ startDistance: 100, currentDistance: 10000, startZoomMult: 1 }),
    CLASSIC_MAX_ZOOM_MULT,
  );
  // Degenerate spreads never jump the zoom.
  assert.equal(pinchZoomMult({ startDistance: 0, currentDistance: 200, startZoomMult: 1.5 }), 1.5);
  assert.equal(pinchZoomMult({ startDistance: 100, currentDistance: 0, startZoomMult: 1.5 }), 1.5);
  assert.equal(clampClassicZoomMult(Number.NaN), 1);
});

test('classic viewBox clamps panning inside the map', () => {
  const whole = resolveClassicViewBox({ centerX: 10, centerY: 10, scale: 1 });
  assert.deepEqual(
    { x: whole.x, y: whole.y, w: whole.w, h: whole.h },
    { x: 0, y: 0, w: 1200, h: 580 },
  );
  const zoomed = resolveClassicViewBox({ centerX: -500, centerY: 9999, scale: 4 });
  assert.equal(zoomed.w, 300);
  assert.equal(zoomed.x, 0);
  assert.equal(zoomed.y + zoomed.h, 580);
  const panned = panClassicCenter({
    centerX: 600, centerY: 290, deltaPxX: 39, deltaPxY: -20,
    viewBoxW: 390, viewBoxH: 200, clientWidth: 390, clientHeight: 200,
  });
  assert.equal(panned.centerX, 561);
  assert.equal(panned.centerY, 310);
});

test('vector map: pinch and one-finger pan are never gated', () => {
  assert.match(mapLibre, /cooperativeGestures: false/);
  assert.match(mapLibre, /map\.dragPan\?\.enable\(\)/);
  assert.match(mapLibre, /map\.touchZoomRotate\?\.enable\(\)/);
  assert.match(mapLibre, /touch-none/);
  // Local touch-action so a blocked MapLibre CDN stylesheet cannot turn
  // pinch into page zoom.
  assert.match(styles, /\.maplibregl-canvas[^{]*\{[^}]*touch-action: none/);
  assert.match(styles, /maplibregl-cooperative-gesture-screen/);
});

test('classic map: pointer pinch/pan handlers and no scroll trap', () => {
  assert.match(fullScreen, /classicPointerHandlers/);
  assert.match(fullScreen, /pinchZoomMult\(/);
  assert.match(fullScreen, /panClassicCenter\(/);
  assert.match(fullScreen, /touch-none overflow-hidden overscroll-contain/);
  assert.doesNotMatch(fullScreen, /overflow-x-auto overflow-y-hidden/);
});

test('expand works without the Fullscreen API (Pi Browser fallback)', () => {
  assert.match(expandHook, /requestFullscreen\(\{ navigationUI: 'hide' \}/);
  assert.match(expandHook, /webkitRequestFullscreen/);
  assert.match(expandHook, /setState\('pseudo'\)/);
  assert.match(expandHook, /fullscreenchange/);
  assert.match(expandHook, /Escape/);
  assert.match(styles, /\.fp-map-expanded \{[^}]*position: fixed/);
  assert.match(styles, /100dvh/);
  // Both map engines expose the same labelled toggle with a close state.
  assert.match(mapLibre, /data-testid="map-expand-toggle"/);
  assert.match(fullScreen, /data-testid="classic-map-expand-toggle"/);
  assert.match(mapLibre, /✕ إغلاق/);
  // The map resizes after expanding instead of keeping its old box.
  assert.match(mapLibre, /useMapExpand\(\(\) => \{\s*mapRef\.current\?\.resize\(\);/);
});

test('phone panels start folded so the map owns the screen', () => {
  // HUD is a small pill until opened on phones, and clears the zoom
  // controls instead of covering them.
  assert.match(hud, /top-\[10\.75rem\]/);
  assert.match(hud, /sm:right-14/);
  // Phase 24a measured the open HUD covering 48% of the phone map at
  // 50dvh/86vw; it is capped smaller and scrolls internally.
  assert.match(hud, /open\s*\?\s*'max-h-\[26dvh\] w-\[min\(74vw,280px\)\]/);
  assert.doesNotMatch(hud, /w-\[min\(52vw,292px\)\]/);
  // Legend is desktop-only; the bottom feed starts collapsed on phones.
  assert.match(mapLibre, /hidden max-w-\[min\(94%,720px\)\][^"]*sm:flex/);
  assert.match(fullScreen, /const \[feedOpen, setFeedOpen\] = useState\(false\)/);
  assert.match(fullScreen, /aria-expanded=\{feedOpen\}/);
  // Verify tool no longer sits on top of the MapLibre zoom buttons.
  assert.match(geo, /absolute left-3 top-3/);
  assert.doesNotMatch(geo, /absolute right-3 top-3/);
});

test('marker taps have phone tolerance and open a bottom sheet', () => {
  assert.match(mapLibre, /queryRenderedFeatures/);
  assert.match(mapLibre, /const tolerance = 24/);
  assert.match(mapLibre, /onInspectPointRef\.current\?\.\(/);
  assert.match(mapLibre, /matchMedia\('\(max-width: 767px\)'\)/);
  assert.match(fullScreen, /onInspectPoint=\{/);
  assert.match(fullScreen, /map-mobile-inspector-sheet/);
  // Sheet close and expand/projection controls meet the 44px target.
  assert.match(fullScreen, /min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-white\/15/);
  assert.match(mapLibre, /min-h-11 min-w-11 items-center justify-center gap-1\.5/);
});

test('runtime loader waits for the module global instead of racing it', () => {
  // The module script load event can fire before its top-level await
  // sets window.__foresightMapLibre; rejecting then dropped every first
  // phone load onto the classic map.
  assert.match(mapLibre, /foresight-maplibre-ready/);
  assert.match(mapLibre, /setInterval\(onReady, 100\)/);
  assert.doesNotMatch(mapLibre, /runtime loaded without exposing/);
  const runtime = read('public/maplibre-runtime.js');
  assert.match(runtime, /"\/vendor\/maplibre-gl-6\.20\.0\.mjs"/);
  assert.match(runtime, /dispatchEvent\(new Event\("foresight-maplibre-ready"\)\)/);
});

test('live pulse is animated, throttled and reduced-motion aware', () => {
  assert.match(mapLibre, /id: 'fp-map-points-pulse'/);
  assert.match(mapLibre, /prefers-reduced-motion: reduce/);
  assert.match(mapLibre, /document\.visibilityState !== 'visible'/);
  assert.match(mapLibre, /now - lastPaint < 33/);
  assert.match(mapLibre, /cancelAnimationFrame/);
});
