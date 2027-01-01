import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mapCanvas = readFileSync(new URL('../components/FullScreenMapCanvas.tsx', import.meta.url), 'utf8');
const workspace = readFileSync(new URL('../components/ResearchWorkspace.tsx', import.meta.url), 'utf8');
const panels = readFileSync(new URL('../components/MapCommandPanels.tsx', import.meta.url), 'utf8');

test('map command surface places zone monitor and inspector around the live map', () => {
  assert.match(mapCanvas, /<MapCommandPanels\s+side="zone"/);
  assert.match(mapCanvas, /<MapCommandPanels\s+side="inspector"/);
  assert.match(mapCanvas, /data-testid="full-screen-map"/);
  assert.match(mapCanvas, /className="flex h-full min-h-0 min-w-0"/);
});

test('command panels receive the exact live source, workspace and selection state', () => {
  for (const prop of [
    'events={events}',
    'forecasts={forecasts}',
    'signals={globalSignals}',
    'sourceStatus={sourceStatus}',
    'selectedItem={selectedItem}',
    'onSelectItem={onSelectItem}',
  ]) assert.ok(mapCanvas.includes(prop), 'missing map panel binding: ' + prop);
  assert.match(workspace, /sourceStatus=\{senseSourceStatus\}/);
});

test('zone monitor reports observed counts and feed state rather than invented risk scores', () => {
  assert.match(panels, /signals\.length/);
  assert.match(panels, /events\.length/);
  assert.match(panels, /forecasts\.length/);
  assert.match(panels, /sourceStatus\?\.\[row\.statusKey\]/);
  assert.match(panels, /status === 'cached'/);
  assert.match(panels, /status === 'unavailable'/);
  assert.doesNotMatch(panels, /fear index|global fear score|risk score/i);
});

test('zone monitor includes EMSC and regional catalogues as auxiliary sources', () => {
  assert.match(panels, /id: 'EMSC_Seismic', statusKey: 'emsc'/);
  for (const key of ['geonet', 'ingv', 'bmkg', 'jma']) {
    assert.match(panels, new RegExp("statusKey: '" + key + "'"));
  }
  // Denominator counts only sources the feed actually reported status for,
  // instead of a stale hardcoded total.
  assert.match(panels, /sourceStatus\?\.\[row\.statusKey\] !== undefined/);
  assert.match(panels, /EMSC · auxiliary/);
  assert.match(panels, /EMSC · مصدر مساعد/);
});

test('selected signal inspector preserves source provenance and source-provided severity', () => {
  assert.match(panels, /selectedSignal\.source/);
  assert.match(panels, /selectedSignal\.severityLabel/);
  assert.match(panels, /selectedSignal\.lat\.toFixed/);
  assert.match(panels, /selectedSignal\.url/);
  assert.match(panels, /rel="noreferrer"/);
});

test('MapLibre intelligence overlay is bound to the active filtered feed and map selection', () => {
  assert.match(mapCanvas, /<MapSignalHud/);
  assert.match(mapCanvas, /signals={filteredSignals}/);
  assert.match(mapCanvas, /sourceStatus={sourceStatus}/);
  assert.match(mapCanvas, /onSelectItem={onSelectItem}/);
  const hud = readFileSync(new URL('../components/MapSignalHud.tsx', import.meta.url), 'utf8');
  assert.match(hud, /USGS/);
  assert.match(hud, /EMSC/);
  assert.match(hud, /NASA EONET/);
  assert.match(hud, /GDACS/);
  assert.match(hud, /kind: 'global_signal'/);
});

test('map intelligence HUD falls back to a valid published timestamp when occurrence time is malformed', () => {
  const hud = readFileSync(new URL('../components/MapSignalHud.tsx', import.meta.url), 'utf8');
  assert.match(hud, /Number\.isFinite\(Date\.parse\(occurredAtIso\)\)/);
  assert.match(hud, /Number\.isFinite\(Date\.parse\(signal\.publishedAtIso\)\)/);
  assert.match(hud, /timeLabel\(timestamp, locale\)/);
});

test('map intelligence HUD distinguishes stale, delayed and unavailable providers from cached or live feeds', () => {
  const hud = readFileSync(new URL('../components/MapSignalHud.tsx', import.meta.url), 'utf8');
  for (const status of ['stale', 'delayed', 'unavailable', 'error', 'failed']) {
    assert.ok(hud.includes("'" + status + "'"), 'missing provider status: ' + status);
  }
  assert.match(hud, /STALE/);
  assert.match(hud, /OFFLINE/);
  assert.match(hud, /قديم/);
  assert.match(hud, /غير متاح/);
});

test('forecast inspector explicitly marks model weights as uncalibrated heuristics', () => {
  assert.match(panels, /not a calibrated probability/);
  assert.match(panels, /استدلالي فقط · ليس احتمالًا معايرًا/);
  assert.match(panels, /heuristique uniquement · probabilité non calibrée/i);
});

test('command panels support all existing application locales and responsive desktop rails', () => {
  for (const locale of ['en:', 'ar:', 'fr:', 'id:', 'vi:']) assert.ok(panels.includes(locale));
  assert.match(panels, /hidden lg:flex/);
});


test('map exposes opt-in bounded aircraft traffic and regional Baltic AIS vessels', () => {
  assert.match(mapCanvas, /aircraftLayerEnabled/);
  assert.match(mapCanvas, /5 \* 60_000/);
  assert.match(mapCanvas, /aircraft=\{aircraftPoints\}/);
  assert.match(mapCanvas, /showAircraft=\{aircraftLayerEnabled\}/);
  assert.match(mapCanvas, /Ships · Baltic AIS/);
  const mapLibre = readFileSync(new URL('../components/MapLibreCanvas.tsx', import.meta.url), 'utf8');
  assert.match(mapLibre, /fp-aircraft-symbols/);
  assert.match(mapLibre, /text-rotate': \['get', 'heading'\]/);
  assert.match(mapLibre, /ADS-B\.lol · public feed/);
});


test('aircraft provider centre follows the region preset, not zoom-dependent map viewport', () => {
  assert.match(mapCanvas, /const aircraftFeedCenter = useMemo/);
  assert.match(mapCanvas, /\[regionView\]/);
  assert.match(mapCanvas, /lat: aircraftFeedCenter\[1\]/);
  assert.match(mapCanvas, /lon: aircraftFeedCenter\[0\]/);
  assert.doesNotMatch(mapCanvas, /\[aircraftLayerEnabled, mapLibreEnabled, mapLibreCenter\]/);
});
