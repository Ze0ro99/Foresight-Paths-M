import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  attentionIndex,
  buildConvergence,
  buildScenarioSeed,
  clusterSignals,
  eventAgeBucket,
  filterSignals,
  haversineKm,
  nearbyContext,
  safeHttpsUrl,
} from '../lib/map-convergence.mjs';
import { buildMapIntelligenceSnapshot } from '../lib/map-intelligence-workbench.mjs';

const NOW = Date.parse('2027-01-01T12:00:00.000Z');
const signal = (overrides = {}) => ({
  id: 's1',
  source: 'USGS_Seismic',
  category: 'seismic',
  title: 'M5.1 earthquake near Test City',
  locationName: 'Test City',
  lat: 35.0,
  lng: 36.0,
  magnitudeOrSeverity: 5.1,
  severityLabel: 'M5.1',
  publishedAtIso: '2027-01-01T10:00:00.000Z',
  occurredAtIso: '2027-01-01T10:00:00.000Z',
  observedAtIso: '2027-01-01T10:05:00.000Z',
  url: 'https://example.org/event/1',
  ...overrides,
});

test('phase29b: workbench snapshot keeps NOAA and regional catalogues instead of dropping them', () => {
  const snapshot = buildMapIntelligenceSnapshot({
    signals: [
      signal({ id: 'noaa-1', source: 'NOAA_NWS', category: 'natural_hazard', title: 'Flood warning' }),
      signal({ id: 'geonet-1', source: 'GeoNet_Seismic' }),
      signal({ id: 'noa-1', source: 'NOA_Seismic' }),
      signal({ id: 'bad-1', source: 'UNKNOWN_FEED' }),
    ],
    sourceStatus: { noaa: 'ok', geonet: 'ok', noa: 'unavailable' },
    now: NOW,
    lastSenseUtc: '2027-01-01T11:59:00.000Z',
  });
  assert.equal(snapshot.observationCount, 3);
  assert.equal(snapshot.sourceCounts.NOAA_NWS, 1);
  assert.equal(snapshot.sourceCounts.GeoNet_Seismic, 1);
  assert.equal(snapshot.sourceStatus.NOAA_NWS, 'ok');
  assert.equal(snapshot.sourceStatus.NOA_Seismic, 'unavailable');
});

test('phase29b: search and layer toggles filter only existing signals', () => {
  const signals = [
    signal({ id: 'a' }),
    signal({ id: 'b', source: 'GDACS', category: 'natural_hazard', title: 'Flood alert', locationName: 'River Town' }),
    signal({ id: 'c', occurredAtIso: '2026-12-20T10:00:00.000Z', publishedAtIso: '2026-12-20T10:00:00.000Z' }),
  ];
  assert.deepEqual(filterSignals(signals, { query: 'river', now: NOW }).map((s) => s.id), ['b']);
  assert.deepEqual(filterSignals(signals, { categories: ['seismic'], now: NOW }).map((s) => s.id), ['a', 'c']);
  assert.deepEqual(filterSignals(signals, { sources: ['GDACS'], now: NOW }).map((s) => s.id), ['b']);
  assert.deepEqual(filterSignals(signals, { maxAgeHours: 24, now: NOW }).map((s) => s.id), ['a', 'b']);
  assert.equal(filterSignals(signals, { query: 'explosion', now: NOW }).length, 0);
});

test('phase29b: clustering groups nearby signals and splits across the time window', () => {
  const clusters = clusterSignals([
    signal({ id: 'a', lat: 35.0, lng: 36.0 }),
    signal({ id: 'b', lat: 35.4, lng: 36.3, occurredAtIso: '2027-01-01T11:00:00.000Z', publishedAtIso: '2027-01-01T11:00:00.000Z' }),
    signal({ id: 'old', lat: 35.1, lng: 36.1, occurredAtIso: '2026-12-20T10:00:00.000Z', publishedAtIso: '2026-12-20T10:00:00.000Z' }),
    signal({ id: 'far', lat: -20, lng: -70 }),
  ], { now: NOW });
  const big = clusters.find((c) => c.count === 2);
  assert.ok(big);
  assert.deepEqual([...big.memberIds].sort(), ['a', 'b']);
  assert.ok(clusters.some((c) => c.memberIds.includes('old') && c.count === 1));
  assert.ok(big.radiusKm < 100);
});

test('phase29b: seismic catalogues are one family, so they alone are activity not convergence', () => {
  const { convergent, activityOnly } = buildConvergence([
    signal({ id: 'a', source: 'USGS_Seismic' }),
    signal({ id: 'b', source: 'EMSC_Seismic', lat: 35.2, lng: 36.2 }),
    signal({ id: 'c', source: 'AFAD_Seismic', lat: 35.3, lng: 36.1 }),
  ], { now: NOW });
  assert.equal(convergent.length, 0);
  assert.equal(activityOnly.length, 1);
  assert.deepEqual(activityOnly[0].families, ['seismic_catalogue']);
});

