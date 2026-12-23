import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMapPredictiveOutlook } from '../lib/map-predictive-outlook.mjs';

const NOW = Date.parse('2026-12-24T00:00:00.000Z');

function signal(id, minutesAgo, source = 'USGS_Seismic', category = 'seismic', extra = {}) {
  const stamp = new Date(NOW - minutesAgo * 60_000).toISOString();
  return {
    id,
    source,
    category,
    title: 'Source-backed observation ' + id,
    locationName: 'Test region',
    lat: 31.95,
    lng: 35.91,
    occurredAtIso: stamp,
    publishedAtIso: stamp,
    observedAtIso: stamp,
    ...extra,
  };
}

const forecasts = [
  { id: 'fc-a', title: 'Infrastructure resilience scenario', probability: 45, horizonLabel: 'T+1h', etaMinutes: 60, targetScenario: 'adaptation', triggerCondition: 'Watch for independent confirmation.', projectedCoords: { city: 'Reference hub' } },
  { id: 'fc-b', title: 'Supply-chain fragmentation scenario', probability: 35, horizonLabel: 'T+2h', etaMinutes: 120, targetScenario: 'fragmentation', triggerCondition: 'Only if the trigger is observed.', projectedCoords: { city: 'Reference hub' } },
  { id: 'fc-c', title: 'Infrastructure fragility scenario', probability: 20, horizonLabel: 'T+3h', etaMinutes: 180, targetScenario: 'fragility', triggerCondition: 'Counter-evidence must be checked.', projectedCoords: { city: 'Reference hub' } },
];

const marketSnapshot = {
  status: 'connected',
  source: 'Public spot market feed',
  fetchedAtUtc: new Date(NOW - 60_000).toISOString(),
  updatedAtUtc: new Date(NOW - 60_000).toISOString(),
  markets: [
    { symbol: 'BTC', changePercent: -2.1, closeTimeUtc: new Date(NOW - 60_000).toISOString() },
    { symbol: 'ETH', changePercent: -1.7, closeTimeUtc: new Date(NOW - 60_000).toISOString() },
    { symbol: 'SOL', changePercent: -3.2, closeTimeUtc: new Date(NOW - 60_000).toISOString() },
    { symbol: 'XRP', changePercent: 0.4, closeTimeUtc: new Date(NOW - 60_000).toISOString() },
  ],
};

test('fresh source evidence produces explicit uncalibrated scenario weights and an evidence trail', () => {
  const result = buildMapPredictiveOutlook({
    signals: [
      signal('a', 10),
      signal('b', 30, 'GDACS', 'natural_hazard'),
      signal('c', 60),
      signal('d', 90, 'NASA_EONET', 'natural_hazard'),
      signal('e', 420),
      signal('f', 480, 'GDACS', 'natural_hazard'),
      signal('g', 510, 'GDACS', 'natural_hazard'),
    ],
    forecasts,
    sourceStatus: { usgs: 'ok', gdacs: 'cached', nasaEonet: 'ok' },
    lastSenseUtc: new Date(NOW - 30_000).toISOString(),
    now: NOW,
    marketSnapshot,
  });

  assert.equal(result.status, 'ready');
  assert.equal(result.modelVersion, 'map-outlook-rules-v1');
  assert.equal(result.calibrationStatus, 'uncalibrated');
  assert.equal(result.calibratedEconomicCollapseProbability, null);
  assert.equal(result.evidence.records24h, 7);
  assert.equal(result.evidence.sourceCount, 3);
  assert.equal(result.evidence.activeSourceCount, 3);
  assert.equal(result.evidence.currentWindowRecords, 4);
  assert.equal(result.evidence.previousWindowRecords, 3);
  assert.equal(result.evidence.momentum, 'rising');
  assert.equal(result.digitalAssets.state, 'fresh');
  assert.equal(result.digitalAssets.downsideBreadthPct, 75);
  assert.equal(result.crossDomainSignal, 'convergent_watch');
  assert.equal(result.forecasts.length, 3);
  assert.equal(result.forecasts[0].scenarioWeightPct, 45);
  assert.equal(result.forecasts[0].calibrationStatus, 'uncalibrated');
  assert.equal(result.forecasts[0].referenceAnchor, 'Reference hub');
});

test('stale source feeds never expose scenario weights as current forecasts', () => {
  const result = buildMapPredictiveOutlook({
    signals: [signal('a', 10), signal('b', 20), signal('c', 30)],
    forecasts,
    lastSenseUtc: new Date(NOW - 10 * 60_000).toISOString(),
    now: NOW,
  });
  assert.equal(result.status, 'stale');
  assert.equal(result.freshness.state, 'stale');
  assert.equal(result.forecasts.length, 0);
});

test('fewer than three recent source observations produces a visible insufficient-evidence state', () => {
  const result = buildMapPredictiveOutlook({
    signals: [signal('a', 10), signal('b', 20)],
    forecasts,
    lastSenseUtc: new Date(NOW - 10_000).toISOString(),
    now: NOW,
  });
  assert.equal(result.status, 'insufficient_evidence');
  assert.equal(result.forecasts.length, 0);
  assert.equal(result.calibratedEconomicCollapseProbability, null);
});

