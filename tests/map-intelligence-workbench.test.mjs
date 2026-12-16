import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMapIntelligenceSnapshot,
  compareMapSignalRecency,
  formatMapFeedAge,
  getMapSignalTimeline,
  getMapFeedAgeSeconds,
  normalizeMapSourceUrl,
  MAP_SIGNAL_FRESHNESS_BUDGET_MS,
} from '../lib/map-intelligence-workbench.mjs';

const signal = (overrides = {}) => ({
  id: 'signal-1',
  source: 'USGS_Seismic',
  category: 'seismic',
  title: 'Magnitude 4.8 earthquake',
  locationName: 'Carlsberg Ridge',
  lat: 0.3,
  lng: 67.2,
  magnitudeOrSeverity: 4.8,
  severityLabel: 'M4.8',
  publishedAtIso: '2026-12-14T09:00:00.000Z',
  occurredAtIso: '2026-12-14T09:00:00.000Z',
  observedAtIso: '2026-12-14T09:15:00.000Z',
  ...overrides,
});

const forecast = (overrides = {}) => ({
  id: 'forecast-1',
  title: 'Illustrative infrastructure stress scenario',
  horizonLabel: '24–48 hours',
  etaMinutes: 1440,
  probability: 37.5,
  triggerCondition: 'Only if the stated trigger is observed.',
  ...overrides,
});

test('map snapshot orders valid observations by observation time and counts source categories', () => {
  const snapshot = buildMapIntelligenceSnapshot({
    signals: [
      signal({ id: 'older', observedAtIso: '2026-12-14T09:00:00.000Z' }),
      signal({ id: 'newer', source: 'GDACS', category: 'natural_hazard', observedAtIso: '2026-12-14T09:20:00.000Z' }),
    ],
    now: Date.parse('2026-12-14T09:30:00.000Z'),
    lastSenseUtc: '2026-12-14T09:29:00.000Z',
    sourceStatus: { usgs: 'ok', gdacs: 'cached' },
  });
  assert.deepEqual(snapshot.signals.map((item) => item.id), ['newer', 'older']);
  assert.equal(snapshot.categoryCounts.seismic, 1);
  assert.equal(snapshot.categoryCounts.natural_hazard, 1);
  assert.equal(snapshot.sourceCounts.GDACS, 1);
  assert.equal(snapshot.freshness, 'fresh');
  assert.equal(snapshot.sourceStatus.GDACS, 'cached');
});

test('map snapshot recognizes EMSC seismic observations and exposes independent source health', () => {
  const snapshot = buildMapIntelligenceSnapshot({
    signals: [signal({ id: 'emsc-1', source: 'EMSC_Seismic' })],
    sourceStatus: { emsc: 'ok' },
    now: Date.parse('2026-12-14T09:30:00.000Z'),
    lastSenseUtc: '2026-12-14T09:29:00.000Z',
  });
  assert.equal(snapshot.observationCount, 1);
  assert.equal(snapshot.sourceCounts.EMSC_Seismic, 1);
  assert.equal(snapshot.sourceStatus.EMSC_Seismic, 'ok');
});

test('map snapshot rejects unlocated, invalid-time, unknown-source and invalid-category records', () => {
  const snapshot = buildMapIntelligenceSnapshot({
    signals: [
      signal({ id: 'bad-coord', lat: 95 }),
      signal({ id: 'bad-time', observedAtIso: 'not-a-date', occurredAtIso: 'not-a-date', publishedAtIso: 'not-a-date' }),
      signal({ id: 'untrusted-source', source: 'UNKNOWN' }),
      signal({ id: 'unclassified', category: 'other' }),
    ],
    forecasts: [forecast()],
  });
  assert.equal(snapshot.observationCount, 0);
  assert.equal(snapshot.forecastCount, 1);
});

test('forecast and complementary weights reconcile without implying calibrated probabilities', () => {
  const snapshot = buildMapIntelligenceSnapshot({
    forecasts: [forecast({ probability: 37.5 })],
  });
  assert.equal(snapshot.forecasts[0].modelWeightPct, 37.5);
  assert.equal(snapshot.forecasts[0].complementaryModelWeightPct, 62.5);
  assert.equal(snapshot.freshness, 'unavailable');
});

test('invalid forecast weights are excluded rather than clamped or represented as real probabilities', () => {
  const snapshot = buildMapIntelligenceSnapshot({
    forecasts: [forecast({ id: 'out-of-range', probability: 112 })],
  });
  assert.equal(snapshot.forecastCount, 0);
});

