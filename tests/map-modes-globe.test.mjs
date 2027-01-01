import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAP_MODES,
  isMapMode,
  resolveMapModeLayers,
  resolveMapModeCamera,
  resolveMapLayerToggles,
  resolveLayerCamera,
  VESSEL_COVERAGE_VIEW,
  planProjectionTransition,
  GLOBE_ENTRY_MAX_ZOOM,
} from '../lib/map/map-modes.mjs';

const fullScreen = readFileSync(new URL('../components/FullScreenMapCanvas.tsx', import.meta.url), 'utf8');
const mapLibre = readFileSync(new URL('../components/MapLibreCanvas.tsx', import.meta.url), 'utf8');

test('one map, three modes: events are always the base layer', () => {
  assert.deepEqual([...MAP_MODES], ['events', 'aircraft', 'vessels']);
  for (const mode of MAP_MODES) {
    assert.equal(resolveMapModeLayers(mode).showEvents, true, mode);
  }
  assert.deepEqual(
    { ...resolveMapModeLayers('events') },
    { mode: 'events', showEvents: true, showAircraft: false, showVessels: false },
  );
});

test('traffic overlays are exclusive to their mode on the same map', () => {
  const aircraft = resolveMapModeLayers('aircraft');
  assert.equal(aircraft.showAircraft, true);
  assert.equal(aircraft.showVessels, false);
  const vessels = resolveMapModeLayers('vessels');
  assert.equal(vessels.showVessels, true);
  assert.equal(vessels.showAircraft, false);
});

test('unknown modes fall back to events instead of enabling a feed', () => {
  for (const bad of [undefined, null, '', 'ships', 42]) {
    assert.equal(isMapMode(bad), false);
    assert.equal(resolveMapModeLayers(bad).mode, 'events');
    assert.equal(resolveMapModeLayers(bad).showAircraft, false);
    assert.equal(resolveMapModeLayers(bad).showVessels, false);
  }
});

