import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildCachedNewsRefreshPayload } from '../lib/news-cache-response.mjs';

const now = Date.parse('2026-12-15T16:00:00.000Z');
const recent = '2026-12-15T15:55:00.000Z';

test('cached news response preserves RSS, WHO and NASA publisher attribution and observation time', () => {
  const newsRows = [
    {
      external_id: 'rss-1',
      source_id: 'source-rss',
      category: 'politics',
      title: 'Publisher report: regional diplomatic talks',
      summary: 'A publisher-supplied summary.',
      canonical_url: 'https://www.bbc.com/news/world-1',
      language_code: 'en',
      source_country: null,
      published_at: '2026-12-15T15:40:00.000Z',
      observed_at: recent,
      metadata: { provider: 'BBC News RSS', source_name: 'BBC News — World' },
    },
    {
      external_id: 'aljazeera-1',
      source_id: 'source-rss',
      category: 'conflict',
      title: 'Publisher report: regional security update',
      summary: 'A second publisher report.',
      canonical_url: 'https://www.aljazeera.com/news/2026/12/15/security-update',
      language_code: 'en',
      source_country: null,
      published_at: '2026-12-15T15:35:00.000Z',
      observed_at: recent,
      metadata: { provider: 'BBC News RSS', source_name: 'Al Jazeera — World' },
    },
    {
      external_id: 'who-1',
      source_id: 'source-who',
      category: 'health',
      title: 'WHO reports a disease outbreak update',
      summary: null,
      canonical_url: 'https://www.who.int/emergencies/diseaseoutbreaknews/item/example',
      language_code: 'en',
      source_country: null,
      published_at: '2026-12-15T15:30:00.000Z',
      observed_at: recent,
      metadata: { provider: 'World Health Organization Disease Outbreak News', source_key: 'who-disease-outbreak-news' },
    },
    {
      external_id: 'nasa-1',
      source_id: 'source-nasa',
      category: 'science',
      title: 'NASA/JPL atmospheric fireball observation',
      summary: 'A catalog observation.',
      canonical_url: 'https://cneos.jpl.nasa.gov/fireballs/',
      language_code: 'en',
      source_country: null,
      published_at: null,
      observed_at: recent,
      metadata: { provider: 'NASA/JPL CNEOS Fireball Data API', source_key: 'nasa-cneos-fireballs' },
    },
  ];
  const sourceRows = [
    { id: 'source-rss', source_key: 'bbc-news-rss', last_success_at: recent, last_error_at: null, last_error_code: null },
    { id: 'source-who', source_key: 'who-disease-outbreak-news', last_success_at: recent, last_error_at: null, last_error_code: null },
    { id: 'source-nasa', source_key: 'nasa-cneos-fireballs', last_success_at: recent, last_error_at: null, last_error_code: null },
    { id: 'source-gdelt', source_key: 'gdelt-doc', last_success_at: null, last_error_at: '2026-12-15T15:59:00.000Z', last_error_code: 'GDELT_TimeoutError' },
  ];

  const payload = buildCachedNewsRefreshPayload(newsRows, sourceRows, now);
  assert.equal(payload.status, 'partial');
  assert.equal(payload.persistence, 'served_cache');
  assert.equal(payload.fallbackProvider, 'Multi-publisher RSS');
  assert.equal(payload.sourceError, 'GDELT_TimeoutError');
  assert.equal(payload.articles.length, 4);
  assert.equal(payload.observationFreshness, 'fresh');
  assert.equal(payload.latestObservedAtUtc, recent);
  assert.equal(payload.articles.find((article) => article.url === 'https://www.bbc.com/news/world-1').source, 'BBC News — World');
  assert.equal(payload.articles.find((article) => article.url === 'https://www.aljazeera.com/news/2026/12/15/security-update').source, 'Al Jazeera — World');
  assert.equal(payload.articles.find((article) => article.url === 'https://www.who.int/emergencies/diseaseoutbreaknews/item/example').source, 'WHO Disease Outbreak News');
  assert.equal(payload.articles.find((article) => article.url === 'https://cneos.jpl.nasa.gov/fireballs/').source, 'NASA/JPL CNEOS Fireball Data API');
  assert.equal(payload.articles.find((article) => article.url === 'https://www.bbc.com/news/world-1').publishedAt, '2026-12-15T15:40:00.000Z');
  assert.equal(payload.articles.find((article) => article.url === 'https://www.bbc.com/news/world-1').observedAt, recent);
});

test('a successful GDELT cache is reported as healthy rather than fallback', () => {
  const rows = [{
    external_id: 'gdelt-1',
    source_id: 'source-gdelt',
    category: 'economy',
    title: 'Economic policy update',
    canonical_url: 'https://example.org/news/economy',
    observed_at: recent,
    published_at: null,
    metadata: { provider: 'GDELT DOC 2.0' },
  }];
  const payload = buildCachedNewsRefreshPayload(rows, [
    { id: 'source-gdelt', source_key: 'gdelt-doc', last_success_at: recent, last_error_at: '2026-12-15T15:00:00.000Z', last_error_code: 'GDELT_TimeoutError' },
  ], now);

  assert.equal(payload.status, 'ok');
  assert.equal(payload.sourceError, null);
  assert.equal(payload.fallbackProvider, null);
  assert.equal(payload.articles[0].source, 'GDELT DOC 2.0');
});