test('future, invalid, unknown-source and duplicate records are excluded from the forecast evidence count', () => {
  const result = buildMapPredictiveOutlook({
    signals: [
      signal('a', 10),
      signal('b', 20),
      signal('c', 30),
      signal('a', 40),
      signal('future', -10),
      signal('unknown', 50, 'UNKNOWN'),
      signal('bad-lat', 60, 'USGS_Seismic', 'seismic', { lat: 95 }),
    ],
    forecasts,
    sourceStatus: { usgs: 'ok' },
    lastSenseUtc: new Date(NOW - 10_000).toISOString(),
    now: NOW,
  });
  assert.equal(result.evidence.records24h, 3);
  assert.equal(result.evidence.sourceCount, 1);
  assert.equal(result.status, 'ready');
});

test('digital asset breadth is kept separate and does not infer macroeconomic collapse', () => {
  const result = buildMapPredictiveOutlook({
    signals: [signal('a', 10), signal('b', 20), signal('c', 30)],
    forecasts,
    lastSenseUtc: new Date(NOW - 10_000).toISOString(),
    now: NOW,
    marketSnapshot: {
      ...marketSnapshot,
      markets: marketSnapshot.markets.slice(0, 2),
    },
  });
  assert.equal(result.digitalAssets.sampleCount, 2);
  assert.equal(result.digitalAssets.downsideBreadthPct, null);
  assert.equal(result.calibratedEconomicCollapseProbability, null);
  assert.notEqual(result.crossDomainSignal, 'convergent_watch');
});

test('unavailable timestamps remain unavailable instead of silently treating data as current', () => {
  const result = buildMapPredictiveOutlook({
    signals: [signal('a', 10, 'USGS_Seismic', 'seismic', { occurredAtIso: null, publishedAtIso: null, observedAtIso: null })],
    forecasts,
    lastSenseUtc: null,
    now: NOW,
  });
  assert.equal(result.status, 'unavailable');
  assert.equal(result.evidence.records24h, 0);
  assert.equal(result.forecasts.length, 0);
});

test('cached evidence is labeled as cached rather than live and remains distinguishable', () => {
  const result = buildMapPredictiveOutlook({
    signals: [signal('a', 10), signal('b', 20, 'GDACS', 'natural_hazard'), signal('c', 30)],
    forecasts,
    sourceStatus: { usgs: 'cached', gdacs: 'cached' },
    lastSenseUtc: new Date(NOW - 10_000).toISOString(),
    now: NOW,
  });
  assert.equal(result.status, 'cached');
  assert.equal(result.freshness.state, 'cached');
  assert.equal(result.forecasts.length, 3);
  assert.equal(result.evidence.activeSourceCount, 2);
});

test('recent fetch time cannot make old market observations appear fresh', () => {
  const staleMarket = {
    ...marketSnapshot,
    markets: marketSnapshot.markets.map((item) => ({
      ...item,
      closeTimeUtc: new Date(NOW - 2 * 60 * 60 * 1000).toISOString(),
    })),
  };
  const result = buildMapPredictiveOutlook({
    signals: [signal('a', 10), signal('b', 20), signal('c', 30)],
    forecasts,
    sourceStatus: { usgs: 'ok' },
    lastSenseUtc: new Date(NOW - 10_000).toISOString(),
    now: NOW,
    marketSnapshot: staleMarket,
  });
  assert.equal(result.digitalAssets.state, 'stale');
  assert.notEqual(result.crossDomainSignal, 'convergent_watch');
});

test('recent-looking records from unavailable or unknown source states cannot enable forecasts', () => {
  const result = buildMapPredictiveOutlook({
    signals: [signal('a', 10), signal('b', 20), signal('c', 30)],
    forecasts,
    sourceStatus: { usgs: 'unavailable' },
    lastSenseUtc: new Date(NOW - 10_000).toISOString(),
    now: NOW,
  });
  assert.equal(result.status, 'insufficient_evidence');
  assert.equal(result.evidence.activeSourceCount, 0);
  assert.equal(result.forecasts.length, 0);
});

test('market freshness supports provider observation timestamps when closeTimeUtc is absent', () => {
  const observedAtMarket = {
    ...marketSnapshot,
    markets: marketSnapshot.markets.map((item) => ({
      symbol: item.symbol,
      changePercent: item.changePercent,
      observedAtUtc: item.closeTimeUtc,
    })),
  };
  const result = buildMapPredictiveOutlook({
    signals: [signal('a', 10), signal('b', 20), signal('c', 30)],
    forecasts,
    sourceStatus: { usgs: 'ok' },
    lastSenseUtc: new Date(NOW - 10_000).toISOString(),
    now: NOW,
    marketSnapshot: observedAtMarket,
  });
  assert.equal(result.digitalAssets.state, 'fresh');
  assert.equal(result.digitalAssets.downsideBreadthPct, 75);
});
