import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchCachedHazards } from '../lib/global-sense-cache.mjs';

const now = Date.parse('2026-12-07T02:00:00.000Z');
const headers = { apikey: 'test-key', authorization: 'Bearer test-key' };

function response(rows, ok = true) {
  return { ok, async json() { return rows; } };
}

test('reads only recent active source-attributed USGS and EONET cache rows', async () => {
  let captured;
  const rows = [
    {
      external_id: 'usgs-123',
      title: 'M 4.8 Example Earthquake',
      severity_label: 'M4.8',
      magnitude: 4.8,
      latitude: '10.5',
      longitude: '-70.25',
      location_label: 'Example region',
      occurred_at: '2026-12-07T01:40:00.000Z',
      observed_at: '2026-12-07T01:50:00.000Z',
      source_url: 'https://earthquake.usgs.gov/earthquakes/eventpage/usgs-123',
      source_registry: { source_key: 'usgs-earthquakes' },
    },
    {
      external_id: 'EONET_456',
      title: 'Example wildfire',
      severity_label: 'Unrated (NASA EONET)',
      magnitude: null,
      latitude: 34.2,
      longitude: -118.3,
      location_label: 'Wildfire event geometry',
      occurred_at: '2026-12-07T01:20:00.000Z',
      observed_at: '2026-12-07T01:45:00.000Z',
      source_url: 'https://eonet.gsfc.nasa.gov/api/v3/events/EONET_456',
      source_registry: [{ source_key: 'nasa-eonet' }],
    },
    {
      external_id: 'unknown-1',
      title: 'Untrusted source',
      latitude: 0,
      longitude: 0,
      occurred_at: '2026-12-07T01:00:00.000Z',
      observed_at: '2026-12-07T01:50:00.000Z',
      source_url: 'https://example.com/event',
      source_registry: { source_key: 'unknown-source' },
    },
  ];

  const result = await fetchCachedHazards({
    baseUrl: 'https://example-project.supabase.co',
    headers,
    now,
    fetchImpl: async (url, options) => {
      captured = { url: new URL(url), options };
      return response(rows);
    },
  });

  assert.equal(result.length, 2);
  assert.deepEqual(result.map((item) => item.sourceKey), ['usgs-earthquakes', 'nasa-eonet']);
  assert.equal(result[0].magnitude, 4.8);
  assert.equal(result[1].magnitude, null);
  assert.equal(captured.options.method, 'GET');
  assert.equal(captured.options.cache, 'no-store');
  assert.ok(captured.options.signal instanceof AbortSignal);
  assert.ok(captured.url.pathname.endsWith('/rest/v1/hazard_events'));
  assert.equal(captured.url.searchParams.get('source_registry.source_key'), 'in.(usgs-earthquakes,nasa-eonet)');
  assert.ok(captured.url.searchParams.get('select').includes('source_registry!hazard_events_source_id_fkey!inner(source_key)'));
  assert.equal(captured.url.searchParams.get('status'), 'in.(active,updated)');
});

test('rejects stale, future, malformed, and cross-provider cache rows', async () => {
  const rows = [
    {
      external_id: 'stale', title: 'Stale event', latitude: 1, longitude: 2,
      occurred_at: '2026-12-06T01:00:00.000Z', observed_at: '2026-12-06T01:00:00.000Z',
      source_url: 'https://earthquake.usgs.gov/event', source_registry: { source_key: 'usgs-earthquakes' },
    },
    {
      external_id: 'bad-host', title: 'Wrong host', latitude: 1, longitude: 2,
      occurred_at: '2026-12-07T01:00:00.000Z', observed_at: '2026-12-07T01:50:00.000Z',
      source_url: 'https://example.com/event', source_registry: { source_key: 'usgs-earthquakes' },
    },
    {
      external_id: 'bad-coordinates', title: 'Invalid coordinates', latitude: 91, longitude: 2,
      occurred_at: '2026-12-07T01:00:00.000Z', observed_at: '2026-12-07T01:50:00.000Z',
      source_url: 'https://eonet.gsfc.nasa.gov/event', source_registry: { source_key: 'nasa-eonet' },
    },
    {
      external_id: 'future-observation', title: 'Future observation', latitude: 1, longitude: 2,
      occurred_at: '2026-12-07T01:00:00.000Z', observed_at: '2026-12-07T03:00:00.000Z',
      source_url: 'https://eonet.gsfc.nasa.gov/event', source_registry: { source_key: 'nasa-eonet' },
    },
  ];

  const result = await fetchCachedHazards({
    baseUrl: 'https://example-project.supabase.co',
    headers,
    now,
    fetchImpl: async () => response(rows),
  });
  assert.deepEqual(result, []);
});

test('fails closed on non-Supabase hosts, bad responses, and network errors', async () => {
  let called = false;
  const fetchImpl = async () => {
    called = true;
    return response([]);
  };
  assert.deepEqual(await fetchCachedHazards({ baseUrl: 'https://example.com', headers, fetchImpl, now }), []);
  assert.equal(called, false);

  assert.deepEqual(await fetchCachedHazards({
    baseUrl: 'https://example-project.supabase.co', headers, now,
    fetchImpl: async () => response({}, true),
  }), []);

  assert.deepEqual(await fetchCachedHazards({
    baseUrl: 'https://example-project.supabase.co', headers, now,
    fetchImpl: async () => { throw new Error('network down'); },
  }), []);
});

test('global-sense route awaits cache results and never re-ingests cached observations', async () => {
  const { readFile } = await import('node:fs/promises');
  const route = await readFile(new URL('../app/api/global-sense/route.ts', import.meta.url), 'utf8');
  const awaited = route.indexOf('await Promise.all([cachedRowsPromise, persistencePromise])');
  const filtered = route.indexOf('const fallbackRows = cachedRows.filter');
  const mapped = route.indexOf('const cachedSignals: GlobalSensedSignal[]');
  assert.ok(awaited >= 0 && filtered > awaited && mapped > filtered);
  assert.match(route, /toUsgsHazardPersistenceRows\(liveSignals, observedAt\)/);
  assert.match(route, /toEonetHazardPersistenceRows\(liveSignals, observedAt\)/);
  assert.match(route, /dataMode/);
  assert.match(route, /oldestObservedAtUtc/);
});