test('empty cache returns an explicit unavailable payload without synthetic records', () => {
  const payload = buildCachedNewsRefreshPayload([], [], now);
  assert.equal(payload.status, 'unavailable');
  assert.equal(payload.persistence, 'cache_empty');
  assert.equal(payload.articles.length, 0);
  assert.ok(payload.categoriesUnavailable.length > 0);
});

test('public news route reads the existing REST cache and does not synchronously invoke refresh', async () => {
  const route = await readFile(new URL('../app/api/news/route.ts', import.meta.url), 'utf8');
  assert.match(route, /\/rest\/v1\//);
  assert.match(route, /news_items/);
  assert.match(route, /source_registry/);
  assert.match(route, /AbortSignal\.timeout/);
  assert.match(route, /Promise\.allSettled/);
  assert.doesNotMatch(route, /\/functions\/v1\/news-refresh/);
});

test('a single RSS publisher is not mislabeled as a multi-publisher fallback', () => {
  const rows = [{
    external_id: 'bbc-only',
    source_id: 'source-rss',
    category: 'science',
    title: 'BBC science report',
    canonical_url: 'https://www.bbc.com/news/science-1',
    observed_at: recent,
    published_at: '2026-12-15T15:30:00.000Z',
    metadata: { provider: 'BBC News RSS', source_name: 'BBC News — Science' },
  }];
  const payload = buildCachedNewsRefreshPayload(rows, [
    { id: 'source-rss', source_key: 'bbc-news-rss', last_success_at: recent, last_error_at: null, last_error_code: null },
    { id: 'source-gdelt', source_key: 'gdelt-doc', last_success_at: null, last_error_at: '2026-12-15T15:59:00.000Z', last_error_code: 'GDELT_TimeoutError' },
  ], now);
  assert.equal(payload.status, 'partial');
  assert.equal(payload.fallbackProvider, 'BBC News RSS');
});

test('cached RSS articles remain healthy when GDELT has a newer successful refresh', () => {
  const rows = [{
    external_id: 'rss-with-gdelt-ok',
    source_id: 'source-rss',
    category: 'science',
    title: 'Publisher archive item',
    canonical_url: 'https://www.bbc.com/news/science-archive',
    observed_at: recent,
    published_at: '2026-12-15T15:30:00.000Z',
    metadata: { provider: 'BBC News RSS', source_name: 'BBC News — Science' },
  }];
  const payload = buildCachedNewsRefreshPayload(rows, [
    { id: 'source-rss', source_key: 'bbc-news-rss', last_success_at: recent, last_error_at: null, last_error_code: null },
    { id: 'source-gdelt', source_key: 'gdelt-doc', last_success_at: recent, last_error_at: '2026-12-15T15:00:00.000Z', last_error_code: 'GDELT_TimeoutError' },
  ], now);
  assert.equal(payload.status, 'ok');
  assert.equal(payload.sourceError, null);
  assert.equal(payload.fallbackProvider, null);
});

test('cached articles remain available but source status is partial when diagnostics are unavailable', () => {
  const rows = [{
    external_id: 'cached-without-diagnostics',
    source_id: 'source-rss',
    category: 'politics',
    title: 'Cached publisher update',
    canonical_url: 'https://www.bbc.com/news/world-cache-only',
    observed_at: recent,
    published_at: '2026-12-15T15:40:00.000Z',
    metadata: { provider: 'BBC News RSS', source_name: 'BBC News — World' },
  }];

  const payload = buildCachedNewsRefreshPayload(rows, [], now, {
    sourceDiagnosticsUnavailable: true,
  });

  assert.equal(payload.status, 'partial');
  assert.equal(payload.sourceError, 'NEWS_SOURCE_STATUS_UNAVAILABLE');
  assert.equal(payload.persistence, 'served_cache');
  assert.equal(payload.articles.length, 1);
  assert.equal(payload.articles[0].title, 'Cached publisher update');
});

test('route marks missing enabled source rows as unavailable diagnostics without dropping news', async () => {
  const route = await readFile(new URL('../app/api/news/route.ts', import.meta.url), 'utf8');
  assert.match(route, /sourceResult\.status === 'rejected' \|\| sourceRows\.length === 0/);
  assert.match(route, /sourceDiagnosticsUnavailable/);
});

test('news cache failure uses one bounded read-only GDELT fallback without invoking the refresh Edge Function', async () => {
  const route = await readFile(new URL('../app/api/news/route.ts', import.meta.url), 'utf8');
  assert.match(route, /fetchLiveNewsFallback\(\{ cacheFailureCode \}\)/);
  assert.ok(route.includes("if (newsResult.status === 'rejected')"));
  assert.ok(route.includes("if (newsResult.value.length === 0)"));
  assert.ok(route.includes("return serveLiveFallback('NEWS_CACHE_EMPTY', 200, full);"));
  assert.match(route, /GDELT_LIVE_FALLBACK_CACHE_SECONDS/);
  assert.ok(route.includes('Public news cache unavailable; serving bounded live news fallback'));
  assert.doesNotMatch(route, /\/functions\/v1\/news-refresh/);
});
