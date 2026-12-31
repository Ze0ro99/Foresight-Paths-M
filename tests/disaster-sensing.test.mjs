import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DISASTER_SENSING,
  normalizeUsgsFeatures,
  normalizeEmscFeatures,
  normalizeGdacsFeatures,
  rankDisasterSignals,
  toDisasterNewsArticles,
} from '../lib/global-sense-normalization.mjs';
import { mergeDisasterNewsArticles, normalizeNewsRefreshPayload } from '../lib/news-refresh-response.mjs';

// Documented case (USGS us7000u9hv / GDACS green): M6.0, 144 km S of
// Boyolangu, Indonesia, 2026-12-31T02:17:00Z. Ka reported it missing.
const NOW = Date.parse('2026-12-31T11:15:00.000Z');
const indonesiaUsgs = {
  id: 'us7000u9hv',
  properties: {
    mag: 6.0,
    place: '144 km S of Boyolangu, Indonesia',
    time: Date.parse('2026-12-31T02:17:00.127Z'),
    title: 'M 6.0 - 144 km S of Boyolangu, Indonesia',
    url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000u9hv',
  },
  geometry: { coordinates: [111.8264, -9.4194, 67] },
};

test('Indonesia M6.0 is not evicted by newer minor USGS events', () => {
  const newerMinor = Array.from({ length: 20 }, (_, i) => ({
    id: `minor-${i}`,
    properties: {
      mag: 4.5,
      place: `Minor ${i}`,
      time: NOW - (i + 1) * 10 * 60 * 1000,
      title: `M 4.5 - Minor ${i}`,
      url: `https://earthquake.usgs.gov/earthquakes/eventpage/minor-${i}`,
    },
    geometry: { coordinates: [0, 0, 10] },
  }));
  const records = normalizeUsgsFeatures([indonesiaUsgs, ...newerMinor], NOW, 8);
  assert.equal(records[0].id, 'us7000u9hv');
  assert.equal(records[0].magnitude, 6.0);
});

test('significant USGS quakes remain sensed for a week, minor ones age out', () => {
  const old = (id, mag, days) => ({
    id,
    properties: { mag, place: id, time: NOW - days * 86400000, title: id, url: `https://earthquake.usgs.gov/earthquakes/eventpage/${id}` },
    geometry: { coordinates: [111.8, -9.4, 60] },
  });
  const records = normalizeUsgsFeatures([old('sig-3d', 6.0, 3), old('minor-3d', 4.6, 3)], NOW);
  assert.deepEqual(records.map((r) => r.id), ['sig-3d']);
});

test('EMSC senses the regionally felt Bali Sea event and sub-4.5 magnitudes', () => {
  assert.equal(DISASTER_SENSING.emscMinMagnitude, 4.0);
  assert.equal(DISASTER_SENSING.usgsFeed, '4.5_week');
  const records = normalizeEmscFeatures([
    {
      id: '20261230_0000086',
      geometry: { coordinates: [114.151, -7.573, 10] },
      properties: { time: '2026-12-30T06:05:45.100Z', mag: 4.8, flynn_region: 'BALI SEA', unid: '20261230_0000086' },
    },
    {
      id: 'regional-42',
      geometry: { coordinates: [114.1, -7.63, 20] },
      properties: { time: '2026-12-30T06:05:47.000Z', mag: 4.2, flynn_region: 'BALI SEA', unid: 'regional-42' },
    },
  ], NOW);
  assert.equal(records.length, 2);
  assert.equal(records[0].place, 'BALI SEA');
});

