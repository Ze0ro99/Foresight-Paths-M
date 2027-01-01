import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeAircraftFeed } from '../lib/map/aircraft-feed.mjs';
import { fetchMarketTickersWithFallback } from '../lib/market-indicators.mjs';
import { normalizeMarketIndicatorsSnapshot } from '../lib/market-indicator-presentation.mjs';
import {
  DOLLAR_STRESS_MAX_AGE_DAYS,
  combineDollarStressIndex,
  dollarStressComponentFreshness,
} from '../lib/dollar-stress-index.mjs';
import { normalizeCisaKevCatalog } from '../lib/cisa-kev.mjs';
import { fromCisaKevCacheRows, toCisaKevCacheRows } from '../lib/cisa-kev-cache.mjs';
import { fetchCisaKevPayload, resetCisaKevClientCacheForTests } from '../lib/cisa-kev-client.mjs';
import {
  isEmptyPiMainnetActivitySnapshot,
  resolvePiMainnetActivityCacheControl,
} from '../lib/pi-mainnet-data-freshness.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const NOW = Date.parse('2027-01-01T12:00:00.000Z');

// --- 1. Aircraft: old snapshot must not read as live -----------------------

test('aircraft: a 24h-old snapshot is stale with every position dropped', () => {
  const feed = normalizeAircraftFeed({
    now: NOW - 24 * 3600_000,
    ac: [{ lat: 31.95, lon: 35.91, track: 90, alt_baro: 32000, gs: 430, dbFlags: 0 }],
  }, NOW);
  assert.equal(feed.freshness, 'stale');
  assert.equal(feed.count, 0);
  assert.equal(feed.aircraft.length, 0);
  assert.equal(feed.staleDropped, 1);
  assert.ok(feed.ageSeconds >= 24 * 3600 - 1);
});

test('aircraft: missing provider time is stale, never fabricated as now', () => {
  const feed = normalizeAircraftFeed({
    ac: [{ lat: 31.95, lon: 35.91, track: 90, dbFlags: 0 }],
  }, NOW);
  assert.equal(feed.freshness, 'stale');
  assert.equal(feed.observedAt, null);
  assert.equal(feed.count, 0);
});

test('aircraft: per-aircraft seen_pos older than the bound is dropped inside a fresh snapshot', () => {
  const feed = normalizeAircraftFeed({
    now: NOW,
    ac: [
      { lat: 31.95, lon: 35.91, track: 90, dbFlags: 0, seen_pos: 5 },
      { lat: 32.0, lon: 36.0, track: 90, dbFlags: 0, seen_pos: 3600 },
    ],
  }, NOW);
  assert.equal(feed.freshness, 'live');
  assert.equal(feed.count, 1);
  assert.equal(feed.staleDropped, 1);
});

test('aircraft route: short shared cache, explicit stale status, no-store when stale/empty', () => {
  const route = read('../app/api/map/aircraft/route.ts');
  assert.match(route, /SHARED_CACHE_SECONDS = 300/);
  assert.doesNotMatch(route, /1800/);
  assert.match(route, /status: stale \? 'stale' : 'ok'/);
  assert.match(route, /stale \|\| feed\.count === 0\s*\n?\s*\? 'no-store'/);
  const client = read('../components/FullScreenMapCanvas.tsx');
  assert.match(client, /payload\.status !== 'stale'/);
  assert.match(client, /'stale'/);
});

