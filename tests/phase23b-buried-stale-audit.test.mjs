import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { reputationScore, weeklyLeaderboard, teamLeaderboard } from '../lib/reputation-teams.mjs';
import { selectDiversifiedListingRows } from '../lib/reputation-event-feed.mjs';
import { normalizeAutoSyncArticles, buildAutoSyncNotes, shouldAutoSync } from '../lib/obsidian/auto-sync.mjs';
import { createObservatorySnapshotNote } from '../lib/obsidian/pioneer-vault.mjs';
import { selectNewAlerts, ALERT_SEEN_LIMIT } from '../lib/alert-center.mjs';
import {
  normalizeKrakenMarketTickers,
  fetchMarketTickersWithFallback,
  MARKET_INDICATOR_SYMBOLS,
} from '../lib/market-indicators.mjs';
import { normalizeImoFeatures, DISASTER_SENSING } from '../lib/global-sense-normalization.mjs';
import { fetchBoundedJson } from '../lib/global-sense-fetch.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

// --- 1+2 reputation / leaderboard -------------------------------------------
test('23b reputation: newest-first diversified window, one creator cannot fill it', () => {
  const rows = [
    ...Array.from({ length: 600 }, (_, i) => ({ id: 'burst-' + i, creator_label: 'Burst' })),
    { id: 'other-1', creator_label: 'Other' },
    { id: 'third-1', creator_label: 'Third' },
  ];
  const { rows: selected, partial, cap } = selectDiversifiedListingRows(rows, 500);
  assert.equal(cap, 500);
  assert.equal(selected.length, 500);
  assert.equal(partial, true);
  assert.ok(selected.some((r) => r.id === 'other-1'));
  assert.ok(selected.some((r) => r.id === 'third-1'));
  const route = read('app/api/community/reputation/route.ts');
  assert.match(route, /created_at\.desc/);
  assert.match(route, /count=exact/);
  assert.match(route, /partial, truncated: partial/);
  assert.match(route, /eventTimeBasis: 'listing_created_at'/);
});

test('23b reputation: future events do not score, idempotency dedupes, team members unique', () => {
  const now = '2027-01-01T12:00:00Z';
  const events = [
    { piUid: 'a', kind: 'listing_published', verified: true, at: '2027-01-01T10:00:00Z', idempotencyKey: 'listing:1' },
    { piUid: 'a', kind: 'listing_published', verified: true, at: '2027-01-01T10:00:00Z', idempotencyKey: 'listing:1' },
    { piUid: 'a', kind: 'listing_published', verified: true, at: '2027-01-03T10:00:00Z', idempotencyKey: 'listing:future' },
  ];
  assert.deepEqual(reputationScore(events, { now }), { points: 8, countedEvents: 1, issued: true });
  const board = weeklyLeaderboard(events, '2026-12-28T00:00:00Z', 20, { now });
  assert.equal(board[0].points, 8);
  assert.equal(board[0].events, 1);
  const teams = teamLeaderboard(
    [{ id: 't', name: 'T', memberPiUids: ['a', 'a', 'a'] }], events, '2026-12-28T00:00:00Z', 20, { now });
  assert.equal(teams[0].points, 8);
  assert.equal(teams[0].members, 1);
});

// --- 3 marketplace offers ----------------------------------------------------
test('23b marketplace browse: total/partial disclosed, category round-robin, client shows it', () => {
  const fn = read('supabase/functions/agent-workbench/index.ts');
  assert.match(fn, /count: "exact"/);
  assert.match(fn, /diversifyListingsByCategory/);
  assert.match(fn, /total, partial, limit: MARKETPLACE_BROWSE_LIMIT/);
  const panel = read('components/AgentMarketplacePanel.tsx');
  assert.match(panel, /marketCoverage\?\.partial/);
  assert.match(panel, /Partial coverage/);
});

// --- 4+5+6 Obsidian ----------------------------------------------------------
test('23b obsidian: every regional disaster source files as disaster, not news', () => {
  const nowMs = Date.parse('2027-01-01T12:00:00Z');
  for (const sourceKey of ['noaa', 'geonet', 'ingv', 'bmkg', 'jma', 'afad', 'ga', 'imo']) {
    const [article] = normalizeAutoSyncArticles({
      articles: [{ title: 'Quake ' + sourceKey, sourceKey, source: sourceKey, category: 'news', publishedAt: '2027-01-01T11:00:00Z' }],
    }, nowMs);
    assert.equal(article.isDisaster, true, sourceKey);
  }
  for (const source of ['NOAA National Weather Service', 'GeoNet', 'INGV', 'BMKG', 'JMA', 'AFAD', 'Geoscience Australia', 'Icelandic Meteorological Office']) {
    const [article] = normalizeAutoSyncArticles({
      articles: [{ title: 'Event', source, category: 'news', publishedAt: '2027-01-01T11:00:00Z' }],
    }, nowMs);
    assert.equal(article.isDisaster, true, source);
  }
});