test('ships mode frames the Baltic AIS coverage, other modes keep the camera', () => {
  const fallback = { center: [36, 31], zoom: 5 };
  // Vessels only exist in Finnish/Baltic waters; without framing them the
  // mode would look empty from any other region.
  assert.equal(resolveMapModeCamera('vessels', fallback), VESSEL_COVERAGE_VIEW);
  const [lng, lat] = VESSEL_COVERAGE_VIEW.center;
  assert.ok(lng >= 9 && lng <= 33 && lat >= 53.5 && lat <= 70);
  assert.equal(resolveMapModeCamera('events', fallback), fallback);
  assert.equal(resolveMapModeCamera('aircraft', fallback), fallback);
  assert.equal(resolveMapModeCamera('unknown', fallback), fallback);
  assert.match(fullScreen, /resolveLayerCamera\(trafficLayers/);
  assert.match(fullScreen, /center=\{mapLayerCamera\.center/);
});

test('globe entry eases out to a globe-readable zoom, flat keeps the camera', () => {
  const toGlobe = planProjectionTransition({ current: 'mercator', next: 'globe', currentZoom: 6 });
  assert.equal(toGlobe.changed, true);
  assert.equal(toGlobe.targetZoom, GLOBE_ENTRY_MAX_ZOOM);
  assert.equal(toGlobe.animate, true);
  assert.ok(toGlobe.fadeMs > 0 && toGlobe.cameraDurationMs > 0);

  const alreadyWide = planProjectionTransition({ current: 'mercator', next: 'globe', currentZoom: 1.5 });
  assert.equal(alreadyWide.targetZoom, 1.5);

  const toFlat = planProjectionTransition({ current: 'globe', next: 'mercator', currentZoom: 1.8 });
  assert.equal(toFlat.targetZoom, 1.8);
});

test('reduced motion makes the projection switch instant', () => {
  const plan = planProjectionTransition({
    current: 'mercator', next: 'globe', reducedMotion: true, currentZoom: 6,
  });
  assert.equal(plan.changed, true);
  assert.equal(plan.animate, false);
  assert.equal(plan.fadeMs, 0);
  assert.equal(plan.cameraDurationMs, 0);
  assert.equal(plan.targetZoom, GLOBE_ENTRY_MAX_ZOOM);
});

test('no-op and invalid projection requests change nothing', () => {
  assert.equal(planProjectionTransition({ current: 'globe', next: 'globe' }).changed, false);
  assert.equal(planProjectionTransition({ current: 'mercator', next: 'sphere' }).changed, false);
  assert.equal(planProjectionTransition().changed, false);
});

test('layer toggles are independent on one map, not exclusive modes', () => {
  // Ka asked for one map where events/aircraft/vessels are layers that
  // can all be on at once, replacing the exclusive mode switcher.
  assert.deepEqual(
    { ...resolveMapLayerToggles({ aircraft: true, vessels: true }) },
    { showEvents: true, showAircraft: true, showVessels: true },
  );
  assert.deepEqual(
    { ...resolveMapLayerToggles({}) },
    { showEvents: true, showAircraft: false, showVessels: false },
  );
  assert.equal(resolveMapLayerToggles({ events: false }).showEvents, false);
  // A traffic feed is never enabled by a truthy non-boolean accident.
  assert.equal(resolveMapLayerToggles({ aircraft: 'yes' }).showAircraft, false);
  const fallback = { center: [36, 31], zoom: 5 };
  assert.equal(resolveLayerCamera({ vessels: true }, fallback), VESSEL_COVERAGE_VIEW);
  assert.equal(resolveLayerCamera({ aircraft: true }, fallback), fallback);
  assert.equal(resolveLayerCamera({}, fallback), fallback);

  assert.match(fullScreen, /aria-label=\{locale === 'ar' \? 'طبقات الخريطة' : 'Map layers'\}/);
  assert.match(fullScreen, /toggleTrafficLayer\('aircraft'\)/);
  assert.match(fullScreen, /toggleTrafficLayer\('vessels'\)/);
  assert.match(fullScreen, /aria-pressed=\{aircraftLayerEnabled\}/);
  assert.match(fullScreen, /aria-pressed=\{vesselLayerEnabled\}/);
  assert.match(fullScreen, /aria-pressed=\{displayLayers\.live_events\}/);
  assert.doesNotMatch(fullScreen, /selectMapMode|mapMode ===/);
  // Exactly one vector map instance serves every layer combination.
  assert.equal(fullScreen.match(/<MapLibreCanvas/g)?.length, 1);
  // Switching a traffic layer on re-enables the vector map instead of
  // opening another map.
  assert.match(fullScreen, /if \(next\[layer\]\) setMapLibreEnabled\(true\)/);
  // Honest coverage labels and attribution survive the redesign.
  assert.match(fullScreen, /Live · Ships · Baltic AIS/);
  assert.match(fullScreen, /Digitraffic · CC BY 4\.0/);
  assert.match(fullScreen, /ADS-B\.lol · ODbL/);
});

test('globe switch is smooth, reduced-motion aware and phone-capped', () => {
  assert.match(mapLibre, /planProjectionTransition\(/);
  assert.match(mapLibre, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  assert.match(mapLibre, /projectionTransitioning \? 0\.35 : 1/);
  assert.match(mapLibre, /pixelRatio: Math\.min\(window\.devicePixelRatio \|\| 1, 2\)/);
  // Segmented flat/globe control with pressed state on both options.
  assert.match(mapLibre, /aria-pressed=\{projectionMode === 'mercator'\}/);
  assert.match(mapLibre, /aria-pressed=\{projectionMode === 'globe'\}/);
  assert.match(mapLibre, /selectProjection\('globe'\)/);
  assert.match(mapLibre, /selectProjection\('mercator'\)/);
  // Events/aircraft/vessel indicators share the one GeoJSON source, so
  // they ride onto the globe without a second data path.
  assert.match(mapLibre, /id: 'fp-aircraft-symbols'/);
  assert.match(mapLibre, /id: 'fp-vessel-symbols'/);
  assert.match(mapLibre, /map\.addSource\('fp-map-points'/);
});
