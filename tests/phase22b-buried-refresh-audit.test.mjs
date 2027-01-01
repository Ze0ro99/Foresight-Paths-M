import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeNewsRefreshPayload } from '../lib/news-refresh-response.mjs';
import { fetchLiveNewsFallback } from '../lib/news-live-fallback.mjs';
import { normalizeMarketTickers, fetchMarketTickersWithFallback } from '../lib/market-indicators.mjs';
import { fetchKrakenComponents, fetchPublicDebtComponent } from '../lib/dollar-stress-index.mjs';
import { normalizeVesselFeed } from '../lib/map/vessel-feed.mjs';
import { normalizeAircraftFeed } from '../lib/map/aircraft-feed.mjs';
import { filterD1FallbackRowsForRecentWindow } from '../lib/pi-mainnet-d1-fallback.mjs';
import { normalizeCisaKevCatalog, isCisaKevCatalogStale } from '../lib/cisa-kev.mjs';
import { normalizeGaFeatures, DISASTER_SENSING } from '../lib/global-sense-normalization.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const NOW = Date.parse('2027-01-01T12:00:00.000Z');
const iso = (ms) => new Date(ms).toISOString();

// --- News: cap fills to 50, categories cannot be zeroed by 'other' -------

test('news: reserved disasters inside the window no longer waste cap slots', () => {
  const articles = [];
  for (let i = 0; i < 60; i += 1) {
    articles.push({
      title: 'Story ' + i,
      url: 'https://example.org/story-' + i,
      category: i < 5 ? 'disasters' : 'other',
      observedAt: iso(NOW - i * 60_000),
      source: 'BBC News RSS',
    });
  }
  const payload = normalizeNewsRefreshPayload({
    fetchedAtUtc: iso(NOW), status: 'partial', persistence: 'served_cache', articles,
  }, NOW);
  assert.equal(payload.articles.length, 50, 'full cap, not 45');
  assert.equal(payload.categoryCounts.disasters, 5);
});

test('news: requested categories survive an other-flood; duplicate URL keeps disaster copy', () => {
  const articles = [];
  for (let i = 0; i < 55; i += 1) {
    articles.push({
      title: 'Other ' + i, url: 'https://example.org/other-' + i, category: 'other',
      observedAt: iso(NOW - i * 60_000), source: 'BBC News RSS',
    });
  }
  for (const [index, category] of ['economy', 'health', 'cyber', 'science', 'energy', 'politics', 'conflict'].entries()) {
    articles.push({
      title: category + ' older', url: 'https://example.org/' + category, category,
      observedAt: iso(NOW - (120 + index) * 60_000), source: 'BBC News RSS',
    });
  }
  articles.push({
    title: 'Quake generic copy', url: 'https://example.org/quake', category: 'other',
    observedAt: iso(NOW - 10 * 60_000), source: 'BBC News RSS',
  });
  articles.push({
    title: 'Quake disaster copy', url: 'https://example.org/quake', category: 'disasters',
    observedAt: iso(NOW - 30 * 60_000), source: 'BBC News RSS',
  });
  const payload = normalizeNewsRefreshPayload({
    fetchedAtUtc: iso(NOW), status: 'partial', persistence: 'served_cache', articles,
  }, NOW);
  assert.equal(payload.articles.length, 50);
  for (const category of ['economy', 'health', 'cyber', 'science', 'energy', 'politics', 'conflict', 'disasters']) {
    assert.ok(payload.categoryCounts[category] >= 1, category + ' present');
  }
  const quake = payload.articles.find((article) => article.url.endsWith('/quake'));
  assert.equal(quake.category, 'disasters');
  assert.equal(quake.title, 'Quake disaster copy');
  const route = read('../app/api/news/route.ts');
  assert.match(route, /category: 'neq\.other'/, 'categorized rows reach the merge');
});

// --- News fallback: weak GDELT snapshot merges BBC instead of ending ------

function fallbackResponse(body, contentType = 'application/json') {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: true, status: 200,
    headers: { get: (name) => name.toLowerCase() === 'content-type' ? contentType : String(raw.length) },
    text: async () => raw,
  };
}
const bbcRss = `<?xml version="1.0"?><rss version="2.0"><channel>
<item><title>Earthquake strikes coastal region</title>
<link>https://www.bbc.com/news/world-999</link>
<pubDate>Fri, 01 Jan 2027 11:58:00 GMT</pubDate></item></channel></rss>`;