test('23b obsidian: future items lose their date, stale newest is labelled, future lastSync is due', () => {
  const now = new Date('2027-01-01T12:00:00Z');
  const articles = normalizeAutoSyncArticles({
    articles: [
      { title: 'Future', source: 'X', publishedAt: '2027-01-02T12:00:00Z' },
      { title: 'Real newest', source: 'X', publishedAt: '2027-01-01T11:00:00Z' },
    ],
  }, now.getTime());
  assert.equal(articles[0].title, 'Real newest');
  assert.equal(articles.find((a) => a.title === 'Future').publishedMs, null);

  const notes = buildAutoSyncNotes({
    newsPayload: { status: 'ok', articles: [{ title: 'Old', source: 'X', publishedAt: '2026-12-30T00:00:00Z' }] },
    heartbeat: null, now,
  });
  assert.match(notes.map((n) => n.body).join('\n'), /stale: newest item is over 12h old/);
  assert.equal(shouldAutoSync(now.getTime() + 60 * 60 * 1000, now.getTime()), true);
});

test('23b obsidian snapshot: NOAA + regional + IMO keys appear with real status', () => {
  const note = createObservatorySnapshotNote({
    sources: { usgs: 3, noaa: 2, geonet: 1, ingv: 0, bmkg: 1, jma: 0, afad: 0, ga: 0, imo: 0 },
    sourceStatus: { usgs: 'ok', noaa: 'ok', geonet: 'ok', ingv: 'unavailable', bmkg: 'ok', jma: 'ok', afad: 'ok', ga: 'ok', imo: 'ok' },
    metrics: {},
  }, '2027-01-01T12:00:00Z');
  for (const key of ['noaa', 'geonet', 'ingv', 'bmkg', 'jma', 'afad', 'ga', 'imo']) {
    assert.match(note.body, new RegExp('- ' + key + ': \\d+ records'), key);
  }
  assert.match(note.body, /- noaa: 2 records — live/);
});

// --- 7+8 alert center --------------------------------------------------------
const prefs = { enabled: true, minSeverity: 5 };
const sig = (id, sev, occurredAtIso) => ({ id, magnitudeOrSeverity: sev, title: id, occurredAtIso });

test('23b alerts: empty first poll still primes, next genuine event alerts', () => {
  const nowMs = Date.parse('2027-01-01T12:00:00Z');
  const first = selectNewAlerts([], [], prefs, { primed: false, nowMs });
  assert.equal(first.primed, true);
  assert.equal(first.nextPrimed, true);
  const second = selectNewAlerts(
    [sig('new', 7, '2027-01-01T11:30:00Z')], first.nextSeen, prefs,
    { primed: first.nextPrimed, nowMs });
  assert.deepEqual(second.alerts.map((a) => a.id), ['new']);
});

test('23b alerts: duplicate ids alert once, old re-entering signal does not alert as new', () => {
  const nowMs = Date.parse('2027-01-01T12:00:00Z');
  const dup = selectNewAlerts(
    [sig('x', 7, '2027-01-01T11:00:00Z'), sig('x', 7, '2027-01-01T11:00:00Z')],
    ['seed'], prefs, { primed: true, nowMs });
  assert.equal(dup.alerts.length, 1);
  const old = selectNewAlerts(
    [sig('ancient', 9, '2026-12-20T00:00:00Z')], ['seed'], prefs, { primed: true, nowMs });
  assert.equal(old.alerts.length, 0);
});

test('23b alerts: seen cap evicts absent ids before still-present ones', () => {
  const nowMs = Date.parse('2027-01-01T12:00:00Z');
  const seen = Array.from({ length: ALERT_SEEN_LIMIT }, (_, i) => 'old-' + i);
  const present = sig('old-0', 7, '2027-01-01T11:00:00Z');
  const fresh = sig('fresh', 7, '2027-01-01T11:30:00Z');
  const result = selectNewAlerts([present, fresh], seen, prefs, { primed: true, nowMs });
  assert.ok(result.nextSeen.includes('old-0'), 'still-present id retained');
  assert.ok(result.nextSeen.includes('fresh'));
  assert.equal(result.nextSeen.length, ALERT_SEEN_LIMIT);
  const again = selectNewAlerts([present], result.nextSeen, prefs, { primed: true, nowMs });
  assert.equal(again.alerts.length, 0, 'no re-alert while still in snapshot');
});

test('23b alerts panel: remainder summarized, primed flag persisted', () => {
  const panel = read('components/AlertCenterPanel.tsx');
  assert.match(panel, /ALERT_PRIMED_KEY/);
  assert.match(panel, /alerts\.slice\(3\)/);
  assert.match(panel, /حدث جديد آخر/);
});

