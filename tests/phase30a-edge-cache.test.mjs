import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  cacheableResponseWindows,
  edgeCacheKey,
  edgeCacheRouteFor,
  withEdgeCache,
} from '../lib/edge-cache.mjs';

function fakeCache() {
  const entries = new Map();
  return {
    entries,
    async match(request) {
      const stored = entries.get(request.url);
      return stored ? stored.clone() : undefined;
    },
    async put(request, response) {
      entries.set(request.url, response.clone());
    },
  };
}

function jsonResponse(body, cacheControl, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': cacheControl },
  });
}

const PUBLIC_CC = 'public, max-age=0, s-maxage=30, stale-while-revalidate=120';

test('only allowlisted public GETs without credentials are eligible', () => {
  const ok = new Request('https://example.workers.dev/api/global-sense');
  assert.ok(edgeCacheRouteFor(ok));
  // Personalized / authenticated / write traffic never caches.
  assert.equal(edgeCacheRouteFor(new Request('https://x.dev/api/global-sense', { headers: { cookie: 'a=b' } })), null);
  assert.equal(edgeCacheRouteFor(new Request('https://x.dev/api/global-sense', { headers: { authorization: 'Bearer t' } })), null);
  assert.equal(edgeCacheRouteFor(new Request('https://x.dev/api/mcp', { method: 'POST' })), null);
  assert.equal(edgeCacheRouteFor(new Request('https://x.dev/api/pi/wallet')), null);
  assert.equal(edgeCacheRouteFor(new Request('https://x.dev/api/payments/quote')), null);
  // Client revalidation and free-form variants bypass.
  assert.equal(edgeCacheRouteFor(new Request('https://x.dev/api/news', { headers: { 'cache-control': 'no-cache' } })), null);
  assert.equal(edgeCacheRouteFor(new Request('https://x.dev/api/agent-catalog?q=search')), null);
  assert.equal(edgeCacheRouteFor(new Request('https://x.dev/api/public-data?since=2027-01-01')), null);
  // Cron self-refresh host always executes the route.
  assert.equal(edgeCacheRouteFor(new Request('https://foresight-paths-m/api/global-sense')), null);
});

test('cache key keeps only parameters the route reads', () => {
  const route = edgeCacheRouteFor(new Request('https://x.dev/api/news?full=1&junk=random'));
  assert.equal(
    edgeCacheKey(new Request('https://x.dev/api/news?junk=random&full=1'), route),
    'https://x.dev/api/news?full=1',
  );
  const plain = edgeCacheRouteFor(new Request('https://x.dev/api/global-sense?bust=123'));
  assert.equal(
    edgeCacheKey(new Request('https://x.dev/api/global-sense?bust=456'), plain),
    'https://x.dev/api/global-sense',
  );
});

test('only route-approved public JSON 200s are storable', () => {
  assert.deepEqual(cacheableResponseWindows(jsonResponse({}, PUBLIC_CC)), { freshSeconds: 30, swrSeconds: 120 });
  assert.equal(cacheableResponseWindows(jsonResponse({}, 'no-store')), null);
  assert.equal(cacheableResponseWindows(jsonResponse({}, 'private, s-maxage=30')), null);
  assert.equal(cacheableResponseWindows(jsonResponse({}, 'public, max-age=60')), null);
  assert.equal(cacheableResponseWindows(jsonResponse({}, PUBLIC_CC, 503)), null);
  const withLanguageVariant = jsonResponse({}, PUBLIC_CC);
  withLanguageVariant.headers.set('vary', 'Accept-Language');
  assert.equal(cacheableResponseWindows(withLanguageVariant), null);
  const withNextRscVariant = jsonResponse({}, PUBLIC_CC);
  withNextRscVariant.headers.set('vary', 'RSC, Next-Router-State-Tree');
  assert.equal(cacheableResponseWindows(withNextRscVariant), null);
  const withCookie = jsonResponse({}, PUBLIC_CC);
  withCookie.headers.set('set-cookie', 'session=1');
  assert.equal(cacheableResponseWindows(withCookie), null);
});

test('miss stores, fresh hit skips origin, internal headers stripped', async () => {
  const cache = fakeCache();
  let originCalls = 0;
  let clock = 1_000_000;
  const origin = async () => {
    originCalls += 1;
    return jsonResponse({ fetchedAtUtc: 't0', n: originCalls }, PUBLIC_CC);
  };
  const request = () => new Request('https://x.dev/api/global-sense');
  const first = await withEdgeCache(request(), origin, { cache, now: () => clock });
  assert.equal(first.headers.get('x-foresight-edge-cache'), 'miss');
  clock += 10_000;
  const second = await withEdgeCache(request(), origin, { cache, now: () => clock });
  assert.equal(second.headers.get('x-foresight-edge-cache'), 'hit');
  assert.equal(second.headers.get('age'), '10');
  assert.equal(second.headers.get('cache-control'), PUBLIC_CC);
  assert.equal(second.headers.get('x-foresight-stored-at'), null);
  assert.equal(originCalls, 1);
  assert.deepEqual(await second.json(), { fetchedAtUtc: 't0', n: 1 });
});

