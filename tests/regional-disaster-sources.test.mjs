import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DISASTER_SENSING,
  matchSeismicIncident,
  normalizeBmkgEvents,
  normalizeGeonetFeatures,
  normalizeIngvFeatures,
  normalizeJmaEntries,
  rankDisasterSignals,
} from '../lib/global-sense-normalization.mjs';
import { fetchBoundedJson } from '../lib/global-sense-fetch.mjs';

// Fixture shapes copied from live provider responses verified 2027-01-01
// (GeoNet api.geonet.org.nz, INGV webservices.ingv.it FDSN, BMKG
// data.bmkg.go.id gempaterkini, JMA bosai quake list) — all free, no key.
const NOW = Date.parse('2027-01-01T02:00:00.000Z');

test('GeoNet senses NZ M4+ and drops deleted / minor / stale rows', () => {
  const records = normalizeGeonetFeatures([
    { geometry: { coordinates: [175.87, -40.29] }, properties: { publicID: '2026p985973', time: '2026-12-31T19:26:43.457Z', magnitude: 4.6, mmi: 4, locality: '20 km south-west of Dannevirke', quality: 'best' } },
    { geometry: { coordinates: [170.07, -44.16] }, properties: { publicID: 'minor', time: '2026-12-31T22:35:47.741Z', magnitude: 2.9, locality: 'Twizel', quality: 'best' } },
    { geometry: { coordinates: [170.07, -44.16] }, properties: { publicID: 'deleted', time: '2026-12-31T22:35:47.741Z', magnitude: 5.1, locality: 'Twizel', quality: 'deleted' } },
    { geometry: { coordinates: [170.07, -44.16] }, properties: { publicID: 'stale', time: '2026-12-20T22:35:47.741Z', magnitude: 4.4, locality: 'Twizel', quality: 'best' } },
  ], NOW);
  assert.deepEqual(records.map((r) => r.id), ['2026p985973']);
  assert.match(records[0].place, /New Zealand/);
  assert.equal(records[0].url, 'https://www.geonet.org.nz/earthquake/2026p985973');
});

test('INGV parses FDSN UTC times without a zone suffix', () => {
  const records = normalizeIngvFeatures([
    { geometry: { coordinates: [19.7868, 37.7771, 9.2] }, properties: { eventId: 48443972, time: '2026-12-31T13:02:46.947000', mag: 4.5, type: 'earthquake', place: 'Mar Ionio Meridionale [Mare]' } },
    { geometry: { coordinates: [19.7, 37.7] }, properties: { eventId: 1, time: '2026-12-31T13:02:46.947000', mag: 4.9, type: 'explosion', place: 'Quarry' } },
  ], NOW);
  assert.equal(records.length, 1);
  assert.equal(records[0].observedAt, '2026-12-31T13:02:46.947Z');
  assert.equal(records[0].url, 'https://terremoti.ingv.it/en/event/48443972');
});

test('BMKG M5+ list parses and its divergent magnitude still dedupes vs USGS', () => {
  const records = normalizeBmkgEvents([
    { DateTime: '2026-12-31T02:16:57+00:00', Coordinates: '-9.69,111.77', Magnitude: '6.8', Wilayah: '178 km Tenggara TRENGGALEK-JATIM' },
    { DateTime: '2026-12-31T11:37:02+00:00', Coordinates: '-1.90,138.18', Magnitude: '5.4', Wilayah: '47 km TimurLaut KASONAWEJA-PAPUA' },
    { DateTime: '2026-12-31T11:37:02+00:00', Coordinates: 'bad', Magnitude: '5.4', Wilayah: 'Broken' },
  ], NOW);
  assert.equal(records.length, 2);
  const indonesia = records.find((r) => r.magnitude === 6.8);
  // Same incident as USGS us7000u9hv (M6.0, -9.4194/111.8264, 02:17:00Z):
  // BMKG's M6.8 estimate must not become a second, higher-ranked pin.
  const usgsSignal = [{
    category: 'seismic', magnitudeOrSeverity: 6.0, lat: -9.4194, lng: 111.8264,
    occurredAtIso: '2026-12-31T02:17:00.127Z',
  }];
  assert.equal(matchSeismicIncident(indonesia, usgsSignal), true);
  // A genuinely different later event nearby is not suppressed.
  assert.equal(matchSeismicIncident(
    { magnitude: 5.4, lat: -9.5, lng: 111.8, observedAt: '2026-12-31T09:00:00.000Z' },
    usgsSignal,
  ), false);
});

