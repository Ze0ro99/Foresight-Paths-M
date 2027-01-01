import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GLOBAL_SENSE_SOURCE_KEYS,
  REGIONAL_STALE_CACHE_MAX_AGE_MS,
  createStaleIfErrorCache,
  deriveGlobalSenseStatus,
} from '../lib/global-sense-status.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const route = read('../app/api/global-sense/route.ts');
const snapshotRoute = read('../app/api/global-sense/snapshot/route.ts');
const hud = read('../components/MapSignalHud.tsx');
const workspace = read('../components/ResearchWorkspace.tsx');

const allOk = Object.fromEntries(GLOBAL_SENSE_SOURCE_KEYS.map((key) => [key, 'ok']));

test('phase28a: thirteen sources are the aggregate universe', () => {
  assert.equal(GLOBAL_SENSE_SOURCE_KEYS.length, 13);
  assert.deepEqual(
    [...GLOBAL_SENSE_SOURCE_KEYS].sort(),
    ['afad', 'bmkg', 'emsc', 'ga', 'gdacs', 'geonet', 'imo', 'ingv', 'jma', 'nasaEonet', 'noa', 'noaa', 'usgs'],
  );
});

test('phase28a: all thirteen live is the only ok/live response', () => {
  assert.deepEqual(deriveGlobalSenseStatus(allOk), {
    status: 'ok', dataMode: 'live', okCount: 13, cachedCount: 0, unavailableCount: 0, totalCount: 13,
  });
});

test('phase28a: live regression 2027-01-01 — 12/13 ok with NOA unavailable is partial/mixed, never ok/live', () => {
  const result = deriveGlobalSenseStatus({ ...allOk, noa: 'unavailable' });
  assert.equal(result.status, 'partial');
  assert.equal(result.dataMode, 'mixed');
  assert.equal(result.okCount, 12);
  assert.equal(result.unavailableCount, 1);
});

test('phase28a: any single cached or unavailable source downgrades the aggregate', () => {
  for (const key of GLOBAL_SENSE_SOURCE_KEYS) {
    for (const value of ['cached', 'unavailable']) {
      const result = deriveGlobalSenseStatus({ ...allOk, [key]: value });
      assert.equal(result.status, 'partial', `${key}=${value}`);
      assert.equal(result.dataMode, 'mixed', `${key}=${value}`);
    }
  }
});

test('phase28a: nothing served is unavailable; cached-only is partial/cached, never live', () => {
  const none = Object.fromEntries(GLOBAL_SENSE_SOURCE_KEYS.map((key) => [key, 'unavailable']));
  assert.deepEqual(deriveGlobalSenseStatus(none), {
    status: 'unavailable', dataMode: 'unavailable', okCount: 0, cachedCount: 0, unavailableCount: 13, totalCount: 13,
  });
  const cachedOnly = Object.fromEntries(GLOBAL_SENSE_SOURCE_KEYS.map((key) => [key, 'cached']));
  const cachedResult = deriveGlobalSenseStatus(cachedOnly);
  assert.equal(cachedResult.status, 'partial');
  assert.equal(cachedResult.dataMode, 'cached');
  const cachedPlusDown = { ...cachedOnly, noa: 'unavailable', usgs: 'unavailable' };
  const mixedDown = deriveGlobalSenseStatus(cachedPlusDown);
  assert.equal(mixedDown.status, 'partial');
  assert.equal(mixedDown.dataMode, 'cached');
});

test('phase28a: missing or unknown per-source values never count as live', () => {
  assert.equal(deriveGlobalSenseStatus(null).status, 'unavailable');
  assert.equal(deriveGlobalSenseStatus(undefined).dataMode, 'unavailable');
  assert.equal(deriveGlobalSenseStatus({}).unavailableCount, 13);
  const partialMap = deriveGlobalSenseStatus({ usgs: 'ok', nasaEonet: 'ok', gdacs: 'ok' });
  assert.equal(partialMap.status, 'partial');
  assert.equal(partialMap.dataMode, 'mixed');
  assert.equal(deriveGlobalSenseStatus({ ...allOk, noa: 'registered' }).status, 'partial');
});

test('phase28a stale-if-error: cold cache misses, so first visitor stays unavailable', () => {
  const cache = createStaleIfErrorCache();
  assert.equal(cache.recall('noa', 1_000_000), null);
  assert.equal(cache.size, 0);
});

test('phase28a stale-if-error: last success is served with capture time and age, capped at 6h', () => {
  const cache = createStaleIfErrorCache();
  const t0 = 1_800_000_000_000;
  const records = [{ id: 'noa-1', magnitude: 4.6 }];
  assert.equal(cache.remember('noa', records, t0), true);
  const hit = cache.recall('noa', t0 + 45 * 60_000);
  assert.equal(hit.storedAtMs, t0);
  assert.equal(hit.ageMs, 45 * 60_000);
  assert.deepEqual(hit.records, records);
  // Exactly at the ceiling is still servable; past it is evicted forever.
  assert.ok(cache.recall('noa', t0 + REGIONAL_STALE_CACHE_MAX_AGE_MS));
  assert.equal(cache.recall('noa', t0 + REGIONAL_STALE_CACHE_MAX_AGE_MS + 1), null);
  assert.equal(cache.recall('noa', t0 + 60_000), null, 'expired entry must not resurrect');
  assert.equal(REGIONAL_STALE_CACHE_MAX_AGE_MS, 6 * 60 * 60 * 1000);
});

