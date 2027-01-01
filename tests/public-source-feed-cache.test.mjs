import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const NEWS_FALLBACK = new URL('../lib/news-live-fallback.mjs', import.meta.url);

const NEWS = new URL('../app/api/news/route.ts', import.meta.url);
const GLOBAL = new URL('../app/api/global-sense/route.ts', import.meta.url);

test('public news responses are CDN cached only when a usable feed is available', async () => {
  const [route, fallback] = await Promise.all([
    readFile(NEWS, 'utf8'),
    readFile(NEWS_FALLBACK, 'utf8'),
  ]);
  assert.match(route, /const cacheable = status === 200/);
  assert.match(route, /\.status !== 'unavailable'/);
  assert.match(route, /Cache-Control': `public, max-age=0, s-maxage=\${cacheSeconds}, stale-while-revalidate=300`/);
  assert.match(route, /Vercel-CDN-Cache-Control': `public, s-maxage=\${cacheSeconds}, stale-while-revalidate=300`/);
  assert.match(fallback, /GDELT_LIVE_FALLBACK_CACHE_SECONDS = 120/);
  assert.match(route, /jsonResponse\(full \? fallback\.payload : compactNewsPayload\(fallback\.payload\), 200, GDELT_LIVE_FALLBACK_CACHE_SECONDS\)/);
  assert.match(route, /: \{ 'Cache-Control': 'no-store' \}/);
  assert.match(route, /mergeDisasterNewsArticles\(payload, disasterArticles, now\)/);
});

test('global-sense caches only successful or partial public observations', async () => {
  const route = await readFile(GLOBAL, 'utf8');
  assert.match(route, /const responseStatus = status === 'unavailable' \? 503 : 200/);
  assert.match(route, /const cacheHeaders(?:: Record<string, string>)? = responseStatus === 200/);
  assert.match(route, /'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=120'/);
  assert.match(route, /'Vercel-CDN-Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120'/);
  assert.match(route, /: \{ 'Cache-Control': 'no-store' \}/);
  assert.match(route, /headers: cacheHeaders/);
  assert.match(route, /status: responseStatus/);
});

test('public news cache reads remain bounded and retain observation freshness metadata', async () => {
  const [newsRoute, globalRoute] = await Promise.all([
    readFile(NEWS, 'utf8'),
    readFile(GLOBAL, 'utf8'),
  ]);
  assert.ok(newsRoute.includes("'/rest/v1/'") && newsRoute.includes("'news_items'"));
  assert.ok(newsRoute.includes("'/rest/v1/'") && newsRoute.includes("'source_registry'"));
  assert.ok(newsRoute.includes('NEWS_CACHE_TIMEOUT_MS = 3500'));
  assert.ok(newsRoute.includes('SOURCE_REGISTRY_TIMEOUT_MS = 1500'));
  assert.ok(newsRoute.includes('AbortSignal.timeout'));
  assert.ok(newsRoute.includes('CACHE_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000'));
  assert.ok(!newsRoute.includes('/functions/v1/news-refresh'));
  assert.match(globalRoute, /timeoutMs: 2500/);
  assert.match(globalRoute, /oldestObservedAtUtc/);
  assert.match(globalRoute, /cachedUsgsCount/);
  assert.match(globalRoute, /cachedEonetCount/);
});
