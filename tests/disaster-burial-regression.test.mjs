import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  normalizeNoaaAlerts,
  normalizeGdacsFeatures,
  normalizeEonetEvents,
  normalizeEmscFeatures,
  rankDisasterSignals,
  selectSeismicRecords,
} from '../lib/global-sense-normalization.mjs';
import { normalizeNewsRefreshPayload, mergeDisasterNewsArticles } from '../lib/news-refresh-response.mjs';
import { fetchCachedHazards } from '../lib/global-sense-cache.mjs';
import { mergeDisasterArchive, rankArchiveRecords } from '../lib/disaster-archive.mjs';

// Regression suite for the "important event buried" audit class:
// duplicate NOAA flood warnings led the list with an M6.0 at rank 9,
// GDACS returned 18/20 duplicate earthquakes, EMSC/EONET caps evicted
// significant events, prominent quakes were ordered by recency only,
// NOAA was missing from the HUD, the snapshot ordered by fetch time,
// and news showed disasters=0 on an M6.0 day.
const NOW = Date.parse('2026-12-31T13:00:00Z');
const HOUR = 3600000;

function noaaAlert(id, overrides = {}) {
  return {
    id: `https://api.weather.gov/alerts/${id}`,
    geometry: { type: 'Polygon', coordinates: [[[-97.5, 35.4], [-97.4, 35.4], [-97.4, 35.5], [-97.5, 35.5], [-97.5, 35.4]]] },
    properties: {
      '@id': `https://api.weather.gov/alerts/${id}`,
      id, status: 'Actual', messageType: 'Alert', severity: 'Severe',
      urgency: 'Immediate', certainty: 'Observed', event: 'Flood Warning',
      headline: `Flood Warning for County ${id}`, areaDesc: `County ${id}`,
      senderName: 'NWS Norman OK',
      onset: new Date(NOW - HOUR).toISOString(),
      expires: new Date(NOW + 6 * HOUR).toISOString(),
      ...overrides,
    },
  };
}

test('NOAA: near-identical county flood warnings collapse to <=3 pins with grouped count', () => {
  const floods = Array.from({ length: 8 }, (_, i) => noaaAlert(`flood-${i}`));
  const tornado = noaaAlert('tornado-1', { event: 'Tornado Warning', severity: 'Extreme', senderName: 'NWS Tulsa OK' });
  const records = normalizeNoaaAlerts([...floods, tornado], NOW, 20);
  const floodPins = records.filter((r) => r.event === 'Flood Warning');
  assert.ok(floodPins.length <= 3, `expected <=3 flood pins, got ${floodPins.length}`);
  assert.equal(floodPins[0].groupedCount, 8);
  assert.ok(records.some((r) => r.event === 'Tornado Warning'));
});

test('ranking: eight duplicate flood warnings cannot bury a fresh M6.0', () => {
  const floods = Array.from({ length: 8 }, (_, i) => ({
    id: `noaa-flood-${i}`, source: 'NOAA_NWS', category: 'natural_hazard',
    title: `Flood Warning for County ${i}`, magnitudeOrSeverity: 0,
    severityLabel: 'NOAA NWS Severe · Flood Warning · certainty Observed',
    occurredAtIso: new Date(NOW - HOUR).toISOString(),
  }));
  const quake = {
    id: 'usgs-us7000u9hv', source: 'USGS_Seismic', category: 'seismic',
    title: 'M 6.0 - 144 km S of Boyolangu, Indonesia', magnitudeOrSeverity: 6.0,
    severityLabel: 'M6', occurredAtIso: new Date(NOW - 9 * HOUR).toISOString(),
  };
  const ranked = rankDisasterSignals([...floods, quake], NOW);
  const quakeRank = ranked.findIndex((s) => s.id === quake.id);
  assert.ok(quakeRank <= 2, `M6.0 ranked ${quakeRank + 1}, expected top 3`);
});

function gdacsFeature(eventid, eventtype, hoursAgo, overrides = {}) {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [20, 5] },
    properties: {
      eventid, episodeid: 1, eventtype, name: `${eventtype} ${eventid}`,
      alertlevel: 'Green', iscurrent: 'true',
      fromdate: new Date(NOW - hoursAgo * HOUR).toISOString().slice(0, 19),
      todate: new Date(NOW - hoursAgo * HOUR).toISOString().slice(0, 19),
      datemodified: new Date(NOW - HOUR).toISOString().slice(0, 19),
      country: 'Example',
      severitydata: { severity: 5, severitytext: 'x', severityunit: 'M' },
      ...overrides,
    },
  };
}

