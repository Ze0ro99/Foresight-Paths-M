import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createMcpReadCache } from '../lib/mcp-read-cache.mjs';

test('MCP read cache coalesces concurrent misses into one upstream load', async () => {
  const cache = createMcpReadCache({ freshMs: 60_000, staleIfErrorMs: 300_000 });
  let loads = 0;
  let release;
  const loader = () => new Promise((resolve) => {
    loads += 1;
    release = () => resolve([{ id: 1 }]);
  });
  const first = cache.get('news', loader, () => 1_000);
  const second = cache.get('news', loader, () => 1_000);
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(loads, 1);
  assert.deepEqual(a.value, [{ id: 1 }]);
  assert.deepEqual(b.value, [{ id: 1 }]);
  assert.equal(a.cache.status, 'miss');
  assert.equal(a.cache.stale, false);
});

test('MCP read cache reports hit age honestly and refreshes after the fresh window', async () => {
  const cache = createMcpReadCache({ freshMs: 60_000, staleIfErrorMs: 300_000 });
  let loads = 0;
  const loader = async () => [{ load: ++loads }];
  const miss = await cache.get('news', loader, () => 0);
  assert.equal(miss.cache.ageSeconds, 0);
  const hit = await cache.get('news', loader, () => 30_000);
  assert.equal(loads, 1);
  assert.equal(hit.cache.status, 'hit');
  assert.equal(hit.cache.ageSeconds, 30);
  assert.equal(hit.cache.fetchedAtUtc, new Date(0).toISOString());
  const refreshed = await cache.get('news', loader, () => 61_000);
  assert.equal(loads, 2);
  assert.equal(refreshed.cache.status, 'miss');
  assert.deepEqual(refreshed.value, [{ load: 2 }]);
});

test('MCP read cache serves labelled stale data only inside the stale-if-error window', async () => {
  const cache = createMcpReadCache({ freshMs: 60_000, staleIfErrorMs: 300_000 });
  await cache.get('hazards', async () => [{ id: 'old' }], () => 0);
  const stale = await cache.get('hazards', async () => { throw new Error('upstream_down'); }, () => 120_000);
  assert.equal(stale.cache.status, 'stale');
  assert.equal(stale.cache.stale, true);
  assert.equal(stale.cache.ageSeconds, 120);
  assert.deepEqual(stale.value, [{ id: 'old' }]);
  await assert.rejects(
    cache.get('hazards', async () => { throw new Error('upstream_down'); }, () => 301_000),
    /upstream_down/,
  );
});

test('MCP read cache never caches failures and evicts least-recently-used entries', async () => {
  const cache = createMcpReadCache({ freshMs: 60_000, staleIfErrorMs: 300_000, maxEntries: 2 });
  await assert.rejects(cache.get('bad', async () => { throw new Error('nope'); }, () => 0), /nope/);
  const recovered = await cache.get('bad', async () => ['ok'], () => 1_000);
  assert.deepEqual(recovered.value, ['ok']);
  await cache.get('a', async () => ['a'], () => 2_000);
  // Touch 'bad' so 'a' becomes least recently used, then overflow.
  await cache.get('bad', async () => ['unused'], () => 3_000);
  await cache.get('b', async () => ['b'], () => 4_000);
  assert.equal(cache.size(), 2);
  let reloads = 0;
  await cache.get('a', async () => { reloads += 1; return ['a2']; }, () => 5_000);
  assert.equal(reloads, 1);
});

test('MCP route wires the bounded cache, freshness metadata and a lifecycle rate limit', async () => {
  const route = await readFile(new URL('../app/api/mcp/route.ts', import.meta.url), 'utf8');
  assert.match(route, /createMcpReadCache/);
  assert.match(route, /publicDatasetCache/);
  assert.match(route, /persistedSignalCache/);
  assert.match(route, /consumeMcpLifecycleRateLimit/);
  assert.match(route, /cache: datasetResult\.cache/);
  assert.match(route, /generatedAtUtc: new Date\(\)\.toISOString\(\)/);
  assert.doesNotMatch(route, /publicDatasetCache\.clear\(\)/);
  // JSON-RPC POST bodies are not CDN-cacheable; responses stay no-store.
  assert.match(route, /'Cache-Control': 'no-store'/);
});