// --- 2. Markets: partial coverage keeps searching --------------------------

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('markets: partial Binance answer is completed from Kraken/Coinbase, not returned as-is', async () => {
  const calls = [];
  const closeTime = Date.now();
  const result = await fetchMarketTickersWithFallback({
    timeoutMs: 100,
    fetchImpl: async (input) => {
      const url = new URL(input);
      calls.push(url.hostname + url.pathname);
      if (url.hostname === 'data-api.binance.vision') {
        // Only BTC/ETH answer here; the old code stopped at this partial set.
        return jsonResponse([
          { symbol: 'BTCUSDT', priceChangePercent: '2', closeTime },
          { symbol: 'ETHUSDT', priceChangePercent: '-1', closeTime },
        ]);
      }
      if (url.hostname === 'api.binance.com') return new Response('blocked', { status: 451 });
      if (url.hostname === 'api.kraken.com') {
        return jsonResponse({
          error: [],
          result: {
            BNBUSD: { o: '100', c: ['105', '1'] },
            SOLUSD: { o: '100', c: ['95', '1'] },
            XXRPZUSD: { o: '1', c: ['1.1', '1'] },
            // ADA/DOGE still missing after Kraken.
          },
        });
      }
      // Coinbase: only the still-missing symbols should be requested.
      const productId = url.pathname.split('/')[2];
      return jsonResponse({ open: '100', last: productId.startsWith('ADA') ? '110' : '90' });
    },
  });
  assert.deepEqual(result.markets.map((m) => m.symbol), ['BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'ADA', 'DOGE']);
  assert.equal(result.partial, false);
  assert.deepEqual(result.missingSymbols, []);
  assert.deepEqual(result.providers, ['binance', 'kraken', 'coinbase']);
  const coinbaseCalls = calls.filter((call) => call.includes('coinbase'));
  assert.equal(coinbaseCalls.length, 2, 'Coinbase only fills missing symbols: ' + coinbaseCalls.join(','));
});

test('markets: still-incomplete coverage after every source is declared partial', async () => {
  const result = await fetchMarketTickersWithFallback({
    timeoutMs: 100,
    fetchImpl: async (input) => {
      const url = new URL(input);
      if (url.hostname === 'data-api.binance.vision') {
        return jsonResponse([{ symbol: 'BTCUSDT', priceChangePercent: '2', closeTime: Date.now() }]);
      }
      return new Response('unavailable', { status: 503 });
    },
  });
  assert.deepEqual(result.markets.map((m) => m.symbol), ['BTC']);
  assert.equal(result.partial, true);
  assert.deepEqual(result.missingSymbols, ['ETH', 'BNB', 'SOL', 'XRP', 'ADA', 'DOGE']);
  assert.equal(result.errorCode, null);
});

test('markets: presentation accepts partial and derives it from missing rows', () => {
  const snapshot = normalizeMarketIndicatorsSnapshot({
    status: 'partial',
    coverage: { availableSymbols: 1, requestedSymbols: 7, partial: true, missingSymbols: ['ETH', 'PI'] },
    markets: [{ symbol: 'BTC', changePercent: 1, observedAtUtc: '2027-01-01T12:00:00.000Z' }],
  });
  assert.equal(snapshot.status, 'partial');
  assert.equal(snapshot.coverage.partial, true);
  assert.deepEqual(snapshot.coverage.missingSymbols, ['ETH']);
  const mislabelled = normalizeMarketIndicatorsSnapshot({
    status: 'connected',
    markets: [{ symbol: 'BTC', changePercent: 1, observedAtUtc: '2027-01-01T12:00:00.000Z' }],
  });
  assert.equal(mislabelled.status, 'partial');
});

// --- 3. Dollar stress: frozen components are stale and excluded ------------

test('dollar: every component has a declared max age and stale detection', () => {
  assert.deepEqual({ ...DOLLAR_STRESS_MAX_AGE_DAYS }, {
    fxBasket: 7, gold: 4, publicDebt: 14, stablecoinPar: 1,
  });
  const now = new Date(NOW);
  assert.equal(dollarStressComponentFreshness('fxBasket', { asOf: '2026-12-30' }, now).stale, false);
  assert.equal(dollarStressComponentFreshness('fxBasket', { asOf: '2026-12-01' }, now).stale, true);
  assert.equal(dollarStressComponentFreshness('gold', { score: 50 }, now).stale, true, 'untimestamped is not fresh');
  assert.equal(dollarStressComponentFreshness('publicDebt', { asOf: '2026-12-25' }, now).freshness, 'fresh');
});

test('dollar: a frozen component is excluded from the score and reported stale', () => {
  const now = new Date(NOW);
  const combined = combineDollarStressIndex({
    fxBasket: { score: 80, asOf: '2026-12-31' },
    gold: { score: 100, asOf: '2026-11-01' }, // frozen for two months
    publicDebt: { score: 40, asOf: '2026-12-29' },
    stablecoinPar: { score: 0, asOf: '2027-01-01T11:00:00.000Z' },
  }, now);
  assert.deepEqual(combined.staleComponents, ['gold']);
  assert.equal(combined.coveredWeight, 70);
  assert.equal(combined.partial, true);
  assert.ok(Math.abs(combined.score - (40 * 80 + 20 * 40 + 10 * 0) / 70) < 0.01);
});

test('dollar: index is unavailable rather than anchored on stale market inputs', () => {
  const combined = combineDollarStressIndex({
    fxBasket: { score: 90, asOf: '2026-10-01' },
    gold: { score: 90, asOf: '2026-10-01' },
    publicDebt: { score: 90, asOf: '2026-12-30' },
    stablecoinPar: { score: 90, asOf: '2027-01-01T11:00:00.000Z' },
  }, new Date(NOW));
  assert.equal(combined, null);
});

// --- 4. CISA: priority order, partial surfaced -----------------------------

const kevEntry = (cveID, dateAdded, dueDate, ransomware = 'Unknown') => ({
  cveID,
  vendorProject: 'Vendor',
  product: 'Product',
  vulnerabilityName: 'Flaw ' + cveID,
  dateAdded,
  shortDescription: 'Description.',
  requiredAction: 'Apply updates.',
  dueDate,
  knownRansomwareCampaignUse: ransomware,
  forensicTriage: 'No',
  cwes: [],
});

test('cisa: capped window keeps both newest additions and overdue ransomware (diversified)', () => {
  const catalog = normalizeCisaKevCatalog({
    catalogVersion: '2027.01.01',
    dateReleased: '2027-01-01T00:00:00.000Z',
    count: 4,
    vulnerabilities: [
      kevEntry('CVE-2026-10001', '2026-12-31', '2027-06-01'), // newest, routine
      kevEntry('CVE-2026-10002', '2026-12-30', '2027-05-01'), // routine
      kevEntry('CVE-2025-10003', '2025-01-10', '2025-02-01', 'Known'), // old, overdue, ransomware
      kevEntry('CVE-2026-10004', '2026-06-01', '2026-07-01'), // overdue
    ],
  }, 2, NOW);
  // Newest-only slicing buried the dangerous entries; priority-only
  // slicing buried every recent addition under years of overdue history
  // (live 2027-01-01: 73 December additions absent from the display 50).
  // The diversified window keeps one of each class, recent first.
  assert.deepEqual(
    catalog.vulnerabilities.map((item) => item.cveID),
    ['CVE-2026-10001', 'CVE-2025-10003'],
  );
});

test('cisa: cached rows use the same priority order', () => {
  const catalog = {
    catalogVersion: '2027.01.01',
    dateReleased: '2027-01-01T00:00:00.000Z',
    count: 3,
    validatedCount: 3,
    vulnerabilities: [
      { ...kevEntry('CVE-2026-20001', '2026-12-31', '2027-06-01'), nvdUrl: 'https://nvd.nist.gov/vuln/detail/CVE-2026-20001' },
      { ...kevEntry('CVE-2025-20002', '2025-01-10', '2025-02-01', 'Known'), nvdUrl: 'https://nvd.nist.gov/vuln/detail/CVE-2025-20002' },
      { ...kevEntry('CVE-2026-20003', '2026-12-01', '2027-01-15', 'Known'), nvdUrl: 'https://nvd.nist.gov/vuln/detail/CVE-2026-20003' },
    ],
  };
  const rows = toCisaKevCacheRows(catalog, '2027-01-01T12:00:00.000Z', 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog');
  const result = fromCisaKevCacheRows(rows, 50, NOW);
  // Recent additions (<=30d: only the 2026-12-31 entry at NOW) display
  // first, then the rest by priority (overdue ransomware before the
  // not-yet-due 2026-12-01 ransomware entry).
  assert.deepEqual(result.map((item) => item.cveID), ['CVE-2026-20001', 'CVE-2025-20002', 'CVE-2026-20003']);
});

test('cisa: client accepts partial payloads instead of hiding the catalog', async () => {
  resetCisaKevClientCacheForTests();
  const payload = await fetchCisaKevPayload({
    nowMs: NOW,
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        status: 'partial',
        count: 1600,
        returnedRecords: 50,
        vulnerabilities: [{ cveID: 'CVE-2025-10003' }],
      }),
    }),
  });
  assert.equal(payload.status, 'partial');
  assert.equal(payload.vulnerabilities.length, 1);
});