test('news fallback: stale GDELT snapshot merges BBC; BBC failure keeps labelled GDELT floor', async () => {
  const staleGdelt = { articles: [{
    title: 'Flood warning issued', url: 'https://example.org/flood',
    seendate: '20270101T090000Z', language: 'English', sourcecountry: 'US',
  }] };
  let calls = 0;
  const merged = await fetchLiveNewsFallback({
    now: NOW,
    fetchImpl: async () => {
      calls += 1;
      return calls === 1 ? fallbackResponse(staleGdelt) : fallbackResponse(bbcRss, 'application/rss+xml');
    },
  });
  assert.equal(calls, 2);
  assert.equal(merged.provider, 'GDELT DOC 2.0 + BBC News RSS');
  assert.equal(merged.payload.sourceCauseCode, 'GDELT_STALE_SNAPSHOT');
  assert.equal(merged.payload.articles.length, 2, 'both rows kept');

  calls = 0;
  const floor = await fetchLiveNewsFallback({
    now: NOW,
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return fallbackResponse(staleGdelt);
      throw Object.assign(new Error('boom'), { name: 'TimeoutError' });
    },
  });
  assert.equal(floor.usedFallback, true);
  assert.equal(floor.payload.articles.length, 1);
  assert.equal(floor.payload.sourceCauseCode, 'GDELT_STALE_SNAPSHOT');
  assert.equal(floor.payload.observationFreshness, 'stale', 'labelled, not dressed fresh');
});

// --- Markets: stale Binance ticker cannot pose as connected --------------

