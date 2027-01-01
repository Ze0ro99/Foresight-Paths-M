import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyTileEvent,
  BASEMAP_COLORS,
  BASEMAP_LABEL_FONT,
  buildBasemapStyle,
  buildLocalAfricaGeoJson,
  buildLocalLandGeoJson,
  classifyMapError,
  createTileHealth,
  nextTileRetryDelayMs,
  svgPathToPolygonRings,
  TILE_RETRY_LIMIT,
} from '../lib/map/basemap-style.mjs';
import { clusterClassicPins, localizePlaceLabel } from '../lib/map/classic-pin-clusters.mjs';
import { trafficCountSuffix, trafficZeroNote } from '../lib/map/traffic-status.mjs';

const mapLibre = readFileSync(new URL('../components/MapLibreCanvas.tsx', import.meta.url), 'utf8');
const fullScreen = readFileSync(new URL('../components/FullScreenMapCanvas.tsx', import.meta.url), 'utf8');
const aircraftRoute = readFileSync(new URL('../app/api/map/aircraft/route.ts', import.meta.url), 'utf8');

function luminance(hex) {
  const value = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

test('basemap is local-first: visible ocean and land with zero network', () => {
  const style = buildBasemapStyle('ar');
  assert.equal(style.version, 8);
  // Ocean and land must be clearly distinguishable on a phone, unlike
  // the old rgb(12,12,12) background vs rgb(27,27,29) water.
  assert.ok(Math.abs(luminance(BASEMAP_COLORS.land) - luminance(BASEMAP_COLORS.ocean)) > 0.05);
  assert.ok(luminance(BASEMAP_COLORS.land) > 0.15, 'land must not be near-black');
  const ids = style.layers.map((layer) => layer.id);
  assert.ok(ids.indexOf('fp-ocean-background') < ids.indexOf('fp-local-land-fill'));
  assert.ok(ids.indexOf('fp-local-land-fill') < ids.indexOf('fp-tiles-water'));
  // Local sources carry real geometry inline (no fetch needed).
  assert.equal(style.sources['fp-local-land'].type, 'geojson');
  assert.ok(style.sources['fp-local-land'].data.features.length >= 9);
  assert.ok(style.sources['fp-local-africa'].data.features.length >= 50);
  // Enhancement tiles stay free + attributed.
  assert.equal(style.sources.openmaptiles.type, 'vector');
  assert.match(style.sources.openmaptiles.attribution, /OpenFreeMap/);
  assert.match(style.sources.openmaptiles.attribution, /OpenStreetMap/);
  assert.match(style.sources.openmaptiles.attribution, /Natural Earth/);
});

test('local land geometry covers every continent incl. Africa and Madagascar', () => {
  const land = buildLocalLandGeoJson();
  const ids = land.features.map((feature) => feature.properties.id);
  for (const id of ['north-america', 'south-america', 'europe', 'africa', 'asia', 'australia']) {
    assert.ok(ids.includes(id), id);
  }
  for (const feature of land.features) {
    const polygons = feature.geometry.type === 'Polygon'
      ? [feature.geometry.coordinates]
      : feature.geometry.coordinates;
    for (const polygon of polygons) {
      const ring = polygon[0];
      assert.deepEqual(ring[0], ring[ring.length - 1], 'ring closed');
      for (const [lng, lat] of ring) {
        assert.ok(lng >= -180 && lng <= 180 && lat >= -85 && lat <= 85);
      }
    }
  }
  assert.ok(buildLocalAfricaGeoJson().features.length >= 50);
  assert.equal(svgPathToPolygonRings('M 0 0 L 1200 0 L 1200 580 Z')[0].length, 4);
});

test('labels use a fontstack the tile host serves, Arabic names when Arabic UI', () => {
  assert.equal(BASEMAP_LABEL_FONT, 'Noto Sans Regular');
  assert.doesNotMatch(mapLibre, /Open Sans Bold/);
  const ar = buildBasemapStyle('ar');
  const country = ar.layers.find((layer) => layer.id === 'fp-tiles-country-labels');
  assert.deepEqual(country.layout['text-font'], ['Noto Sans Regular']);
  assert.match(JSON.stringify(country.layout['text-field']), /name:ar/);
  const en = buildBasemapStyle('en');
  assert.doesNotMatch(
    JSON.stringify(en.layers.find((layer) => layer.id === 'fp-tiles-country-labels').layout['text-field']),
    /name:ar/,
  );
});

test('simulated tile failure: warning shows, bounded retry, clears on recovery', () => {
  let health = createTileHealth();
  // Slow 4G: nothing arrived yet -> retry becomes due, warning off
  // (local map is already visible; no alarm while merely slow).
  assert.equal(health.warning, false);
  assert.ok(nextTileRetryDelayMs(health, 0) > 0);
  assert.equal(nextTileRetryDelayMs(health, 60_000), 0);
  // Tiles failing -> honest warning.
  health = applyTileEvent(health, { type: 'tile-error' }, 1_000);
  assert.equal(health.warning, true);
  // Bounded retries: never more than the limit.
  for (let i = 0; i < TILE_RETRY_LIMIT; i += 1) {
    assert.notEqual(nextTileRetryDelayMs(health, 10_000_000), null);
    health = applyTileEvent(health, { type: 'retry' });
  }
  assert.equal(nextTileRetryDelayMs(health, 10_000_000), null);
  // Recovery clears the warning immediately (never permanent).
  health = applyTileEvent(health, { type: 'tile-success' }, 2_000);
  assert.equal(health.warning, false);
  assert.equal(nextTileRetryDelayMs(health, 10_000_000), null, 'no retry after success');
  // A later error warns again; idle after success clears it.
  health = applyTileEvent(health, { type: 'tile-error' }, 3_000);
  assert.equal(health.warning, true);
  health = applyTileEvent(health, { type: 'idle' }, 4_000);
  assert.equal(health.warning, false);
});

test('glyph/sprite errors never raise the tile warning', () => {
  assert.equal(classifyMapError({ error: new Error('Failed to load glyphs') }), 'glyph');
  assert.equal(classifyMapError({ error: new Error('sprite 404') }), 'glyph');
  assert.equal(classifyMapError({ sourceId: 'openmaptiles', tile: {} }), 'tile');
  assert.match(mapLibre, /classifyMapError\(event\) !== 'tile'/);
  assert.match(mapLibre, /map\.on\('sourcedata'/);
  assert.match(mapLibre, /map\.on\('idle'/);
});

test('data points install from the inline style, not after remote tiles', () => {
  assert.match(mapLibre, /style: buildBasemapStyle\(localeRef\.current\)/);
  assert.doesNotMatch(mapLibre, /tiles\.openfreemap\.org\/styles\/dark/);
  assert.doesNotMatch(mapLibre, /demotiles\.maplibre\.org\/style\.json/);
  // Overlay install is idempotent across tile-retry style reapplications.
  assert.match(mapLibre, /map\.getSource\('fp-map-points'\)/);
  // Vessels/aircraft become individual points at Baltic zoom.
  assert.match(mapLibre, /clusterMaxZoom: 4/);
});

test('traffic counts distinguish loading, unavailable, stale and true zero', () => {
  assert.equal(trafficCountSuffix('loading', 0, 'ar'), ' (…)');
  assert.match(trafficCountSuffix('unavailable', 0, 'ar'), /غير متاح/);
  assert.match(trafficCountSuffix('stale', 0, 'ar'), /قديمة/);
  assert.equal(trafficCountSuffix('live', 0, 'ar'), ' (0)');
  assert.equal(trafficCountSuffix('live', 573, 'ar'), ' (573)');
  assert.match(trafficZeroNote('aircraft', 'live', 0, 'ar'), /لا طائرات مرصودة/);
  assert.equal(trafficZeroNote('aircraft', 'loading', 0, 'ar'), null);
  assert.equal(trafficZeroNote('vessel', 'live', 573, 'ar'), null);
  assert.match(fullScreen, /trafficCountSuffix\(aircraftStatus/);
  assert.match(fullScreen, /trafficZeroNote\('vessel'/);
});

test('fresh-but-empty aircraft sample tries the fallback before reporting zero', () => {
  assert.match(aircraftRoute, /primary\.feed\.freshness !== 'stale' && primary\.feed\.count > 0/);
  assert.match(aircraftRoute, /fallback\.feed\.count > 0/);
  assert.match(aircraftRoute, /Genuine zero/);
});

test('classic pins cluster into small dots, label only when selected, Arabic names', () => {
  const pins = [
    { trueX: 640, trueY: 280 }, { trueX: 650, trueY: 286 }, { trueX: 646, trueY: 292 },
    { trueX: 200, trueY: 120 },
  ];
  const clusters = clusterClassicPins(pins, 1200);
  assert.equal(clusters.length, 2);
  assert.equal(clusters.find((cluster) => cluster.pins.length === 3).pins.length, 3);
  assert.equal(localizePlaceLabel('Central African Republic', 'ar'), 'جمهورية أفريقيا الوسطى');
  assert.equal(localizePlaceLabel('Central African Republic', 'en'), 'Central African Republic');
  assert.match(fullScreen, /clusterClassicPins\(positionedPins, viewBox\.w\)/);
  assert.match(fullScreen, /data-testid="classic-pin-cluster"/);
  assert.match(fullScreen, /\{active && <span className="min-w-0 truncate">\{pin\.label\}<\/span>\}/);
  assert.doesNotMatch(fullScreen, /maxWidth: 'min\(46vw, 220px\)'/);
});
