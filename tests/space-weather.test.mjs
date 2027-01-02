import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  SPACE_WEATHER_ALERTS_URL,
  SPACE_WEATHER_KP_URL,
  SPACE_WEATHER_SCALES_URL,
  getSpaceWeatherSnapshot,
  isSpaceWeatherEnabled,
  normalizeSpaceWeatherScales,
  normalizeSpaceWeatherAlerts,
  normalizeSpaceWeatherKp,
  resetSpaceWeatherCacheForTests,
} from '../lib/space-weather.mjs';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const NOW = Date.parse('2027-01-02T20:00:00Z');

function alertRow({ product = 'K05W', issued = '2027-01-02 18:00:00.000', serial = 2284, body }) {
  return {
    product_id: product,
    issue_datetime: issued,
    message:
      'Space Weather Message Code: WARK05\r\nSerial Number: ' + serial +
      '\r\nIssue Time: 2027 Jan 02 1800 UTC\r\n\r\n' + body,
  };
}

const WARNING_BODY =
  'WARNING: Geomagnetic K-index of 5 expected\n' +
  'Valid From: 2027 Jan 02 1800 UTC\nValid To: 2027 Jan 03 0600 UTC\n' +
  'Warning Conditions: Onset\nNoaa Scale: G1 - Minor\nComment: \r\n\r\n' +
  'NOAA Scale: G1 - Minor\r\n';

const KP_ROWS = [
  { time_tag: '2027-01-02T12:00:00', Kp: 1.67, a_running: 6, station_count: 6 },
  { time_tag: '2027-01-02T15:00:00', Kp: 2.67, a_running: 12, station_count: 6 },
  { time_tag: '2027-01-02T18:00:00', Kp: 5.33, a_running: 48, station_count: 6 },
];

function jsonResponse(payload, status = 200) {
  return {
    status,
    ok: status === 200,
    text: async () => (typeof payload === 'string' ? payload : JSON.stringify(payload)),
  };
}

const SCALES = {
  '-1': { DateStamp: '2027-01-01', TimeStamp: '20:00:00', R: { Scale: '0', Text: 'none' }, S: { Scale: '0', Text: 'none' }, G: { Scale: '0', Text: 'none' } },
  '0': { DateStamp: '2027-01-02', TimeStamp: '19:55:00', R: { Scale: '1', Text: 'minor' }, S: { Scale: '0', Text: 'none' }, G: { Scale: '1', Text: 'minor' } },
  '1': { DateStamp: '2027-01-02', TimeStamp: '19:55:00', R: { Scale: null, Text: null, MinorProb: '10' }, S: { Scale: null, Text: null, Prob: '1' }, G: { Scale: '2', Text: 'moderate' } },
};

function fakeFetch({ alerts = [alertRow({ body: WARNING_BODY })], kp = KP_ROWS, scales = SCALES, failAlerts = false, failKp = false, failScales = false } = {}) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    if (url === SPACE_WEATHER_ALERTS_URL) {
      if (failAlerts) return jsonResponse('upstream error', 503);
      return jsonResponse(alerts);
    }
    if (url === SPACE_WEATHER_KP_URL) {
      if (failKp) return jsonResponse('upstream error', 429);
      return jsonResponse(kp);
    }
    if (url === SPACE_WEATHER_SCALES_URL) {
      if (failScales) return jsonResponse('upstream error', 503);
      return jsonResponse(scales);
    }
    throw new Error('unexpected url ' + url);
  };
  impl.calls = calls;
  return impl;
}

test('flag is off by default and only exact true enables it', () => {
  assert.equal(isSpaceWeatherEnabled({}), false);
  assert.equal(isSpaceWeatherEnabled({ SPACE_WEATHER_ENABLED: '' }), false);
  assert.equal(isSpaceWeatherEnabled({ SPACE_WEATHER_ENABLED: 'false' }), false);
  assert.equal(isSpaceWeatherEnabled({ SPACE_WEATHER_ENABLED: '1' }), false);
  assert.equal(isSpaceWeatherEnabled({ SPACE_WEATHER_ENABLED: ' true ' }), true);
});

