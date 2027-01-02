import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMapPointClusterCollections, MAP_POINT_CLUSTER_GROUPS } from '../lib/map/map-point-clusters.mjs';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');
const feature = (kind, id) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [0, 0] },
  properties: { id, kind },
});

test('map cluster collections never mix different point kinds', () => {
  const input = { type: 'FeatureCollection', features: [
    feature('event', 'event-1'), feature('event', 'event-2'), feature('signal', 'signal-1'),
    feature('forecast', 'forecast-1'), feature('aircraft', 'aircraft-1'), feature('vessel', 'vessel-1'),
    feature('reported', 'reported-1'), feature('verified', 'verified-1'),
    feature('encrypted_node', 'encrypted-1'), feature('chokepoint', 'chokepoint-1'),
  ] };
  const grouped = buildMapPointClusterCollections(input);
  assert.deepEqual(grouped.events.features.map((item) => item.properties.id), ['event-1', 'event-2']);
  assert.deepEqual(grouped.aircraft.features.map((item) => item.properties.id), ['aircraft-1']);
  assert.deepEqual(grouped.vessels.features.map((item) => item.properties.id), ['vessel-1']);
  assert.deepEqual(grouped.signals.features.map((item) => item.properties.id), ['signal-1']);
  for (const group of MAP_POINT_CLUSTER_GROUPS) {
    assert.ok(grouped[group.id].features.every((item) => group.kinds.includes(item.properties.kind)),
      `cluster group ${group.id} contains another point kind`);
  }
  assert.equal(Object.values(grouped).reduce((sum, item) => sum + item.features.length, 0), input.features.length);
});

test('MapLibre keeps clusters isolated and exposes occurrence, observation, and provenance separately', async () => {
  const component = await read('components/MapLibreCanvas.tsx');
  const inspector = await read('components/FullScreenMapCanvas.tsx');
  const types = await read('lib/types.ts');
  const signalAnalysis = await read('lib/global-signal-analysis.mjs');
  assert.match(component, /cluster: false/);
  assert.match(component, /fp-point-cluster-\$\{group\.id\}/);
  assert.match(component, /buildMapPointClusterCollections\(points\)/);
  assert.match(component, /occurredAt: String\(properties\.occurredAt/);
  assert.match(component, /observedAt: String\(properties\.observedAt/);
  assert.match(component, /event\.sourceUrl \|\| ''/);
  assert.match(component, /signal\.occurredAtIso \|\| signal\.publishedAtIso/);
  assert.match(signalAnalysis, /sourceUrl: signal\.url \|\| ''/);
  assert.match(signalAnalysis, /observedAt: signal\.observedAtIso \|\| ''/);
  assert.match(types, /sourceUrl\?: string/);
  assert.match(inspector, /وقت الوقوع/);
  assert.match(inspector, /وقت الرصد/);
  assert.match(inspector, /ev\?\.sourceUrl/);
});
