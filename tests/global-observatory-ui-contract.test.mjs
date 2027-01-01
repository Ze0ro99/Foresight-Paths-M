import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const map = readFileSync(new URL('../components/MapLibreCanvas.tsx', import.meta.url), 'utf8');
const boundaries = readFileSync(new URL('../lib/world-boundary-style.mjs', import.meta.url), 'utf8');
const classic = readFileSync(new URL('../components/FullScreenMapCanvas.tsx', import.meta.url), 'utf8');
const analytics = readFileSync(new URL('../components/ObservatoryAnalyticsPanel.tsx', import.meta.url), 'utf8');
const charts = readFileSync(new URL('../components/observatory/ObservatoryCharts.tsx', import.meta.url), 'utf8');
const workspace = readFileSync(new URL('../components/ResearchWorkspace.tsx', import.meta.url), 'utf8');

test('MapLibre overlays global admin-0, local admin and disputed boundaries over the vector basemap', () => {
  assert.match(map, /WORLD_BOUNDARY_LAYERS/);
  assert.match(map, /hasOpenMapTilesVectorSource\(activeStyle\)/);
  assert.match(boundaries, /fp-world-country-boundaries/);
  assert.match(boundaries, /fp-world-administrative-subdivisions/);
  assert.match(boundaries, /fp-world-disputed-boundaries/);
  assert.match(map, /countryBoundaryStatus/);
});

test('classic fallback labels African-only country borders honestly', () => {
  assert.match(classic, /Africa borders \(classic fallback\)/);
  assert.match(classic, /حدود أفريقيا \(الوضع الكلاسيكي\)/);
});

test('observatory dashboard wires activity, source and hazard charts to live snapshot inputs', () => {
  assert.match(analytics, /<ObservatoryCharts locale=\{locale\} events=\{events\} signals=\{globalSignals\} onSelectItem=\{onSelectItem\} \/>/);
  assert.match(charts, /buildObservatoryActivityBuckets/);
  assert.match(charts, /buildObservatorySourceMix/);
  assert.match(charts, /buildObservatoryCategoryMix/);
  assert.match(charts, /buildObservatoryDataQualitySummary/);
  assert.match(charts, /role="img"/);
});

test('chart labels include the full source families and all signal domains', () => {
  for (const label of ['GDACS', 'USGS', 'EMSC', 'NASA EONET', 'OSINT']) assert.ok(charts.includes(label));
  for (const label of ['seismic', 'natural_hazard', 'cyber_infra', 'maritime']) assert.ok(charts.includes(label));
});

test('global source coverage headline and counts include the EMSC feed health and deduplication summary', () => {
  // Phase 28a: the headline claims all live feeds only when every one of
  // the thirteen reported sources (EMSC included) is 'ok'.
  assert.match(workspace, /Object\.keys\(senseSourceStatus\)\.length >= 13/);
  assert.match(workspace, /Object\.values\(senseSourceStatus\)\.every\(\(value\) => value === 'ok'\)/);
  assert.match(workspace, /emscUniqueCount/);
  assert.match(workspace, /emscMatchedCount/);
  assert.match(workspace, /EMSC/);
});

test('analytics charts provide time-window controls and source/category drilldown callbacks', () => {
  assert.match(charts, /setWindowHours/);
  assert.match(charts, /aria-pressed={windowHours === hours}/);
  assert.match(charts, /onSelect\(row\.key\)/);
  assert.match(charts, /onSelectItem\(\{ kind: 'global_signal'/);
  assert.match(analytics, /onSelectItem=\{onSelectItem\}/);
});

test('the global intelligence map enables the MapLibre vector map by default and preserves a classic fallback', () => {
  assert.match(classic, /const \[mapLibreEnabled, setMapLibreEnabled\] = useState\(true\)/);
  assert.match(classic, /\{mapLibreEnabled && \(/);
  assert.match(classic, /<MapLibreCanvas/);
  assert.match(classic, /onUseClassic=\{\(\) => setMapLibreEnabled\(false\)\}/);
});