test('GDACS fresh green earthquake is not crowded out by old green forest fires', () => {
  const fires = Array.from({ length: 15 }, (_, i) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [20 + i, 5] },
    properties: {
      eventid: 1034700 + i, episodeid: 3, eventtype: 'WF', name: `Forest fires ${i}`,
      alertlevel: 'Green', iscurrent: 'true',
      fromdate: '2026-12-16T00:00:00', todate: '2026-12-31T00:00:00',
      datemodified: '2026-12-31T08:30:00', country: 'Example',
      severitydata: { severity: 10, severitytext: 'area', severityunit: 'ha' },
    },
  }));
  const quake = {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [111.8264, -9.4194] },
    properties: {
      eventid: 1581000, episodeid: 1, eventtype: 'EQ',
      name: 'Earthquake in Indonesia', alertlevel: 'Green', iscurrent: 'true',
      fromdate: '2026-12-31T02:17:00', todate: '2026-12-31T02:17:00',
      datemodified: '2026-12-31T02:32:00', country: 'Indonesia',
      severitydata: { severity: 6.0, severitytext: 'Magnitude 6M, Depth:67km', severityunit: 'M' },
    },
  };
  const records = normalizeGdacsFeatures([...fires, quake], NOW, 12);
  assert.equal(records[0].eventType, 'EQ');
  assert.equal(records[0].country, 'Indonesia');
});

test('ranking puts Indonesia M6.0 above newer minor and stale hazard signals', () => {
  const ranked = rankDisasterSignals([
    { id: 'gdacs-fire', category: 'natural_hazard', severityLabel: 'GDACS GREEN alert', magnitudeOrSeverity: 0, occurredAtIso: '2026-12-16T00:00:00.000Z' },
    { id: 'minor', category: 'seismic', severityLabel: 'M4.7', magnitudeOrSeverity: 4.7, occurredAtIso: '2026-12-31T06:44:00.000Z' },
    { id: 'usgs-us7000u9hv', category: 'seismic', severityLabel: 'M6', magnitudeOrSeverity: 6.0, occurredAtIso: '2026-12-31T02:17:00.127Z' },
  ], NOW);
  assert.equal(ranked[0].id, 'usgs-us7000u9hv');
});

test('Indonesia M6.0 appears in news Disasters with USGS attribution', () => {
  const [record] = normalizeUsgsFeatures([indonesiaUsgs], NOW);
  const articles = toDisasterNewsArticles([record], NOW);
  assert.equal(articles.length, 1);
  assert.equal(articles[0].category, 'disasters');
  assert.equal(articles[0].source, 'USGS Earthquake Hazards Program');
  const payload = normalizeNewsRefreshPayload({
    fetchedAtUtc: new Date(NOW).toISOString(), status: 'partial', persistence: 'served_cache',
    articles: [{
      title: 'Other story', url: 'https://www.bbc.co.uk/news/articles/example',
      category: 'other', publishedAt: '2026-12-31T10:00:00.000Z',
      observedAt: '2026-12-31T11:00:00.000Z', source: 'BBC News — World',
    }],
  }, NOW);
  const merged = mergeDisasterNewsArticles(payload, articles, NOW);
  assert.equal(merged.categoryCounts.disasters, 1);
  assert.ok(merged.articles.some((a) => a.title.includes('Boyolangu') && a.source.includes('USGS')));
});

test('routes wire the sensing contract, ranking, dedupe and news merge', async () => {
  const [route, news, hud, panels] = await Promise.all([
    readFile(new URL('../app/api/global-sense/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../app/api/news/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../components/MapSignalHud.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/MapCommandPanels.tsx', import.meta.url), 'utf8'),
  ]);
  assert.match(route, /DISASTER_SENSING\.usgsFeed/);
  assert.match(route, /emscMinMagnitude/);
  assert.match(route, /rankDisasterSignals\(signals/);
  assert.match(route, /gdacsMatchedCount/);
  assert.match(route, /s-maxage=30/);
  assert.match(news, /mergeDisasterNewsArticles/);
  assert.match(news, /toDisasterNewsArticles/);
  assert.match(hud, /rankDisasterSignals\(signals\)/);
  assert.match(panels, /rankDisasterSignals\(signals\)/);
});
