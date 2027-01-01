import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeNewsRefreshPayload, mergeDisasterNewsArticles } from '../lib/news-refresh-response.mjs';
import {
  normalizeUsgsFeatures,
  normalizeNoaText,
  toDisasterNewsArticles,
  DISASTER_SENSING,
} from '../lib/global-sense-normalization.mjs';
import { fetchBoundedTextWithRetry } from '../lib/global-sense-fetch.mjs';
import {
  dedupeHazardRows,
  annotateSourceFreshness,
  intelligenceOverviewCacheControl,
} from '../lib/intelligence-overview.mjs';
import { fetchFxBasketComponent, fetchKrakenComponents } from '../lib/dollar-stress-index.mjs';
import { createForecastEventsFromSignals } from '../lib/global-signal-analysis.mjs';
import { normalizeVesselFeed } from '../lib/map/vessel-feed.mjs';

const NOW = Date.parse('2027-01-01T11:00:00.000Z');
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('news: same-story title duplicates cannot occupy both reserved category seats', () => {
  // Live 2027-01-01: one Ghanamma story under two URLs held both health
  // seats. The distinct second health story must survive instead.
  const article = (title, url, category, observedAt) => ({
    title, url, category, publishedAt: null, observedAt, source: 'GDELT DOC 2.0',
  });
  const payload = normalizeNewsRefreshPayload({
    fetchedAtUtc: new Date(NOW).toISOString(), status: 'ok', persistence: 'served_cache',
    articles: [
      article('Beyond Disease Control – Ghanamma . com', 'https://www.ghanamma.com/2027/01/01/story-73/', 'health', '2027-01-01T08:00:00.000Z'),
      article('Beyond Disease Control – Ghanamma . com', 'https://www.ghanamma.com/2027/01/01/story-67/', 'health', '2027-01-01T06:30:00.000Z'),
      article('Distinct outbreak bulletin', 'https://www.ghanamma.com/2027/01/01/other/', 'health', '2027-01-01T05:00:00.000Z'),
    ],
  }, NOW);
  const titles = payload.articles.map((a) => a.title);
  assert.equal(titles.filter((t) => t.includes('Beyond Disease')).length, 1);
  assert.ok(titles.some((t) => t.includes('Distinct outbreak')));
  // Newest copy wins.
  assert.ok(payload.articles.some((a) => a.url.includes('story-73')));
});

test('news: disaster merge cannot dress a stale cache as fresh (age 0)', () => {
  // Live 2027-01-01: USGS articles stamped observedAt=fetch time made
  // latestObservedAtUtc == fetchedAtUtc. Provider revision time is used.
  const [record] = normalizeUsgsFeatures([{
    id: 'us7000test',
    properties: {
      mag: 5.0, place: 'Test Islands', title: 'M 5.0 - Test Islands',
      time: NOW - 4 * 3600000, updated: NOW - 3 * 3600000,
      url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000test',
    },
    geometry: { coordinates: [170, -20, 10] },
  }], NOW);
  assert.equal(record.updatedAt, new Date(NOW - 3 * 3600000).toISOString());
  const [article] = toDisasterNewsArticles([record], NOW);
  assert.equal(article.observedAt, new Date(NOW - 3 * 3600000).toISOString());

  const staleCache = normalizeNewsRefreshPayload({
    fetchedAtUtc: new Date(NOW).toISOString(), status: 'ok', persistence: 'served_cache',
    articles: [{
      title: 'Old cached story', url: 'https://www.bbc.co.uk/news/articles/old',
      category: 'other', publishedAt: '2027-01-01T06:00:00.000Z',
      observedAt: '2027-01-01T06:05:00.000Z', source: 'BBC News — World',
    }],
  }, NOW);
  const merged = mergeDisasterNewsArticles(staleCache, [article], NOW);
  assert.equal(merged.observationFreshness, 'stale');
  assert.ok(merged.observationAgeSeconds >= 3 * 3600 - 60);
});

test('NOA Greece FDSN text: strict header parsing, UTC, earthquake-only, M4+ window', () => {
  const text = [
    '#EventID|Time|Latitude|Longitude|Depth/km|Author|Catalog|Contributor|ContributorID|MagType|Magnitude|MagAuthor|EventLocationName|EventType',
    'noa2027aaqfy|2027-01-01T08:11:51.121481|36.693420|21.418762|10.75|M.A| |NOAIG|noa2027aaqfy|MLh|4.269|M.A|Southern Greece|earthquake',
    'noa-small|2027-01-01T09:00:00|37.0|22.0|5|A||NOAIG|noa-small|ML|3.2|A|Southern Greece|earthquake',
    'noa-blast|2027-01-01T09:30:00|37.0|22.0|1|A||NOAIG|noa-blast|ML|4.5|A|Quarry|quarry blast',
    'noa-old|2026-12-20T09:30:00|37.0|22.0|1|A||NOAIG|noa-old|ML|4.5|A|Crete|earthquake',
    'garbage row without pipes',
  ].join('\n');
  const records = normalizeNoaText(text, NOW);
  assert.equal(records.length, 1);
  assert.equal(records[0].id, 'noa2027aaqfy');
  assert.equal(records[0].observedAt, '2027-01-01T08:11:51.121Z');
  assert.equal(records[0].place, 'Southern Greece, Greece');
  assert.equal(DISASTER_SENSING.noaMinMagnitude, 4.0);
  assert.deepEqual(normalizeNoaText('', NOW), []);
  assert.deepEqual(normalizeNoaText('<html>error</html>', NOW), []);
});