test('feed freshness reflects the 90-second poll plus CDN cache budget', () => {
  assert.equal(MAP_SIGNAL_FRESHNESS_BUDGET_MS, 180_000);
  const fresh = buildMapIntelligenceSnapshot({
    lastSenseUtc: new Date(1_000_000).toISOString(),
    now: 1_180_000,
  });
  const stale = buildMapIntelligenceSnapshot({
    lastSenseUtc: new Date(1_000_000).toISOString(),
    now: 1_180_001,
  });
  assert.equal(fresh.freshness, 'fresh');
  assert.equal(stale.freshness, 'stale');
});

import { readFileSync } from 'node:fs';

const workspaceSource = readFileSync(new URL('../components/ResearchWorkspace.tsx', import.meta.url), 'utf8');
const componentSource = readFileSync(new URL('../components/MapIntelligenceWorkbench.tsx', import.meta.url), 'utf8');
const hudSource = readFileSync(new URL('../components/MapSignalHud.tsx', import.meta.url), 'utf8');
const globalSenseRouteSource = readFileSync(new URL('../app/api/global-sense/route.ts', import.meta.url), 'utf8');

test('map intelligence desk is mounted with the same live signals and forecasts as the map', () => {
  assert.match(workspaceSource, /<MapIntelligenceWorkbench/);
  assert.match(workspaceSource, /signals=\{globalSignals\}/);
  assert.match(workspaceSource, /forecasts=\{mapPresentation\.forecasts\}/);
  assert.match(workspaceSource, /onSelectItem=\{setSelectedItem\}/);
});

test('map desk labels evidence limits, cached data and calibrated-probability boundary in all locales', () => {
  for (const text of [
    'أوزان السيناريوهات استدلالية وغير معايرة.',
    'Scenario weights are heuristic and uncalibrated.',
    'Les poids sont heuristiques et non calibrés.',
    'Bobot skenario bersifat heuristik dan belum terkalibrasi.',
    'Trọng số kịch bản mang tính heuristic và chưa được hiệu chỉnh.',
  ]) assert.ok(componentSource.includes(text), 'missing locale disclaimer: ' + text);
  assert.match(componentSource, /cached: 'Cached observation \(not live\)'/);
  assert.match(componentSource, /No verified global fear\/sentiment index is connected/);
});