test('phase29b: independent families converge with a declared, uncalibrated index', () => {
  const { convergent } = buildConvergence([
    signal({ id: 'a', source: 'USGS_Seismic' }),
    signal({ id: 'b', source: 'GDACS', category: 'natural_hazard', title: 'Flood alert', lat: 35.3, lng: 36.2, magnitudeOrSeverity: 2 }),
    signal({ id: 'c', source: 'NOAA_NWS', category: 'natural_hazard', title: 'Storm warning', lat: 35.1, lng: 36.4, magnitudeOrSeverity: 3 }),
  ], { now: NOW });
  assert.equal(convergent.length, 1);
  const [group] = convergent;
  assert.equal(group.families.length, 3);
  assert.equal(group.attention.calibrated, false);
  const componentPoints = group.attention.components.reduce((sum, c) => sum + c.points, 0);
  assert.ok(Math.abs(componentPoints - group.attention.score) <= 1);
  assert.ok(group.attention.score > 0 && group.attention.score <= 100);
  // Severity maxima stay per-category, never blended.
  assert.equal(group.maxSeverityByCategory.seismic, 5.1);
  assert.equal(group.maxSeverityByCategory.natural_hazard, 3);
});

test('phase29b: attention index recipe is monotonic in families and recency', () => {
  const base = { families: ['a'], categories: ['seismic'], latestAgeHours: 2, count: 3 };
  const moreFamilies = attentionIndex({ ...base, families: ['a', 'b', 'c'] });
  const older = attentionIndex({ ...base, latestAgeHours: 200 });
  assert.ok(moreFamilies.score > attentionIndex(base).score);
  assert.ok(older.score < attentionIndex(base).score);
});

test('phase29b: nearby context counts only real neighbours inside radius and window', () => {
  const center = signal({ id: 'center' });
  const context = nearbyContext(center, [
    center,
    signal({ id: 'near', source: 'GDACS', category: 'natural_hazard', lat: 35.5, lng: 36.5 }),
    signal({ id: 'far', lat: 0, lng: 0 }),
    signal({ id: 'stale', lat: 35.2, lng: 36.2, occurredAtIso: '2026-12-01T10:00:00.000Z', publishedAtIso: '2026-12-01T10:00:00.000Z' }),
  ]);
  assert.equal(context.count, 1);
  assert.deepEqual(context.families, ['natural_hazard_feed']);
  assert.ok(context.nearest[0].distanceKm < 100);
  assert.ok(haversineKm(35, 36, 35.5, 36.5) > 50);
});

test('phase29b: event age is labelled by event time, and only https links survive', () => {
  assert.equal(eventAgeBucket(signal(), NOW).bucket, 'recent');
  assert.equal(eventAgeBucket(signal({ occurredAtIso: '2026-12-01T00:00:00.000Z', publishedAtIso: '2026-12-01T00:00:00.000Z' }), NOW).bucket, 'older');
  assert.equal(safeHttpsUrl('https://example.org/x'), 'https://example.org/x');
  assert.equal(safeHttpsUrl('http://example.org/x'), null);
  assert.equal(safeHttpsUrl('javascript:alert(1)'), null);
  assert.equal(safeHttpsUrl(undefined), null);
});

test('phase29b: scenario seed declares assumptions and claims no probability', () => {
  const { convergent } = buildConvergence([
    signal({ id: 'a' }),
    signal({ id: 'b', source: 'GDACS', category: 'natural_hazard', title: 'Flood alert', lat: 35.3, lng: 36.2 }),
  ], { now: NOW });
  const seed = buildScenarioSeed(convergent[0], 'ar');
  assert.ok(seed.text.includes('افتراضات معلنة'));
  assert.ok(seed.text.includes('لا احتمال مُدّعى'));
  assert.ok(seed.text.includes('USGS_Seismic'));
  assert.equal(buildScenarioSeed(null), null);
});

test('phase29b: no explosion classification is invented anywhere in the new surface', () => {
  const engine = readFileSync(new URL('../lib/map-convergence.mjs', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../components/MapIntelligenceWorkbench.tsx', import.meta.url), 'utf8');
  // The word may appear only inside the honest gate explanation, never as a
  // category, layer key, or label applied to an event.
  assert.ok(!/category:\s*'explosion'|explosion.*layer|layer.*explosion/i.test(engine));
  assert.ok(!/'explosion'/.test(ui));
  assert.ok(engine.includes('no "explosion" classification'));
});