test('disabled flag makes zero upstream requests and fabricates no signal', async () => {
  resetSpaceWeatherCacheForTests();
  const fetchImpl = fakeFetch();
  const snapshot = await getSpaceWeatherSnapshot({ env: {}, fetchImpl, nowMs: NOW });
  assert.equal(snapshot.status, 'disabled');
  assert.equal(snapshot.enabled, false);
  assert.equal(snapshot.kp, null);
  assert.deepEqual(snapshot.alerts, []);
  assert.equal(snapshot.fetchedAtUtc, null);
  assert.equal(fetchImpl.calls.length, 0);
});

test('enabled snapshot parses alerts + Kp with provenance and live freshness', async () => {
  resetSpaceWeatherCacheForTests();
  const fetchImpl = fakeFetch();
  const snapshot = await getSpaceWeatherSnapshot({
    env: { SPACE_WEATHER_ENABLED: 'true' },
    fetchImpl,
    nowMs: NOW,
  });
  assert.equal(snapshot.status, 'connected');
  assert.equal(snapshot.freshness, 'live');
  assert.equal(snapshot.fetchedAtUtc, '2027-01-02T20:00:00.000Z');
  assert.equal(snapshot.kp.kp, 5.33);
  // Kp is shown as published; the G level comes only from the
  // official noaa-scales product, never derived from Kp.
  assert.equal('scale' in snapshot.kp, false);
  assert.equal(snapshot.scales.G.level, 1);
  assert.equal(snapshot.scales.R.level, 1);
  assert.equal(snapshot.scales.S.level, 0);
  assert.equal(snapshot.scales.observedAtUtc, '2027-01-02T19:55:00.000Z');
  assert.equal(snapshot.scales.ageMinutes, 5);
  assert.equal(snapshot.kp.observedAtUtc, '2027-01-02T18:00:00.000Z');
  assert.equal(snapshot.alerts.length, 1);
  const [alert] = snapshot.alerts;
  assert.equal(alert.productId, 'K05W');
  assert.equal(alert.serial, 2284);
  assert.equal(alert.kind, 'warning');
  assert.equal(alert.scale, 'G1');
  assert.equal(alert.issuedAtUtc, '2027-01-02T18:00:00.000Z');
  assert.equal(alert.validUntilUtc, '2027-01-03T06:00:00.000Z');
  assert.equal(alert.freshness, 'live');
  assert.match(snapshot.provenance.attribution, /not affiliated with or endorsed by NOAA/);
  assert.equal(fetchImpl.calls.length, 3);
  for (const call of fetchImpl.calls) {
    assert.match(call.init.headers['User-Agent'], /^ForesightPaths\//);
  }
  // No coordinates anywhere: planetary signal, never a map pin.
  assert.equal(JSON.stringify(snapshot).includes('latitude'), false);
  assert.equal(JSON.stringify(snapshot).includes('longitude'), false);
});

test('second call inside the cache window does not refetch upstream', async () => {
  resetSpaceWeatherCacheForTests();
  const fetchImpl = fakeFetch();
  const env = { SPACE_WEATHER_ENABLED: 'true' };
  await getSpaceWeatherSnapshot({ env, fetchImpl, nowMs: NOW });
  const again = await getSpaceWeatherSnapshot({ env, fetchImpl, nowMs: NOW + 60_000 });
  assert.equal(again.status, 'connected');
  assert.equal(fetchImpl.calls.length, 3);
  // At +6m only alerts+scales are due again; 3-hourly Kp keeps its
  // 15-minute cadence and is not refetched.
  await getSpaceWeatherSnapshot({ env, fetchImpl, nowMs: NOW + 6 * 60_000 });
  assert.equal(fetchImpl.calls.length, 5);
  assert.equal(fetchImpl.calls.filter((c) => c.url === SPACE_WEATHER_KP_URL).length, 1);
});

test('one failing product degrades to partial, both failing to unavailable', async () => {
  resetSpaceWeatherCacheForTests();
  const partial = await getSpaceWeatherSnapshot({
    env: { SPACE_WEATHER_ENABLED: 'true' },
    fetchImpl: fakeFetch({ failKp: true }),
    nowMs: NOW,
  });
  assert.equal(partial.status, 'partial');
  assert.equal(partial.kp, null);
  assert.equal(partial.alerts.length, 1);

  resetSpaceWeatherCacheForTests();
  const down = await getSpaceWeatherSnapshot({
    env: { SPACE_WEATHER_ENABLED: 'true' },
    fetchImpl: fakeFetch({ failAlerts: true, failKp: true, failScales: true }),
    nowMs: NOW,
  });
  assert.equal(down.status, 'unavailable');
  assert.equal(down.kp, null);
  assert.deepEqual(down.alerts, []);
});

test('retry spacing: an immediate retry after failure hits cooldown, not upstream', async () => {
  resetSpaceWeatherCacheForTests();
  const fetchImpl = fakeFetch({ failAlerts: true, failKp: true, failScales: true });
  const env = { SPACE_WEATHER_ENABLED: 'true' };
  await getSpaceWeatherSnapshot({ env, fetchImpl, nowMs: NOW });
  const callsAfterFailure = fetchImpl.calls.length;
  const retry = await getSpaceWeatherSnapshot({ env, fetchImpl, nowMs: NOW + 5_000 });
  assert.equal(retry.status, 'unavailable');
  assert.equal(retry.errorCode, 'SPACE_WEATHER_UPSTREAM_COOLDOWN');
  assert.equal(fetchImpl.calls.length, callsAfterFailure);
});

test('stale cache is served labelled stale when upstream later fails', async () => {
  resetSpaceWeatherCacheForTests();
  const env = { SPACE_WEATHER_ENABLED: 'true' };
  await getSpaceWeatherSnapshot({ env, fetchImpl: fakeFetch(), nowMs: NOW });
  const later = await getSpaceWeatherSnapshot({
    env,
    fetchImpl: fakeFetch({ failAlerts: true, failKp: true, failScales: true }),
    nowMs: NOW + 10 * 60_000,
  });
  assert.equal(later.status, 'stale');
  assert.equal(later.freshness, 'stale');
  assert.equal(later.fetchedAtUtc, '2027-01-02T20:00:00.000Z');
});

test('expired alerts are excluded and counted; stale alerts stay labelled', () => {
  const expired = alertRow({
    issued: '2027-01-01 18:00:00.000',
    serial: 2280,
    body:
      'WARNING: Geomagnetic K-index of 5 expected\n' +
      'Valid From: 2027 Jan 01 1800 UTC\nValid To: 2027 Jan 02 0600 UTC\nNoaa Scale: G1 - Minor\n',
  });
  const oldAlert = {
    product_id: 'EF3A',
    issue_datetime: '2027-01-01 05:00:18.337',
    message:
      'Space Weather Message Code: ALTEF3\r\nSerial Number: 3799\r\n' +
      'Issue Time: 2027 Jan 01 0500 UTC\r\n\r\n' +
      'CONTINUED ALERT: Electron 2MeV Integral Flux exceeded 1,000pfu\n' +
      'Begin Time: 2026 Dec 30 1700 UTC\n',
  };
  const result = normalizeSpaceWeatherAlerts([expired, oldAlert], NOW);
  assert.equal(result.expiredCount, 1);
  assert.equal(result.alerts.length, 1);
  assert.equal(result.alerts[0].productId, 'EF3A');
  assert.equal(result.alerts[0].freshness, 'stale');
});

test('duplicate product+serial keeps only the latest corrected issue', () => {
  const first = alertRow({ issued: '2027-01-02 17:00:00.000', body: WARNING_BODY });
  const corrected = alertRow({ issued: '2027-01-02 18:00:00.000', body: WARNING_BODY });
  const result = normalizeSpaceWeatherAlerts([first, corrected], NOW);
  assert.equal(result.duplicateCount, 1);
  assert.equal(result.alerts.length, 1);
  assert.equal(result.alerts[0].issuedAtUtc, '2027-01-02T18:00:00.000Z');
});

test('a superseding watch retires older watches', () => {
  const watch = (issued, serial) => ({
    product_id: 'A20F',
    issue_datetime: issued,
    message:
      'Space Weather Message Code: WATA20\r\nSerial Number: ' + serial +
      '\r\nIssue Time: 2027 Jan 02 1200 UTC\r\n\r\n' +
      'WATCH: Geomagnetic Storm Category G1 Predicted\n' +
      'THIS SUPERSEDES ANY/ALL PRIOR WATCHES IN EFFECT\n',
  });
  const result = normalizeSpaceWeatherAlerts(
    [watch('2027-01-01 12:00:00.000', 1148), watch('2027-01-02 12:00:00.000', 1149)],
    NOW,
  );
  assert.equal(result.supersededCount, 1);
  assert.equal(result.alerts.length, 1);
  assert.equal(result.alerts[0].serial, 1149);
});

test('malformed shapes are rejected, never guessed', () => {
  assert.equal(normalizeSpaceWeatherAlerts({ not: 'array' }, NOW), null);
  assert.equal(normalizeSpaceWeatherAlerts('nope', NOW), null);
  assert.equal(normalizeSpaceWeatherKp(null, NOW), null);
  const result = normalizeSpaceWeatherAlerts(
    [
      null,
      { product_id: 'bad id!', issue_datetime: '2027-01-02 18:00:00', message: 'x'.repeat(40) },
      { product_id: 'K05W', issue_datetime: 'not-a-date', message: 'x'.repeat(40) },
      { product_id: 'K05W', issue_datetime: '2027-01-02 18:00:00', message: 'short' },
      alertRow({ body: WARNING_BODY }),
    ],
    NOW,
  );
  assert.equal(result.rejectedCount, 4);
  assert.equal(result.alerts.length, 1);

  const kp = normalizeSpaceWeatherKp(
    [
      { time_tag: 'garbage', Kp: 3 },
      { time_tag: '2027-01-02T18:00:00', Kp: 42 },
      { time_tag: '2027-01-02T18:00:00', Kp: 'high' },
      { time_tag: '2027-01-02T15:00:00', Kp: 2.67, station_count: 6 },
    ],
    NOW,
  );
  assert.equal(kp.rejectedCount, 3);
  assert.equal(kp.kp.kp, 2.67);
});

test('Kp freshness: live, stale and expired are explicit', () => {
  const at = (iso) => [{ time_tag: iso, Kp: 3, station_count: 6 }];
  assert.equal(normalizeSpaceWeatherKp(at('2027-01-02T15:00:00'), NOW).kp.freshness, 'live');
  assert.equal(normalizeSpaceWeatherKp(at('2027-01-02T06:00:00'), NOW).kp.freshness, 'stale');
  assert.equal(normalizeSpaceWeatherKp(at('2027-01-01T06:00:00'), NOW).kp.freshness, 'expired');
});

test('official scales: current key only, strict shape, explicit freshness', () => {
  const result = normalizeSpaceWeatherScales(SCALES, NOW);
  assert.equal(result.scales.G.level, 1);
  assert.equal(result.scales.freshness, 'live');
  assert.equal(normalizeSpaceWeatherScales(null, NOW), null);
  assert.equal(normalizeSpaceWeatherScales({ '1': SCALES['1'] }, NOW), null);
  const bad = JSON.parse(JSON.stringify(SCALES));
  bad['0'].G.Scale = '9';
  assert.equal(normalizeSpaceWeatherScales(bad, NOW), null);
  const old = JSON.parse(JSON.stringify(SCALES));
  old['0'].TimeStamp = '10:00:00';
  assert.equal(normalizeSpaceWeatherScales(old, NOW).scales.freshness, 'expired');
});

test('oversized upstream body is refused', async () => {
  resetSpaceWeatherCacheForTests();
  const huge = 'x'.repeat(1_000_001);
  const fetchImpl = async () => jsonResponse(huge);
  const snapshot = await getSpaceWeatherSnapshot({
    env: { SPACE_WEATHER_ENABLED: 'true' },
    fetchImpl,
    nowMs: NOW,
  });
  assert.equal(snapshot.status, 'unavailable');
});

test('route and panel contracts: flag-gated, no Supabase, no dev info to users', async () => {
  const [route, panel, page, lib] = await Promise.all([
    read('../app/api/space-weather/route.ts'),
    read('../components/SpaceWeatherPanel.tsx'),
    read('../app/space-weather/page.tsx'),
    read('../lib/space-weather.mjs'),
  ]);
  assert.match(route, /SPACE_WEATHER_ENABLED/);
  assert.match(route, /status === 'disabled'/);
  assert.doesNotMatch(route + lib, /from\s+['"][^'"]*supabase|createClient/i);
  assert.doesNotMatch(lib, /process\.env\.(?!SPACE_WEATHER_ENABLED)/);
  // Panel hides itself when disabled/unavailable instead of showing
  // configuration or developer detail.
  assert.match(panel, /data\.status === 'disabled'/);
  assert.doesNotMatch(panel, /SPACE_WEATHER_ENABLED/);
  assert.match(page, /isSpaceWeatherEnabled/);
  // Attribution without implied endorsement is part of the payload copy.
  assert.match(lib, /not affiliated with or endorsed by NOAA/);
});