test('GDACS: 18 duplicate earthquakes cannot evict distinct hazard types from the cap', () => {
  const quakes = Array.from({ length: 18 }, (_, i) => gdacsFeature(2000 + i, 'EQ', i + 1));
  const flood = gdacsFeature(3001, 'FL', 30);
  const cyclone = gdacsFeature(3002, 'TC', 40);
  const records = normalizeGdacsFeatures([...quakes, flood, cyclone], NOW, 20);
  assert.equal(records.length, 20);
  assert.ok(records.some((r) => r.eventType === 'FL'), 'flood evicted');
  assert.ok(records.some((r) => r.eventType === 'TC'), 'cyclone evicted');
  const firstTen = records.slice(0, 10);
  assert.ok(firstTen.filter((r) => r.eventType === 'EQ').length <= 10);
});

test('GDACS: multiple episodes of one event collapse to a single row', () => {
  const episodes = [1, 2, 3].map((episodeid) => gdacsFeature(4001, 'EQ', 5, { episodeid }));
  const records = normalizeGdacsFeatures(episodes, NOW, 20);
  assert.equal(records.length, 1);
  assert.equal(records[0].eventId, '4001');
});

test('EMSC cap: significance-aware selection keeps the bigger quake over newer smaller ones', () => {
  const mk = (id, mag, hoursAgo) => ({
    id, geometry: { coordinates: [114, -8, 10] },
    properties: { time: new Date(NOW - hoursAgo * HOUR).toISOString(), mag, flynn_region: id, unid: id },
  });
  const records = normalizeEmscFeatures([
    mk('big-60', 6.0, 9),
    ...Array.from({ length: 10 }, (_, i) => mk(`newer-56-${i}`, 5.6, i * 0.1)),
  ], NOW, 5);
  assert.equal(records[0].id, 'big-60');
});

test('prominent ordering: M6.0 hours old outranks fresh M5.6 (significance + recency)', () => {
  const records = selectSeismicRecords([
    { id: 'fresh-56', magnitude: 5.6, observedAt: new Date(NOW).toISOString() },
    { id: 'big-60', magnitude: 6.0, observedAt: new Date(NOW - 9 * HOUR).toISOString() },
  ], 2, NOW);
  assert.equal(records[0].id, 'big-60');
});

test('EONET cap: life-safety categories lead rounds, wildfire burst cannot fill the cap', () => {
  const mk = (id, category, hoursAgo) => ({
    id, title: `${category} ${id}`, link: `https://eonet.gsfc.nasa.gov/api/v3/events/${id}`,
    categories: [{ title: category }],
    geometry: [{ type: 'Point', coordinates: [10, 20], date: new Date(NOW - hoursAgo * HOUR).toISOString() }],
  });
  const events = [
    ...Array.from({ length: 30 }, (_, i) => mk(`fire${i}`, 'Wildfires', i + 1)),
    mk('flood0', 'Floods', 50),
    mk('volcano0', 'Volcanoes', 60),
    mk('storm0', 'Severe Storms', 70),
  ];
  const records = normalizeEonetEvents(events, NOW, 8);
  assert.equal(records.length, 8);
  for (const category of ['Floods', 'Volcanoes', 'Severe Storms']) {
    assert.ok(records.some((r) => r.categoryTitle === category), `${category} evicted`);
  }
  assert.notEqual(records[0].categoryTitle, 'Wildfires');
});

