import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchLiveGdeltNewsFallback,
  GDELT_LIVE_FALLBACK_CACHE_SECONDS,
  GDELT_LIVE_FALLBACK_TIMEOUT_MS,
} from '../lib/news-live-fallback.mjs';
import { GDELT_BROAD_QUERY } from '../supabase/functions/news-refresh/workbench.mjs';

const NOW = Date.parse('2026-12-21T20:00:00.000Z');

function response(body, { status = 200, contentType = 'application/json' } = {}) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        if (name.toLowerCase() === 'content-type') return contentType;
        if (name.toLowerCase() === 'content-length') return String(new TextEncoder().encode(raw).byteLength);
        return null;
      },
    },
    text: async () => raw,
  };
}

const validArticle = {
  title: 'Strong earthquake reported near the coast',
  url: 'https://news.example.org/world/earthquake-report',
  seendate: '20261221T195500Z',
  language: 'English',
  sourcecountry: 'US',
};

test('GDELT fallback is one bounded public request and reports unpersisted partial news', async () => {
  let calls = 0;
  let requestedUrl;
  let requestedOptions;
  const result = await fetchLiveGdeltNewsFallback({
    now: NOW,
    cacheFailureCode: 'NEWS_CACHE_READ_TIMEOUT',
    fetchImpl: async (url, options) => {
      calls += 1;
      requestedUrl = new URL(url);
      requestedOptions = options;
      return response({ articles: [validArticle] });
    },
  });

  assert.equal(calls, 1);
  assert.equal(requestedUrl.origin, 'https://api.gdeltproject.org');
  assert.equal(requestedUrl.pathname, '/api/v2/doc/doc');
  assert.equal(requestedUrl.searchParams.get('query'), GDELT_BROAD_QUERY);
  assert.equal(requestedUrl.searchParams.get('mode'), 'ArtList');
  assert.equal(requestedUrl.searchParams.get('format'), 'json');
  assert.equal(requestedUrl.searchParams.get('maxrecords'), '25');
  assert.equal(requestedUrl.searchParams.get('sort'), 'DateDesc');
  assert.equal(requestedUrl.searchParams.get('timespan'), '1d');
  assert.equal(requestedOptions.method, 'GET');
  assert.equal(requestedOptions.cache, 'no-store');
  assert.equal(requestedOptions.redirect, 'error');
  assert.ok(requestedOptions.signal);
  assert.deepEqual(Object.keys(requestedOptions.headers), ['Accept']);

  assert.equal(result.usedFallback, true);
  assert.equal(result.errorCode, null);
  assert.equal(result.payload.status, 'partial');
  assert.equal(result.payload.persistence, 'skipped_source_unavailable');
  assert.equal(result.payload.sourceError, 'NEWS_CACHE_READ_TIMEOUT');
  assert.equal(result.payload.sourceCauseCode, null);
  assert.equal(result.payload.articles.length, 1);
  assert.equal(result.payload.articles[0].source, 'GDELT DOC 2.0');
  assert.equal(result.payload.articles[0].observedAt, '2026-12-21T19:55:00.000Z');
  assert.equal(result.payload.articles[0].publishedAt, null);
  assert.equal(result.payload.articles[0].summary, null);
  assert.equal(result.payload.observationFreshness, 'fresh');
});

test('GDELT fallback rejects malformed, unsafe and stale records without fabricating articles', async () => {
  const result = await fetchLiveGdeltNewsFallback({
    now: NOW,
    fetchImpl: async () => response({
      articles: [
        { ...validArticle, url: 'javascript:alert(1)' },
        { ...validArticle, url: 'https://user:password@news.example.org/story' },
        { ...validArticle, seendate: '20261201T195500Z' },
        { ...validArticle, seendate: 'invalid' },
      ],
    }),
  });

  assert.equal(result.usedFallback, false);
  assert.equal(result.payload.status, 'unavailable');
  assert.equal(result.payload.persistence, 'skipped_source_unavailable');
  assert.equal(result.payload.articles.length, 0);
  assert.equal(result.errorCode, 'GDELT_NO_VALID_RECORDS');
});

test('GDELT fallback does not retry on rate limiting and preserves a safe provider code', async () => {
  let calls = 0;
  const result = await fetchLiveGdeltNewsFallback({
    now: NOW,
    cacheFailureCode: 'NEWS_CACHE_READ_TIMEOUT',
    fetchImpl: async () => {
      calls += 1;
      return response('Too many requests', { status: 429, contentType: 'text/plain' });
    },
  });

  assert.equal(calls, 1);
  assert.equal(result.usedFallback, false);
  assert.equal(result.errorCode, 'GDELT_RATE_LIMITED');
  assert.equal(result.httpStatus, 429);
  assert.equal(result.payload.sourceCauseCode, 'GDELT_RATE_LIMITED');
  assert.equal(result.payload.sourceHttpStatus, 429);
});

test('GDELT fallback maps timeouts to a stable code and does not leak exception details', async () => {
  const privateError = new Error('private upstream URL and header details');
  privateError.name = 'TimeoutError';
  const result = await fetchLiveGdeltNewsFallback({
    now: NOW,
    fetchImpl: async () => { throw privateError; },
  });

  assert.equal(result.usedFallback, false);
  assert.equal(result.errorCode, 'GDELT_LIVE_FALLBACK_TIMEOUT');
  assert.equal(result.payload.sourceCauseCode, 'GDELT_LIVE_FALLBACK_TIMEOUT');
  assert.equal(JSON.stringify(result.payload).includes('private upstream'), false);
});

test('GDELT fallback has a short timeout and a CDN cache interval above its minimum request spacing', () => {
  assert.equal(GDELT_LIVE_FALLBACK_TIMEOUT_MS, 2500);
  assert.equal(GDELT_LIVE_FALLBACK_CACHE_SECONDS, 120);
  assert.ok(GDELT_LIVE_FALLBACK_CACHE_SECONDS >= 5);
});