test('map desk refreshes freshness clock without polling when hidden', () => {
  assert.match(componentSource, /window\.setInterval\([\s\S]{0,160}30_000/);
  assert.match(componentSource, /document\.visibilityState === 'visible'/);
  assert.match(componentSource, /document\.addEventListener\('visibilitychange'/);
  assert.match(componentSource, /window\.addEventListener\('focus'/);
  assert.match(componentSource, /now: clockNow/);
});


test('map feed check age is localized and rejects missing or invalid ages', () => {
  assert.equal(formatMapFeedAge(45, 'en-US'), '45 seconds ago');
  assert.equal(formatMapFeedAge(120, 'en-US'), '2 minutes ago');
  assert.equal(formatMapFeedAge(7200, 'en-US'), '2 hours ago');
  assert.equal(formatMapFeedAge(172800, 'en-US'), '2 days ago');
  assert.equal(formatMapFeedAge(Number.NaN, 'en-US'), null);
  assert.equal(formatMapFeedAge(-1, 'en-US'), null);
  assert.match(formatMapFeedAge(120, 'ar-JO'), /قبل/);
});

test('map desk displays the feed-check age and names unknown source state explicitly in every locale', () => {
  for (const text of [
    'عمر آخر فحص للمصادر',
    'Age of source check',
    'Âge du dernier contrôle des sources',
    'Usia pemeriksaan sumber',
    'Thời gian từ lần kiểm tra nguồn',
  ]) assert.ok(componentSource.includes(text), 'missing source-age locale: ' + text);
  for (const text of ['غير معروف', 'Unknown', 'Inconnu', 'Tidak diketahui', 'Không xác định']) {
    assert.ok(componentSource.includes(text), 'missing unknown-state locale: ' + text);
  }
  assert.match(componentSource, /formatMapFeedAge/);
  assert.match(componentSource, /snapshot\.ageSeconds/);
  assert.match(componentSource, /return copy\.sourceUnknown/);
});


test('map source-check age rejects invalid and implausibly future timestamps', () => {
  const now = Date.parse('2026-12-16T00:00:00.000Z');
  assert.equal(getMapFeedAgeSeconds('2026-12-15T23:55:00.000Z', now), 300);
  assert.equal(getMapFeedAgeSeconds('2026-12-16T00:02:00.000Z', now), 0);
  assert.equal(getMapFeedAgeSeconds('2026-12-16T00:06:00.000Z', now), null);
  assert.equal(getMapFeedAgeSeconds('invalid', now), null);
  assert.equal(getMapFeedAgeSeconds(null, now), null);
});

test('map overlay displays live source-check age and explicit source health in all locales', () => {
  for (const text of [
    'Age of source check',
    'عمر آخر فحص للمصادر',
    'Âge du dernier contrôle',
    'Usia pemeriksaan sumber',
    'Thời gian từ lần kiểm tra',
  ]) assert.ok(hudSource.includes(text), 'missing HUD age locale: ' + text);
  for (const text of ['Unknown', 'غير معروف', 'Inconnu', 'Tidak diketahui', 'Không xác định']) {
    assert.ok(hudSource.includes(text), 'missing HUD unknown locale: ' + text);
  }
  assert.match(hudSource, /getMapFeedAgeSeconds/);
  assert.match(hudSource, /formatMapFeedAge/);
  assert.match(hudSource, /window.setInterval/);
  assert.match(hudSource, /document.visibilityState === 'visible'/);
  assert.match(hudSource, /sourceStatus?.[source.key]/);
  assert.match(hudSource, /status === 'unavailable'/);
  assert.match(hudSource, /status === 'cached'/);
});


test('signal timeline keeps provider/event time distinct from platform observation time', () => {
  const timeline = getMapSignalTimeline(signal({
    occurredAtIso: '2026-12-14T09:00:00.000Z',
    publishedAtIso: '2026-12-14T09:02:00.000Z',
    observedAtIso: '2026-12-14T09:15:00.000Z',
  }));
  assert.deepEqual(timeline, {
    sourceTimestamp: '2026-12-14T09:00:00.000Z',
    observationTimestamp: '2026-12-14T09:15:00.000Z',
    providerUpdatedTimestamp: null,
    sortTimestamp: '2026-12-14T09:15:00.000Z',
  });
});

test('GDACS timeline keeps source event, provider modification and platform capture clocks separate', () => {
  const timeline = getMapSignalTimeline(signal({
    occurredAtIso: '2026-12-14T08:00:00.000Z',
    publishedAtIso: '2026-12-14T08:01:00.000Z',
    observedAtIso: '2026-12-14T10:00:00.000Z',
    providerUpdatedAtIso: '2026-12-14T09:30:00.000Z',
  }));
  assert.deepEqual(timeline, {
    sourceTimestamp: '2026-12-14T08:00:00.000Z',
    observationTimestamp: '2026-12-14T10:00:00.000Z',
    providerUpdatedTimestamp: '2026-12-14T09:30:00.000Z',
    sortTimestamp: '2026-12-14T10:00:00.000Z',
  });
});

test('provider update time ranks below platform observation time but above event time fallback', () => {
  const platformObserved = signal({
    observedAtIso: '2026-12-14T08:10:00.000Z',
    providerUpdatedAtIso: undefined,
  });
  const providerUpdated = signal({
    occurredAtIso: '2026-12-14T08:01:00.000Z',
    observedAtIso: undefined,
    providerUpdatedAtIso: '2026-12-14T08:09:00.000Z',
  });
  const sourceOnly = signal({
    occurredAtIso: '2026-12-14T08:15:00.000Z',
    observedAtIso: undefined,
    providerUpdatedAtIso: undefined,
  });
  assert.ok(compareMapSignalRecency(platformObserved, providerUpdated) < 0);
  assert.ok(compareMapSignalRecency(providerUpdated, sourceOnly) < 0);
});

test('missing or invalid platform observation time is not replaced with the source timestamp', () => {
  const noObservation = getMapSignalTimeline(signal({ observedAtIso: undefined }));
  assert.equal(noObservation.sourceTimestamp, '2026-12-14T09:00:00.000Z');
  assert.equal(noObservation.observationTimestamp, null);
  assert.equal(noObservation.sortTimestamp, '2026-12-14T09:00:00.000Z');

  const invalidObservation = getMapSignalTimeline(signal({ observedAtIso: 'not-a-date' }));
  assert.equal(invalidObservation.observationTimestamp, null);
  assert.equal(invalidObservation.providerUpdatedTimestamp, null);
  assert.equal(invalidObservation.sortTimestamp, '2026-12-14T09:00:00.000Z');
});

test('map snapshot preserves distinct source and observation timestamps while sorting by observation time', () => {
  const snapshot = buildMapIntelligenceSnapshot({
    signals: [
      signal({ id: 'source-newer', occurredAtIso: '2026-12-14T09:25:00.000Z', observedAtIso: '2026-12-14T09:27:00.000Z' }),
      signal({ id: 'observed-newer', occurredAtIso: '2026-12-14T09:10:00.000Z', observedAtIso: '2026-12-14T09:29:00.000Z' }),
      signal({ id: 'source-only', observedAtIso: undefined, occurredAtIso: '2026-12-14T09:28:00.000Z' }),
    ],
    now: Date.parse('2026-12-14T09:30:00.000Z'),
    lastSenseUtc: '2026-12-14T09:29:00.000Z',
  });
  assert.deepEqual(snapshot.signals.map((item) => item.id), ['observed-newer', 'source-newer', 'source-only']);
  assert.equal(snapshot.signals[0].sourceTimestamp, '2026-12-14T09:10:00.000Z');
  assert.equal(snapshot.signals[0].observationTimestamp, '2026-12-14T09:29:00.000Z');
  assert.equal(snapshot.signals[2].observationTimestamp, null);
  assert.equal(snapshot.signals[2].sortTimestamp, snapshot.signals[2].sourceTimestamp);
  assert.equal(compareMapSignalRecency(snapshot.signals[0], snapshot.signals[2]) < 0, true);
  assert.equal(compareMapSignalRecency(snapshot.signals[2], snapshot.signals[1]) > 0, true);
});

test('map UI keeps source and platform observation timestamps separate and links only validated HTTP sources', () => {
  for (const text of [
    'وقت المصدر', 'وقت رصد المنظومة', 'آخر تحديث لدى المصدر',
    'Source timestamp', 'Observed by this platform', 'Updated by source',
    'Horodatage source', 'Observé par la plateforme', 'Mis à jour par la source',
    'Waktu sumber', 'Diamati oleh platform', 'Diperbarui oleh sumber',
    'Thời điểm từ nguồn', 'Được nền tảng ghi nhận', 'Nguồn cập nhật lúc',
  ]) {
    assert.ok(hudSource.includes(text) || componentSource.includes(text), 'missing source-time label: ' + text);
  }
  assert.match(hudSource, /getMapSignalTimeline/);
  assert.match(hudSource, /normalizeMapSourceUrl/);
  assert.match(hudSource, /target="_blank"/);
  assert.match(hudSource, /rel="noopener noreferrer"/);
  assert.match(hudSource, /timeline\.sourceTimestamp/);
  assert.match(hudSource, /timeline\.observationTimestamp/);
  assert.match(hudSource, /timeline\.providerUpdatedTimestamp/);
  assert.match(componentSource, /signal\.sourceTimestamp/);
  assert.match(componentSource, /signal\.observationTimestamp/);
  assert.match(componentSource, /signal\.providerUpdatedTimestamp/);
  assert.match(globalSenseRouteSource, /observedAtIso: new Date\(sourceClockMs\)\.toISOString\(\)/);
  assert.match(globalSenseRouteSource, /providerUpdatedAtIso: event\.sourceUpdatedAt \?\? undefined/);
  assert.doesNotMatch(globalSenseRouteSource, /observedAtIso: event\.observedAt/);
  assert.match(componentSource, /copy\.notReported/);
});


test('map HUD source links accept official HTTPS providers and reject unsafe or lookalike URLs', () => {
  assert.equal(
    normalizeMapSourceUrl('https://earthquake.usgs.gov/earthquakes/eventpage/us7000abc'),
    'https://earthquake.usgs.gov/earthquakes/eventpage/us7000abc',
  );
  assert.equal(
    normalizeMapSourceUrl('https://www.seismicportal.eu/fdsnws/event/1/query?eventid=20261216_000001'),
    'https://www.seismicportal.eu/fdsnws/event/1/query?eventid=20261216_000001',
  );
  assert.equal(normalizeMapSourceUrl('https://eonet.gsfc.nasa.gov/api/v3/events/EONET_123'), 'https://eonet.gsfc.nasa.gov/api/v3/events/EONET_123');
  assert.equal(normalizeMapSourceUrl('https://www.gdacs.org/report.aspx?eventid=123&eventtype=FL'), 'https://www.gdacs.org/report.aspx?eventid=123&eventtype=FL');
  assert.equal(normalizeMapSourceUrl('http://earthquake.usgs.gov/event/1'), null);
  assert.equal(normalizeMapSourceUrl('https://earthquake.usgs.gov.evil.example/event/1'), null);
  assert.equal(normalizeMapSourceUrl('https://www.gdacs.org:8443/report.aspx'), null);
  assert.equal(normalizeMapSourceUrl('https://user:pass@earthquake.usgs.gov/event/1'), null);
  assert.equal(normalizeMapSourceUrl('https://127.0.0.1/event/1'), null);
  assert.equal(normalizeMapSourceUrl('https://localhost/event/1'), null);
  assert.equal(normalizeMapSourceUrl('javascript:alert(1)'), null);
  assert.equal(normalizeMapSourceUrl('https://example.org/event/1'), null);
  assert.equal(normalizeMapSourceUrl('x'.repeat(2049)), null);
});