test('HUD lists NOAA NWS among source rows', async () => {
  const hud = await readFile(new URL('../components/MapSignalHud.tsx', import.meta.url), 'utf8');
  assert.match(hud, /\{ key: 'noaa', label: 'NOAA NWS'/);
});

test('snapshot cache ranks by occurrence/significance, not fetch order', async () => {
  const row = (overrides) => ({
    source_key: 'nasa-eonet', external_id: 'EONET_X', title: 'Stale fire',
    severity_label: 'Unrated (NASA EONET)', hazard_type: 'wildfire', magnitude: null,
    latitude: 1, longitude: 2, location_label: 'Somewhere',
    occurred_at: new Date(NOW - 40 * HOUR).toISOString(),
    observed_at: new Date(NOW - 10 * 60000).toISOString(),
    source_url: 'https://eonet.gsfc.nasa.gov/api/v3/events/EONET_X',
    ...overrides,
  });
  const stale = Array.from({ length: 60 }, (_, i) => row({ external_id: `EONET_${i}` }));
  const quake = row({
    source_key: 'usgs-earthquakes', external_id: 'us7000u9hv',
    title: 'M 6.0 - 144 km S of Boyolangu, Indonesia', severity_label: 'M6',
    hazard_type: 'earthquake', magnitude: 6.0,
    occurred_at: new Date(NOW - 9 * HOUR).toISOString(),
    observed_at: new Date(NOW - 3 * HOUR).toISOString(),
    source_url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000u9hv',
  });
  const rows = await fetchCachedHazards({
    baseUrl: 'https://zbnhrfndkonltgvwsiev.supabase.co',
    headers: { apikey: 'test' },
    now: NOW,
    fetchImpl: async () => ({ ok: true, json: async () => [...stale, quake] }),
  });
  assert.ok(rows.some((r) => r.externalId === 'us7000u9hv'), 'M6.0 sliced out of snapshot');
  assert.equal(rows[0].externalId, 'us7000u9hv');
});

test('snapshot migration orders by occurrence significance with per-source cap', async () => {
  const sql = await readFile(
    new URL('../supabase/migrations/20270101040000_public_recent_map_hazards_occurrence_ranking.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /drop function if exists public\.get_recent_public_map_hazards\(\)/);
  assert.match(sql, /significance_score desc/);
  assert.match(sql, /occurred_at desc/);
  assert.match(sql, /source_rank > 25/);
  assert.doesNotMatch(sql, /order by h\.observed_at desc/);
  assert.match(sql, /security invoker/);
});

test('news cap reserves disaster slots: 50 newer stories cannot zero out disasters', () => {
  const stories = Array.from({ length: 60 }, (_, i) => ({
    title: `Story ${i}`, url: `https://www.bbc.co.uk/news/articles/story-${i}`,
    category: 'politics',
    publishedAt: new Date(NOW - i * 60000).toISOString(),
    observedAt: new Date(NOW - i * 60000).toISOString(),
    source: 'BBC News — World',
  }));
  const payload = normalizeNewsRefreshPayload({
    fetchedAtUtc: new Date(NOW).toISOString(), status: 'ok', persistence: 'served_cache',
    articles: stories,
  }, NOW);
  const merged = mergeDisasterNewsArticles(payload, [{
    id: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000u9hv',
    category: 'disasters',
    title: 'M 6.0 - 144 km S of Boyolangu, Indonesia',
    summary: 'Magnitude 6.0 earthquake · Indonesia',
    url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000u9hv',
    publishedAt: new Date(NOW - 9 * HOUR).toISOString(),
    observedAt: new Date(NOW).toISOString(),
    language: 'en', sourceCountry: null, source: 'USGS Earthquake Hazards Program',
  }], NOW);
  assert.equal(merged.articles.length, 50);
  assert.ok(merged.categoryCounts.disasters >= 1, 'disasters=0 despite sensed M6.0');
  assert.ok(merged.articles.some((a) => a.title.includes('Boyolangu')));
});

test('archive display ranking leads with biggest recent event, not newest minor', () => {
  const signal = (id, mag, hoursAgo) => ({
    id, source: 'USGS_Seismic', category: 'seismic', title: `M${mag} ${id}`,
    locationName: id, lat: 0, lng: 0, magnitudeOrSeverity: mag,
    severityLabel: `M${mag}`,
    occurredAtIso: new Date(NOW - hoursAgo * HOUR).toISOString(),
    observedAtIso: new Date(NOW).toISOString(),
    url: `https://earthquake.usgs.gov/earthquakes/eventpage/${id}`,
  });
  const archive = mergeDisasterArchive([], [
    signal('minor-new', 4.5, 0.1),
    signal('big-60', 6.0, 9),
  ], NOW);
  assert.equal(rankArchiveRecords(archive, NOW)[0].id, 'big-60');
});

test('edge hazard-refresh and public refresh use diversified EONET caps', async () => {
  const [edge, pub] = await Promise.all([
    readFile(new URL('../supabase/functions/hazard-refresh/index.ts', import.meta.url), 'utf8'),
    readFile(new URL('../lib/public-data-refresh.mjs', import.meta.url), 'utf8'),
  ]);
  assert.match(edge, /limit=50&status=open/);
  assert.match(edge, /normalizeEonetEvents\(payload\?\.events, Date\.now\(\), 20\)/);
  assert.match(pub, /limit=50&status=open/);
  assert.match(pub, /normalizeEonetEvents\(payload\?\.events, nowMs, 20\)/);
});