test('JMA dedupes report rows per event and parses cod coordinates', () => {
  const records = normalizeJmaEntries([
    { eid: '20261230153818', at: '2026-12-30T15:38:00+09:00', en_anm: 'Off the southeast Coast of the Nemuro Peninsula', cod: '+43.4+146.1-50000/', mag: '4.1', maxi: '' },
    { eid: '20261230153818', at: '2026-12-30T15:38:00+09:00', en_anm: 'Off the southeast Coast of the Nemuro Peninsula', cod: '+43.4+146.1-50000/', mag: '4.1', maxi: '3' },
    { eid: 'minor', at: '2027-01-01T07:52:00+09:00', en_anm: 'Kumamoto', cod: '+32.4+130.5-10000/', mag: '3.3', maxi: '2' },
  ], NOW);
  assert.equal(records.length, 1);
  assert.equal(records[0].lat, 43.4);
  assert.equal(records[0].lng, 146.1);
  assert.match(records[0].title, /JMA intensity 3/);
  assert.equal(records[0].observedAt, '2026-12-30T06:38:00.000Z');
});

test('regional records rank by significance plus recency like other seismic', () => {
  const ranked = rankDisasterSignals([
    { id: 'jma-minor', category: 'seismic', severityLabel: 'M4.1 · JMA', magnitudeOrSeverity: 4.1, occurredAtIso: '2027-01-01T01:00:00.000Z' },
    { id: 'bmkg-major', category: 'seismic', severityLabel: 'M5.9 · BMKG', magnitudeOrSeverity: 5.9, occurredAtIso: '2026-12-31T20:00:00.000Z' },
  ], NOW);
  assert.equal(ranked[0].id, 'bmkg-major');
  assert.equal(DISASTER_SENSING.bmkgMinMagnitude, 5.0);
  assert.ok(DISASTER_SENSING.geonetMaxRecords <= 15);
  assert.ok(DISASTER_SENSING.jmaMaxRecords <= 15);
});

test('fetch allow-list admits only the official regional hosts', async () => {
  const ok = await fetchBoundedJson('https://api.geonet.org.nz/quake?MMI=3', {
    fetchImpl: async () => ({
      ok: true, status: 200, headers: { get: () => null },
      text: async () => JSON.stringify({ type: 'FeatureCollection', features: [] }),
    }),
  });
  assert.equal(ok.ok, true);
  for (const url of [
    'https://webservices.ingv.it/fdsnws/event/1/query?format=geojson',
    'https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json',
    'https://www.jma.go.jp/bosai/quake/data/list.json',
  ]) {
    const result = await fetchBoundedJson(url, {
      fetchImpl: async () => ({
        ok: true, status: 200, headers: { get: () => null }, text: async () => '[]',
      }),
    });
    assert.equal(result.ok, true, url);
  }
  const lookalike = await fetchBoundedJson('https://api.geonet.org.nz.attacker.example/quake');
  assert.equal(lookalike.reason, 'host_not_allowed');
});

test('route wires regional sources live-only with dedupe and honest status', async () => {
  const [route, panels] = await Promise.all([
    readFile(new URL('../app/api/global-sense/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../components/MapCommandPanels.tsx', import.meta.url), 'utf8'),
  ]);
  for (const key of ['geonet', 'ingv', 'bmkg', 'jma']) {
    // Phase 28a: a failed regional feed served from the bounded
    // in-memory stale-if-error cache reports 'cached', never 'ok'.
    assert.match(route, new RegExp(key + ": regionalStats\\." + key + "\\.available \\? 'ok' : regionalStats\\." + key + "\\.cached \\? 'cached' : 'unavailable'"));
    assert.match(route, new RegExp(key + ": 'live_only_not_persisted'"));
    assert.match(panels, new RegExp("statusKey: '" + key + "'"));
  }
  assert.match(route, /matchSeismicIncident\(event, liveSignals\)/);
  // INGV FDSN returns HTTP 400 for fractional/zoned starttime (verified live).
  assert.match(route, /ingvWindowHours \* 60 \* 60 \* 1000\)\.toISOString\(\)\.slice\(0, 19\)/);
  assert.match(route, /auxiliarySeismicSources/);
  // Phase 28a: aggregate status derives from all thirteen sources, so a
  // regional failure makes the response partial/mixed (never ok/live),
  // while serving sources keep it from being unavailable.
  assert.match(route, /deriveGlobalSenseStatus\(sourceStatus\)/);
});