test('bounded text fetch: allowlisted host only, byte cap enforced', async () => {
  const ok = await fetchBoundedTextWithRetry(
    'https://eida.gein.noa.gr/fdsnws/event/1/query?format=text',
    {
      timeoutMs: 1000, maxResponseBytes: 100000,
      fetchImpl: async () => ({
        ok: true, status: 200,
        headers: { get: () => null },
        text: async () => '#EventID|Time\n',
      }),
    },
  );
  assert.equal(ok.ok, true);
  assert.match(ok.data, /#EventID/);
  const blocked = await fetchBoundedTextWithRetry('https://example.com/x', {
    timeoutMs: 1000, maxResponseBytes: 100000,
    fetchImpl: async () => { throw new Error('must not be called'); },
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'host_not_allowed');
});

test('intelligence hazards: USGS+GDACS duplicates of one quake fill one slot', () => {
  const rows = [
    { id: '1', hazard_type: 'earthquake', title: 'M 4.6 - Tonga', latitude: -20.3165, longitude: -177.6007, occurred_at: '2027-01-01T08:21:52.777Z' },
    { id: '2', hazard_type: 'earthquake', title: 'Earthquake in Fiji', latitude: -20.32, longitude: -177.6, occurred_at: '2027-01-01T08:21:52Z' },
    { id: '3', hazard_type: 'flood', title: 'Flood in Seychelles', latitude: -4.6, longitude: 55.4, occurred_at: '2027-01-01T07:00:00Z' },
    { id: '4', hazard_type: 'earthquake', title: 'M 5.0 - Loyalty Islands', latitude: -21.5, longitude: 169.5, occurred_at: '2027-01-01T06:54:15Z' },
  ];
  const deduped = dedupeHazardRows(rows, 6);
  assert.equal(deduped.length, 3);
  assert.ok(deduped.some((row) => row.hazard_type === 'flood'));
});

test('intelligence sources: silent or errored sources are stale, partial never CDN-cached', () => {
  const [fresh, silent, errored, missing] = annotateSourceFreshness([
    { source_key: 'a', last_success_at: '2027-01-01T10:58:00Z', last_error_at: null },
    { source_key: 'b', last_success_at: '2026-12-31T20:00:00Z', last_error_at: null },
    { source_key: 'c', last_success_at: '2027-01-01T10:00:00Z', last_error_at: '2027-01-01T10:30:00Z' },
    { source_key: 'd', last_success_at: null, last_error_at: null },
  ], NOW);
  assert.equal(fresh.stale, false);
  assert.equal(fresh.lastSuccessAgeSeconds, 120);
  assert.equal(silent.stale, true);
  assert.equal(errored.stale, true);
  assert.equal(missing.stale, true);
  assert.match(intelligenceOverviewCacheControl({ status: 'connected', unavailableCount: 0 }), /s-maxage=60/);
  assert.equal(intelligenceOverviewCacheControl({ status: 'partial', unavailableCount: 1 }), 'no-store');
});

test('dollar gold: calendar-span windows, gaps cannot stretch a 30d label', async () => {
  const day = 86400;
  const last = Math.floor(NOW / 1000 / day) * day;
  // Daily candles for 100 days, then a 10-day hole before the 30d target:
  // the 30d comparison must be dropped, not silently taken from 40d ago.
  const rows = [];
  for (let i = 100; i >= 41; i -= 1) rows.push([last - i * day, 0, 0, 0, '2000', 0, 0, 0]);
  for (let i = 20; i >= 0; i -= 1) rows.push([last - i * day, 0, 0, 0, '2100', 0, 0, 0]);
  const fetchImpl = async (url) => ({
    ok: true,
    json: async () => String(url).includes('OHLC')
      ? { error: [], result: { PAXGUSD: rows } }
      : { error: [], result: { USDTUSD: { c: ['0.999'] } } },
  });
  const { gold, stablecoinPar } = await fetchKrakenComponents({ fetchImpl, now: new Date(NOW) });
  assert.equal(gold.inputs.goldProxyChange30dPercent, null);
  assert.equal(gold.inputs.window30dFrom, null);
  assert.notEqual(gold.inputs.goldProxyChange90dPercent, null);
  assert.equal(stablecoinPar.observedBasis, 'fetch_time_no_provider_timestamp');
});

test('dollar FX: comparison date across a publishing gap is not labelled 30d', async () => {
  const rates = {};
  // Latest 2026-12-31, dense recent week, then nothing until 2026-10-01.
  for (let i = 0; i < 7; i += 1) {
    rates[new Date(Date.parse('2026-12-31') - i * 86400000).toISOString().slice(0, 10)] =
      { EUR: 0.85, GBP: 0.74, JPY: 155, CHF: 0.88, CNY: 7.2, CAD: 1.4, AUD: 1.55 };
  }
  for (let i = 0; i < 20; i += 1) {
    rates[new Date(Date.parse('2026-10-01') - i * 86400000).toISOString().slice(0, 10)] =
      { EUR: 0.86, GBP: 0.75, JPY: 150, CHF: 0.89, CNY: 7.1, CAD: 1.38, AUD: 1.52 };
  }
  const component = await fetchFxBasketComponent({
    now: new Date(NOW),
    fetchImpl: async () => ({ ok: true, json: async () => ({ rates }) }),
  });
  // 30d comparison would land in the gap (nearest older is ~61d before
  // latest) so it is dropped; the 90d comparison is within tolerance.
  assert.equal(component.inputs.usdDepreciation30dPercent, null);
  assert.equal(component.inputs.window30dFrom, null);
  assert.notEqual(component.inputs.usdDepreciation90dPercent, null);
});

test('scenario signals: official grades, categorical severity, future rejected', () => {
  const base = {
    category: 'natural_hazard', title: 'Tornado Warning', locationName: 'Santa Barbara, CA',
    lat: 34.45, lng: -120.45, magnitudeOrSeverity: 0,
    severityLabel: 'NOAA NWS Extreme · Tornado Warning · certainty Observed',
    publishedAtIso: '2027-01-01T10:51:00.000Z', occurredAtIso: '2027-01-01T10:51:00.000Z',
    epistemicTier: 'documented',
  };
  const [noaa] = createForecastEventsFromSignals([{ ...base, id: 'n1', source: 'NOAA_NWS' }], NOW);
  assert.equal(noaa.reliabilityGrade, 'A1');
  // Extreme categorical severity drives a materially larger delta than 0.
  assert.ok(noaa.scenarioDelta.fragility > 5);
  const [noa] = createForecastEventsFromSignals([{
    ...base, id: 'g1', source: 'NOA_Seismic', category: 'seismic',
    magnitudeOrSeverity: 4.3, severityLabel: 'M4.3 · NOA Greece',
  }], NOW);
  assert.equal(noa.reliabilityGrade, 'B2');
  const future = createForecastEventsFromSignals([{
    ...base, id: 'f1', source: 'NOAA_NWS',
    publishedAtIso: '2027-01-01T12:00:00.000Z', occurredAtIso: '2027-01-01T12:00:00.000Z',
  }], NOW);
  assert.equal(future.length, 0);
});

test('vessels: one future-stamped report cannot mask a stale snapshot', () => {
  const feature = (observedMs) => ({
    geometry: { coordinates: [24.9, 60.1] },
    properties: { timestampExternal: observedMs, sog: 5, cog: 90, heading: 90, navStat: 0 },
  });
  const feed = normalizeVesselFeed({
    features: [feature(NOW - 50 * 60000), feature(NOW + 4 * 60000)],
  }, NOW);
  assert.equal(feed.count, 1);
  assert.equal(feed.ageSeconds, 50 * 60);
  assert.equal(feed.freshness, 'recent');
});

test('routes wire the phase24b honesty contracts', async () => {
  const [kev, pi, reputation, sense] = await Promise.all([
    read('../app/api/cyber/kev/route.ts'),
    read('../app/api/pi/mainnet-activity/route.ts'),
    read('../app/api/community/reputation/route.ts'),
    read('../app/api/global-sense/route.ts'),
  ]);
  assert.match(kev, /known_ransomware_campaign_use=eq\.Known/);
  assert.match(kev, /returnedRansomwareCount/);
  assert.match(pi, /ledgerAgeSeconds/);
  assert.match(pi, /ledgerAgeSeconds > 120/);
  // Private snapshot marker must stay out of the public response.
  assert.doesNotMatch(pi.slice(pi.lastIndexOf('return NextResponse.json({')), /snapshot_refreshed_at_utc/);
  assert.match(reputation, /degraded: true \},\n      \{ headers: \{ 'Cache-Control': 'no-store' \} \}/);
  assert.match(sense, /normalizeNoaText/);
  assert.match(sense, /noaCount: regionalStats\.noa\.count/);
});
