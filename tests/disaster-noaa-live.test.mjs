import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  normalizeNoaaAlerts,
  normalizeEonetEvents,
  rankDisasterSignals,
} from '../lib/global-sense-normalization.mjs';
import { toDisasterArchiveRecord } from '../lib/disaster-archive.mjs';
import { assessNearbyDanger } from '../lib/nearby-danger.mjs';
import { fetchBoundedJson } from '../lib/global-sense-fetch.mjs';

const NOW = Date.parse('2026-12-31T13:00:00Z');

function alert(overrides = {}, geometry) {
  return {
    id: 'https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.test',
    geometry: geometry === undefined
      ? { type: 'Polygon', coordinates: [[[-97.5, 35.4], [-97.4, 35.4], [-97.4, 35.5], [-97.5, 35.5], [-97.5, 35.4]]] }
      : geometry,
    properties: {
      '@id': 'https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.test',
      id: 'urn:oid:2.49.0.1.840.0.test',
      status: 'Actual',
      messageType: 'Alert',
      severity: 'Extreme',
      urgency: 'Immediate',
      certainty: 'Observed',
      event: 'Tornado Warning',
      headline: 'Tornado Warning issued for Oklahoma County',
      areaDesc: 'Oklahoma County',
      senderName: 'NWS Norman OK',
      onset: '2026-12-31T12:40:00Z',
      expires: '2026-12-31T14:00:00Z',
      ...overrides,
    },
  };
}

test('NOAA alerts: actual unexpired Moderate+ with geometry are pinned at area centroid', () => {
  const [record] = normalizeNoaaAlerts([alert()], NOW);
  assert.equal(record.event, 'Tornado Warning');
  assert.equal(record.severityLabel, 'NOAA NWS Extreme · Tornado Warning · certainty Observed');
  assert.ok(Math.abs(record.lat - 35.44) < 0.01);
  assert.ok(Math.abs(record.lng - -97.46) < 0.01);
  assert.equal(record.url, 'https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.test');
});

test('NOAA alerts: expired, test, minor, future and geometry-less alerts are never pinned', () => {
  const features = [
    alert({ id: 'expired', expires: '2026-12-31T12:59:00Z' }),
    alert({ id: 'test', status: 'Test' }),
    alert({ id: 'minor', severity: 'Minor' }),
    alert({ id: 'future', onset: '2026-12-31T15:00:00Z' }),
    alert({ id: 'zone-only' }, null),
    alert({ id: 'cancel', messageType: 'Cancel' }),
  ];
  assert.deepEqual(normalizeNoaaAlerts(features, NOW), []);
});

test('NOAA alerts: severity then urgency ranking, dedupe by id', () => {
  const moderate = alert({ id: 'm', severity: 'Moderate', urgency: 'Immediate', event: 'Flood Watch' });
  const severe = alert({ id: 's', severity: 'Severe', urgency: 'Expected', event: 'Severe Thunderstorm Warning' });
  const extreme = alert({ id: 'e', severity: 'Extreme', urgency: 'Future', event: 'Tsunami Warning' });
  const records = normalizeNoaaAlerts([moderate, severe, extreme, extreme], NOW);
  assert.deepEqual(records.map((r) => r.id), ['e', 's', 'm']);
});

test('NOAA signal is archived with source link and assessed for nearby danger', () => {
  const [record] = normalizeNoaaAlerts([alert()], NOW);
  const archived = toDisasterArchiveRecord({
    id: `noaa-${record.id}`,
    source: 'NOAA_NWS',
    category: 'natural_hazard',
    title: record.title,
    locationName: record.areaDesc,
    lat: record.lat,
    lng: record.lng,
    magnitudeOrSeverity: 0,
    severityLabel: record.severityLabel,
    occurredAtIso: record.occurredAt,
    observedAtIso: new Date(NOW).toISOString(),
    url: record.url,
  }, NOW);
  assert.equal(archived.sourceLabel, 'NOAA National Weather Service');
  assert.equal(archived.url, record.url);
  const alerts = assessNearbyDanger([archived], { lat: 35.47, lng: -97.52 }, NOW);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'critical');
  assert.equal(alerts[0].radiusKm, 200);
  assert.ok(!JSON.stringify(alerts).includes('35.47'));
});

test('ranking: immediate NOAA Extreme life-safety alert leads, ahead of GDACS orange and quakes', () => {
  const base = { occurredAtIso: new Date(NOW - 3600000).toISOString(), publishedAtIso: new Date(NOW - 3600000).toISOString() };
  const ranked = rankDisasterSignals([
    { ...base, id: 'gdacs', category: 'natural_hazard', severityLabel: 'GDACS ORANGE alert', magnitudeOrSeverity: 0 },
    { ...base, id: 'noaa', category: 'natural_hazard', severityLabel: 'NOAA NWS Extreme · Tornado Warning · certainty Observed', magnitudeOrSeverity: 0 },
    { ...base, id: 'm45', category: 'seismic', severityLabel: 'M4.5', magnitudeOrSeverity: 4.5 },
    { ...base, id: 'm60', category: 'seismic', severityLabel: 'M6', magnitudeOrSeverity: 6.0 },
  ], NOW);
  assert.deepEqual(ranked.map((s) => s.id), ['noaa', 'gdacs', 'm60', 'm45']);
});

test('EONET: category round-robin stops one hazard type crowding out the rest', () => {
  const mk = (id, category, hoursAgo) => ({
    id, title: `${category} ${id}`, link: `https://eonet.gsfc.nasa.gov/api/v3/events/${id}`,
    categories: [{ title: category }],
    geometry: [{ type: 'Point', coordinates: [10, 20], date: new Date(NOW - hoursAgo * 3600000).toISOString() }],
  });
  const events = [
    ...Array.from({ length: 10 }, (_, i) => mk(`fire${i}`, 'Wildfires', i + 1)),
    mk('flood0', 'Floods', 30),
    mk('volcano0', 'Volcanoes', 40),
  ];
  const records = normalizeEonetEvents(events, NOW, 6);
  assert.equal(records.length, 6);
  assert.ok(records.some((r) => r.categoryTitle === 'Floods'));
  assert.ok(records.some((r) => r.categoryTitle === 'Volcanoes'));
});

test('fetch allowlist admits api.weather.gov with identifying User-Agent only', async () => {
  let seenHeaders;
  const ok = await fetchBoundedJson('https://api.weather.gov/alerts/active', {
    fetchImpl: async (url, init) => {
      seenHeaders = init.headers;
      return { ok: true, headers: { get: () => null }, text: async () => '{"features":[]}' };
    },
  });
  assert.equal(ok.ok, true);
  assert.match(seenHeaders['User-Agent'], /ForesightPaths/);
  const blocked = await fetchBoundedJson('https://example.com/alerts', {
    fetchImpl: async () => { throw new Error('must not fetch'); },
  });
  assert.equal(blocked.reason, 'host_not_allowed');
});

test('global-sense route wires NOAA as auxiliary source with honest coverage', async () => {
  const route = await readFile(new URL('../app/api/global-sense/route.ts', import.meta.url), 'utf8');
  assert.match(route, /api\.weather\.gov\/alerts\/active/);
  assert.match(route, /normalizeNoaaAlerts/);
  assert.match(route, /noaa: noaaAvailable \? 'ok' : 'unavailable'/);
  assert.match(route, /alert-area centroid/);
  assert.match(route, /noaaUnpinnedCount/);
  assert.match(route, /limit=50&status=open/);
});