// --- 9+10 market indicators --------------------------------------------------
test('23b markets: Kraken rows labelled since-midnight-UTC, incl. just after midnight', () => {
  const rows = normalizeKrakenMarketTickers(
    { error: [], result: { XXBTZUSD: { o: '100', c: ['100.1', '1'] } } },
    '2027-01-01T00:05:00.000Z');
  assert.equal(rows[0].window, 'since_midnight_utc');
  assert.equal(rows[0].provider, 'kraken');
  assert.equal(rows[0].observedBasis, 'fetch_time_no_provider_timestamp');
  const route = read('app/api/market-indicators/route.ts');
  assert.match(route, /since midnight UTC, not rolling 24h/);
  assert.match(route, /'mixed'/);
  assert.match(route, /oldestObservedAtUtc/);
});

test('23b markets: oldest observation disclosed, wide spread is partial', async () => {
  const staleClose = Date.now() - 14 * 60 * 1000;
  const result = await fetchMarketTickersWithFallback({
    timeoutMs: 100,
    fetchImpl: async (input) => {
      const url = new URL(input);
      if (url.hostname.includes('binance')) {
        return new Response(JSON.stringify([
          { symbol: 'BTCUSDT', priceChangePercent: '1', closeTime: staleClose },
        ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.hostname === 'api.kraken.com') {
        return new Response(JSON.stringify({
          error: [],
          result: Object.fromEntries(
            ['XETHZUSD', 'BNBUSD', 'SOLUSD', 'XXRPZUSD', 'ADAUSD', 'XDGUSD']
              .map((pair) => [pair, { o: '100', c: ['101', '1'] }])),
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('nope', { status: 503 });
    },
  });
  assert.equal(result.markets.length, MARKET_INDICATOR_SYMBOLS.length);
  assert.equal(result.oldestObservedAtUtc, new Date(staleClose).toISOString());
  assert.ok(result.observationSpreadMs >= 14 * 60 * 1000);
  assert.deepEqual([...result.windows].sort(), ['24h', 'since_midnight_utc']);
});

// --- 12th source: IMO Iceland -------------------------------------------------
test('23b IMO: parses GeoJSON, drops non-earthquake, labels automatic preliminary', () => {
  const now = Date.parse('2027-01-01T12:00:00Z');
  const feature = (props) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [-17.43, 64.65] },
    properties: props,
  });
  const records = normalizeImoFeatures([
    feature({ event_id: 'IMO1', time: '2027-01-01T10:00:00Z', magnitude: 4.6, region: 'Bárðarbunga', type: 'earthquake', evaluation_mode: 'automatic' }),
    feature({ event_id: 'IMO2', time: '2027-01-01T09:00:00Z', magnitude: 5.1, region: 'Reykjanes', type: 'not locatable', evaluation_mode: 'manual' }),
    feature({ event_id: 'IMO3', time: '2027-01-01T08:00:00Z', magnitude: 3.2, region: 'Small', type: 'earthquake', evaluation_mode: 'manual' }),
    feature({ event_id: 'IMO4', time: '2026-12-20T08:00:00Z', magnitude: 5.4, region: 'Old', type: 'earthquake', evaluation_mode: 'manual' }),
  ], now);
  assert.equal(records.length, 1);
  assert.equal(records[0].id, 'IMO1');
  assert.equal(records[0].lat, 64.65);
  assert.equal(records[0].lng, -17.43);
  assert.match(records[0].title, /preliminary \(automatic evaluation\)/);
  assert.equal(DISASTER_SENSING.imoMinMagnitude, 4.0);
});

test('23b IMO: allowlisted host, route wires live-only with CC BY attribution', async () => {
  const blocked = await fetchBoundedJson('https://evil.example/quakes', {
    fetchImpl: async () => { throw new Error('must not fetch'); },
  });
  assert.equal(blocked.reason, 'host_not_allowed');
  const ok = await fetchBoundedJson('https://api.vedur.is/quakes/events?size_min=4', {
    fetchImpl: async () => new Response(JSON.stringify({ type: 'FeatureCollection', features: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }),
  });
  assert.equal(ok.ok, true);
  const route = read('app/api/global-sense/route.ts');
  assert.match(route, /api\.vedur\.is\/quakes\/events/);
  assert.match(route, /imo: regionalStats\.imo\.available/);
  assert.match(route, /CC BY 4\.0, downloaded/);
  assert.match(route, /imo: 'live_only_not_persisted'/);
  assert.match(route, /imoCount: regionalStats\.imo\.count/);
});
// CI rerun marker: preview smoke failed transiently while preview served 200.