test('phase28a stale-if-error: only the last success is kept, including a truthful empty one', () => {
  const cache = createStaleIfErrorCache();
  cache.remember('imo', [{ id: 'old' }], 1000);
  cache.remember('imo', [{ id: 'new' }], 2000);
  assert.deepEqual(cache.recall('imo', 3000).records, [{ id: 'new' }]);
  cache.remember('imo', [], 4000);
  assert.deepEqual(cache.recall('imo', 5000).records, []);
});

test('phase28a stale-if-error: record cap, copy isolation and invalid input rejection', () => {
  const cache = createStaleIfErrorCache({ maxRecordsPerSource: 2 });
  const records = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  cache.remember('ga', records, 1000);
  records.push({ id: 'mutated' });
  assert.deepEqual(cache.recall('ga', 2000).records, [{ id: 'a' }, { id: 'b' }]);
  assert.equal(cache.remember('', [], 1000), false);
  assert.equal(cache.remember('ga', 'not-an-array', 1000), false);
  assert.equal(cache.remember('ga', [], Number.NaN), false);
  assert.equal(cache.recall('ga', Number.NaN), null);
  // A future-dated entry (clock skew) is evicted, never served as fresh.
  cache.remember('jma', [{ id: 'x' }], 10_000);
  assert.equal(cache.recall('jma', 9_999), null);
});

test('phase28a route: aggregate derives from all thirteen source statuses', () => {
  assert.match(route, /deriveGlobalSenseStatus\(sourceStatus\)/);
  assert.doesNotMatch(route, /liveSourceCount === 3/);
  assert.doesNotMatch(route, /servedSourceCount/);
  for (const key of GLOBAL_SENSE_SOURCE_KEYS) {
    assert.match(route, new RegExp(`\\b${key}:`), `sourceStatus/sourceErrors must include ${key}`);
  }
  // sourceErrors stays complete for every source, gdacs first (contract).
  assert.match(route, /sourceErrors:\s*\{\s*gdacs:/);
  const errorsBlock = route.slice(route.indexOf('sourceErrors: {'), route.indexOf('sourceProviders:'));
  for (const key of GLOBAL_SENSE_SOURCE_KEYS) {
    assert.match(errorsBlock, new RegExp(`\\b${key}:`), `sourceErrors missing ${key}`);
  }
  assert.match(route, /sourceCountsSummary/);
});

test('phase28a route: regional stale-if-error is in-memory, labelled and deduped', () => {
  assert.match(route, /createStaleIfErrorCache\(\{ maxAgeMs: REGIONAL_STALE_CACHE_MAX_AGE_MS \}\)/);
  assert.match(route, /regionalStaleCache\.remember\(catalogue\.key, catalogue\.features, sourceClockMs\)/);
  assert.match(route, /regionalStaleCache\.recall\(catalogue\.key, sourceClockMs\)/);
  // Cached regional sources report 'cached', never 'ok', with age disclosure.
  assert.match(route, /noa: regionalStats\.noa\.available \? 'ok' : regionalStats\.noa\.cached \? 'cached' : 'unavailable'/);
  assert.match(route, /regionalStaleIfError/);
  assert.match(route, /cachedAtUtc/);
  assert.match(route, /ageMinutes/);
  assert.match(route, /' · cached'/);
  assert.match(route, /cached data is not live telemetry/);
  // Same dedupe path as live records, including against cached USGS.
  assert.match(route, /matchSeismicIncident\(event, liveSignals\)/);
  assert.match(route, /'NOA_Seismic'\]\)/);
  // No new persistence: regional sources stay live_only_not_persisted and
  // the only writes remain the gated USGS/EONET persistHazards calls.
  assert.match(route, /noa: 'live_only_not_persisted'/);
  assert.doesNotMatch(route, /persistHazards\('noa|ingest_hazard_batch.*regional/);
});

test('phase28a HUD: all thirteen sources listed, cached never shown as LIVE', () => {
  for (const key of GLOBAL_SENSE_SOURCE_KEYS) {
    assert.match(hud, new RegExp(`key: '${key}'`), `HUD missing ${key}`);
  }
  assert.match(hud, /cached \? \(ar \? 'مخزن' : 'CACHE'\)/);
  assert.match(hud, /const online = status === 'ok' \|\| status === 'live'/);
});

test('phase28a snapshot: empty/error is unavailable (503), never cached-as-data', () => {
  assert.doesNotMatch(snapshotRoute, /status: 'unavailable', dataMode: 'cached'/);
  assert.match(snapshotRoute, /dataMode: signals\.length > 0 \? 'cached' : 'unavailable'/);
  assert.match(snapshotRoute, /snapshotStatus === 'unavailable'/);
  assert.match(snapshotRoute, /status: 503/);
  assert.match(snapshotRoute, /sourceErrors: \{/);
  assert.match(snapshotRoute, /no_persisted_observations_within_6h/);
  // Snapshot is never 'ok'/'live': persisted observations only.
  assert.doesNotMatch(snapshotRoute, /dataMode: 'live'|status: 'ok'/);
});

test('phase28a workspace: coverage header requires all thirteen sources ok', () => {
  assert.match(workspace, /Object\.keys\(senseSourceStatus\)\.length >= 13/);
  assert.match(workspace, /Object\.values\(senseSourceStatus\)\.every\(\(value\) => value === 'ok'\)/);
  assert.doesNotMatch(workspace, /senseSourceStatus\?\.emsc === 'ok'\s*\n?\s*\? 'تغطية المصادر: جميع/);
});