test('markets: stale/future Binance rows dropped, valid duplicate survives, Kraken fills', async () => {
  const rows = normalizeMarketTickers([
    { symbol: 'BTCUSDT', priceChangePercent: '1', closeTime: NOW - 2 * 3600_000 },
    { symbol: 'BTCUSDT', priceChangePercent: '2', closeTime: NOW - 60_000 },
    { symbol: 'ETHUSDT', priceChangePercent: '3', closeTime: NOW + 3600_000 },
  ], NOW);
  assert.deepEqual(rows.map((row) => [row.symbol, row.changePercent]), [['BTC', 2]]);

  const symbols = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'ADAUSDT', 'DOGEUSDT'];
  let calls = 0;
  const result = await fetchMarketTickersWithFallback({
    timeoutMs: 100,
    fetchImpl: async () => {
      calls += 1;
      if (calls <= 2) {
        return new Response(JSON.stringify(symbols.map((symbol) => ({
          symbol, priceChangePercent: '1', closeTime: Date.now() - 3 * 3600_000,
        }))), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        error: [],
        result: { XXBTZUSD: { o: '100', c: ['110'] }, XETHZUSD: { o: '100', c: ['90'] } },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });
  assert.ok(result.providers.includes('kraken'), 'stale Binance did not end the search');
  assert.equal(result.partial, true);
  assert.ok(result.missingSymbols.length > 0, 'missing coverage declared');
});

// --- Dollar: gold window integrity + debt YoY span ------------------------

test('dollar: invalid newest Kraken candle cannot pair old close with fresh asOf', async () => {
  const start = Math.floor(NOW / 1000) - 100 * 86400;
  const rows = Array.from({ length: 100 }, (_, i) => [start + i * 86400, 0, 0, 0, String(100 + i)]);
  rows.push([start + 100 * 86400, 0, 0, 0, '0']); // newest row invalid
  const { gold } = await fetchKrakenComponents({
    now: new Date(NOW),
    fetchImpl: async (url) => ({
      ok: true,
      json: async () => String(url).includes('OHLC')
        ? { error: [], result: { PAXGUSD: rows } }
        : { error: [], result: { USDTUSD: { c: ['1.0'] } } },
    }),
  });
  assert.equal(gold, null);
});

test('dollar: debt comparison far from one year is not labelled YoY', async () => {
  let calls = 0;
  const component = await fetchPublicDebtComponent({
    now: new Date(NOW),
    fetchImpl: async () => {
      calls += 1;
      return {
        ok: true,
        json: async () => ({
          data: [calls === 1
            ? { record_date: '2026-12-30', tot_pub_debt_out_amt: '110' }
            : { record_date: '2024-01-01', tot_pub_debt_out_amt: '100' }],
        }),
      };
    },
  });
  assert.equal(component, null);
});

// --- Vessels/aircraft: freshest wins the cap, stale snapshot labelled ----

test('vessels: fresh vessel beyond old input slice survives; snapshot freshness honest', () => {
  const feature = (ageMs) => ({
    geometry: { coordinates: [24.9, 60.1] },
    properties: { sog: 5, cog: 90, heading: 90, navStat: 0, timestampExternal: NOW - ageMs },
  });
  const features = Array.from({ length: 4500 }, () => feature(90 * 60_000));
  features.push(feature(60_000));
  const feed = normalizeVesselFeed({ features }, NOW);
  assert.equal(feed.observedAt, iso(NOW - 60_000));
  assert.equal(feed.freshness, 'live');
  const old = normalizeVesselFeed({ features: [feature(52 * 60_000)] }, NOW);
  assert.equal(old.freshness, 'recent');
  assert.equal(old.ageSeconds, 52 * 60);
  const route = read('../app/api/map/vessels/route.ts');
  assert.match(route, /fetchVesselFeed\('no-store'\)/, 'stale entry recovers synchronously');
  assert.match(route, /RECOVERY_GATE_MS = 60_000/);
  assert.match(route, /status: stale \? 'stale' : 'ok'/);
});

test('aircraft: freshest positions win the cap regardless of provider order', () => {
  const records = Array.from({ length: 700 }, (_, i) => ({
    lat: 32, lon: 35, track: 90, alt_baro: 10000, gs: 300, seen_pos: 240 - (i % 10),
  }));
  records.push({ lat: 33, lon: 36, track: 90, alt_baro: 10000, gs: 300, seen_pos: 0 });
  const feed = normalizeAircraftFeed({ now: NOW / 1000, ac: records }, NOW);
  assert.equal(feed.count, 600);
  assert.equal(feed.capped, true);
  assert.equal(feed.aircraft[0].observedAt, iso(NOW), 'freshest first');
  assert.ok(feed.aircraft.some((item) => item.lat === 33), 'fresh record not buried by order');
});

// --- Pi: future fallback row cannot top recent ---------------------------

test('pi: future-dated D1 fallback rows are dropped, operation-level dedupe in route', () => {
  const rows = filterD1FallbackRowsForRecentWindow(
    [
      { created_at: iso(NOW + 24 * 3600_000) },
      { created_at: iso(NOW - 3600_000) },
      { created_at: 'not-a-date' },
    ],
    [{ created_at: iso(NOW) }],
    24 * 3600_000,
    NOW,
  );
  assert.deepEqual(rows.map((row) => row.created_at), [iso(NOW - 3600_000)]);
  const route = read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /txid \+ ':' \+ operation/);
  assert.doesNotMatch(route, /localeCompare\(leftTime\)/);
});

// --- CISA: future additions, duplicates, frozen catalog ------------------

const kevEntry = (cveID, dateAdded, dueDate = '2027-06-01') => ({
  cveID, vendorProject: 'Vendor', product: 'Product',
  vulnerabilityName: 'Flaw ' + cveID, dateAdded,
  shortDescription: 'Description.', requiredAction: 'Apply updates.',
  dueDate, knownRansomwareCampaignUse: 'Unknown', forensicTriage: 'No', cwes: [],
});

test('cisa: future-dated and duplicate rows cannot bury or inflate the catalog', () => {
  const catalog = normalizeCisaKevCatalog({
    catalogVersion: '2027.01.01',
    dateReleased: '2027-01-01T00:00:00.000Z',
    count: 4,
    vulnerabilities: [
      kevEntry('CVE-2027-10001', '2027-12-31'),
      kevEntry('CVE-2026-10002', '2026-12-30'),
      kevEntry('CVE-2026-10002', '2026-12-31'),
      kevEntry('CVE-2026-10003', '2026-12-29'),
    ],
  }, 50, NOW);
  assert.equal(catalog.validatedCount, 2, 'future row dropped, duplicate merged');
  assert.equal(catalog.vulnerabilities[0].cveID, 'CVE-2026-10002');
  assert.equal(catalog.vulnerabilities[0].dateAdded, '2026-12-31', 'newest duplicate kept');
  assert.equal(isCisaKevCatalogStale('2026-12-01T00:00:00.000Z', NOW), true);
  assert.equal(isCisaKevCatalogStale('2026-12-31T16:00:17.783Z', NOW), false);
  const route = read('../app/api/cyber/kev/route.ts');
  assert.match(route, /isCisaKevCatalogStale\(catalogDateReleased\)/);
  assert.equal(
    read('../supabase/functions/cisa-kev-refresh/cisa-kev.mjs'),
    read('../lib/cisa-kev.mjs'),
    'edge writer parity kept',
  );
});

// --- Geoscience Australia: eleventh official source, live-only -----------

test('ga: origin_time UTC used, epicentral_time ignored, minor/hidden dropped', () => {
  const feature = (properties, coordinates = [172.58, -22.83]) => ({
    geometry: { coordinates }, properties,
  });
  const events = normalizeGaFeatures([
    feature({
      event_id: 'ga2027aanvfy', preferred_magnitude: 5.1, display_flag: 'Y',
      description: 'Southeast of Loyalty Islands, Pacific Ocean',
      origin_time: '2027-01-01T06:54:20.926Z',
      epicentral_time: '2027-01-01T18:54:20.926Z',
    }),
    feature({
      event_id: 'ga-minor', preferred_magnitude: 2.2, display_flag: 'Y',
      description: 'Near Mannum, SA', origin_time: '2027-01-01T00:00:00.000Z',
    }, [139.17, -34.89]),
    feature({
      event_id: 'ga-hidden', preferred_magnitude: 5.5, display_flag: 'N',
      description: 'Hidden', origin_time: '2027-01-01T00:00:00.000Z',
    }),
  ], NOW);
  assert.equal(events.length, 1);
  assert.equal(events[0].observedAt, '2027-01-01T06:54:20.926Z');
  assert.equal(DISASTER_SENSING.gaMinMagnitude, 4.0);
  const route = read('../app/api/global-sense/route.ts');
  assert.match(route, /earthquakes\.ga\.gov\.au\/geoserver\/earthquakes\/wfs/);
  assert.match(route, /key: 'ga', source: 'GA_Seismic'/);
  assert.match(route, /ga: 'live_only_not_persisted'/);
  assert.match(route, /ga: regionalStats\.ga\.available \? 'ok' : regionalStats\.ga\.cached \? 'cached' : 'unavailable'/);
  assert.match(read('../lib/global-sense-fetch.mjs'), /'earthquakes\.ga\.gov\.au'/);
});