test('stale-while-revalidate serves labelled stale and refreshes once in background', async () => {
  const cache = fakeCache();
  let originCalls = 0;
  let clock = 2_000_000;
  const background = [];
  const origin = async () => {
    originCalls += 1;
    return jsonResponse({ n: originCalls }, PUBLIC_CC);
  };
  const request = () => new Request('https://x.dev/api/news');
  const options = { cache, now: () => clock, waitUntil: (p) => background.push(p) };
  await withEdgeCache(request(), origin, options);
  await Promise.all(background.splice(0)); // flush the background store
  clock += 60_000; // past s-maxage=30, inside SWR=120
  const stale = await withEdgeCache(request(), origin, options);
  assert.equal(stale.headers.get('x-foresight-edge-cache'), 'stale-while-revalidate');
  assert.deepEqual(await stale.json(), { n: 1 });
  await Promise.all(background);
  const refreshed = await withEdgeCache(request(), origin, options);
  assert.equal(refreshed.headers.get('x-foresight-edge-cache'), 'hit');
  assert.deepEqual(await refreshed.json(), { n: 2 });
});

test('stale-if-error is bounded and labelled; health never serves stale', async () => {
  const cache = fakeCache();
  let clock = 3_000_000;
  let fail = false;
  const origin = async () => {
    if (fail) return jsonResponse({ status: 'unavailable' }, 'no-store', 503);
    return jsonResponse({ n: 1 }, PUBLIC_CC);
  };
  const options = { cache, now: () => clock };
  await withEdgeCache(new Request('https://x.dev/api/global-sense'), origin, options);
  fail = true;
  clock += 600_000; // beyond SWR (150s), inside stale-if-error (30+1800s)
  const stale = await withEdgeCache(new Request('https://x.dev/api/global-sense'), origin, options);
  assert.equal(stale.status, 200);
  assert.equal(stale.headers.get('x-foresight-edge-cache'), 'stale-if-error');
  assert.match(stale.headers.get('warning') || '', /110/);
  clock += 2_000_000; // beyond the bound: honest 503, no ancient body
  const expired = await withEdgeCache(new Request('https://x.dev/api/global-sense'), origin, options);
  assert.equal(expired.status, 503);

  const healthCache = fakeCache();
  let healthClock = 4_000_000;
  let healthFail = false;
  const healthOrigin = async () => (healthFail
    ? jsonResponse({ status: 'down' }, 'no-store', 503)
    : jsonResponse({ status: 'ok' }, PUBLIC_CC));
  const healthOptions = { cache: healthCache, now: () => healthClock };
  await withEdgeCache(new Request('https://x.dev/api/health'), healthOrigin, healthOptions);
  healthFail = true;
  healthClock += 600_000;
  const health = await withEdgeCache(new Request('https://x.dev/api/health'), healthOrigin, healthOptions);
  assert.equal(health.status, 503);
});

test('no-store origin responses are never pinned at the edge', async () => {
  const cache = fakeCache();
  let originCalls = 0;
  const origin = async () => {
    originCalls += 1;
    return jsonResponse({ status: 'partial' }, 'no-store');
  };
  const request = () => new Request('https://x.dev/api/intelligence/overview');
  await withEdgeCache(request(), origin, { cache });
  await withEdgeCache(request(), origin, { cache });
  assert.equal(originCalls, 2);
  assert.equal(cache.entries.size, 0);
});

test('worker wires the edge cache around dispatch, cron refresh untouched', async () => {
  const worker = await readFile(new URL('../cloudflare-worker.ts', import.meta.url), 'utf8');
  assert.match(worker, /withEdgeCache\(request, dispatch/);
  assert.match(worker, /caches\.default/);
  assert.match(worker, /refreshAll\(service, controller\)/);
  assert.doesNotMatch(worker, /SUPABASE_SECRET_KEY|PI_APP_SESSION_SECRET|GEMINI_API_KEY/);
});

test('public market/dollar/kev/snapshot headers pin max-age=0 and CDN mirror', async () => {
  for (const path of [
    '../app/api/market-indicators/route.ts',
    '../app/api/dollar-stress-index/route.ts',
    '../app/api/cyber/kev/route.ts',
    '../app/api/global-sense/snapshot/route.ts',
  ]) {
    const source = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.match(source, /max-age=0, s-maxage=/, path);
    assert.match(source, /Vercel-CDN-Cache-Control/, path);
    assert.doesNotMatch(source, /'Cache-Control': 'public, s-maxage=/, path);
  }
});