test('cisa route/panel: partial subset and shown-of-total are declared', () => {
  const route = read('../app/api/cyber/kev/route.ts');
  assert.match(route, /order=observed_at\.desc/);
  assert.match(route, /newest_and_highest_priority_cached_subset_of_full_catalog/);
  assert.match(route, /vulnerabilities\.length < catalogCount/);
  const panel = read('../components/CisaKevPanel.tsx');
  assert.match(panel, /status: 'ok' \| 'partial'/);
  assert.match(panel, /displayedCount/);
  assert.match(panel, /data\.count/);
});

// --- 5. Pi observatory: empty snapshot is never shared-cached --------------

test('pi observatory: empty/unavailable snapshots are no-store, real rows keep short shared TTL', () => {
  assert.equal(isEmptyPiMainnetActivitySnapshot({ overviewCount: 0, recentCount: 0, flowCount: 0 }), true);
  assert.equal(isEmptyPiMainnetActivitySnapshot({ overviewCount: 1, recentCount: 0, flowCount: 0 }), false);
  assert.equal(
    resolvePiMainnetActivityCacheControl({ status: 'unavailable', overviewCount: 0, recentCount: 0, flowCount: 0 }),
    'no-store',
  );
  assert.equal(
    resolvePiMainnetActivityCacheControl({ status: 'awaiting_data', overviewCount: 0, recentCount: 0, flowCount: 0 }),
    'no-store',
  );
  assert.equal(
    resolvePiMainnetActivityCacheControl({ status: 'partial', overviewCount: 0, recentCount: 0, flowCount: 0 }),
    'no-store',
    'even a partial-labelled empty snapshot must not pin zero',
  );
  assert.match(
    resolvePiMainnetActivityCacheControl({ status: 'connected', overviewCount: 1, recentCount: 30, flowCount: 10 }),
    /^public, s-maxage=20, stale-while-revalidate=40$/,
  );
  const route = read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /resolvePiMainnetActivityCacheControl/);
  assert.match(route, /'Vercel-CDN-Cache-Control': activityCacheControl/);
});
