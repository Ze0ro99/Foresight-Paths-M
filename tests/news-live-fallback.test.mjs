import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchLiveNewsFallback,
  BBC_RSS_LIVE_FALLBACK_TIMEOUT_MS,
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

const validBbcRss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>BBC News - World</title>
<item>
  <title>World leaders discuss a major regional agreement</title>
  <link>https://www.bbc.com/news/world-12345678</link>
  <pubDate>Mon, 21 Dec 2026 19:58:00 GMT</pubDate>
  <description><![CDATA[The latest publisher report from BBC News.]]></description>
</item>
<item>
  <title>Unsafe off-site story must not be exposed</title>
  <link>https://untrusted.example.org/story</link>
  <pubDate>Mon, 21 Dec 2026 19:59:00 GMT</pubDate>
</item>
<item>
  <title>Insecure BBC link must not be exposed</title>
  <link>http://www.bbc.com/news/world-87654321</link>
  <pubDate>Mon, 21 Dec 2026 19:59:00 GMT</pubDate>
</item>
</channel></rss>`

function timeoutError(name = 'TimeoutError') {
  const error = new Error('private upstream URL and header details');
  error.name = name;
  return error;
}

test('GDELT fallback is one bounded public request and reports unpersisted partial news', async () => {
  let calls = 0;
  let requestedUrl;
  let requestedOptions;
  const result = await fetchLiveNewsFallback({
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
  assert.equal(result.provider, 'GDELT DOC 2.0');
  assert.equal(result.errorCode, null);
  assert.equal(result.payload.status, 'partial');
  assert.equal(result.payload.persistence, 'skipped_source_unavailable');
  assert.equal(result.payload.sourceError, 'NEWS_CACHE_READ_TIMEOUT');
  assert.equal(result.payload.sourceCauseCode, null);
  assert.equal(result.payload.articles.length, 1);
  assert.equal(result.payload.articles[0].source, 'GDELT DOC 2.0');
  assert.equal(result.payload.articles[0].observedAt, '2026-12-21T19:55:00.000Z');
  assert.equal(result.payload.articles[0].publishedAt, null);
  assert.equal(result.payload.observationFreshness, 'fresh');
});

test('GDELT timeout falls back once to fixed BBC World RSS and preserves publisher and observation times', async () => {
  const requested = [];
  const result = await fetchLiveNewsFallback({
    now: NOW,
    cacheFailureCode: 'NEWS_CACHE_READ_TIMEOUT',
    fetchImpl: async (url, options) => {
      requested.push({ url: new URL(url), options });
      if (requested.length === 1) throw timeoutError();
      return response(validBbcRss, { contentType: 'application/rss+xml; charset=utf-8' });
    },
  });

  assert.equal(requested.length, 2);
  assert.equal(requested[0].url.origin, 'https://api.gdeltproject.org');
  assert.equal(requested[1].url.toString(), 'https://feeds.bbci.co.uk/news/world/rss.xml');
  assert.equal(requested[1].options.method, 'GET');
  assert.equal(requested[1].options.cache, 'no-store');
  assert.equal(requested[1].options.redirect, 'error');
  assert.ok(requested[1].options.signal);
  assert.equal(result.usedFallback, true);
  assert.equal(result.provider, 'BBC News RSS');
  assert.equal(result.errorCode, null);
  assert.equal(result.payload.status, 'partial');
  assert.equal(result.payload.persistence, 'skipped_source_unavailable');
  assert.equal(result.payload.fallbackProvider, 'BBC News RSS');
  assert.equal(result.payload.sourceError, 'NEWS_CACHE_READ_TIMEOUT');
  assert.equal(result.payload.sourceCauseCode, 'GDELT_LIVE_FALLBACK_TIMEOUT');
  assert.equal(result.payload.articles.length, 1);
  assert.equal(result.payload.articles[0].source, 'BBC News — World');
  assert.equal(result.payload.articles[0].publishedAt, '2026-12-21T19:58:00.000Z');
  assert.equal(result.payload.articles[0].observedAt, '2026-12-21T20:00:00.000Z');
  assert.equal(result.payload.articles[0].summary, 'The latest publisher report from BBC News.');
  assert.equal(result.payload.observationFreshness, 'fresh');
});

test('GDELT success does not trigger an unnecessary BBC RSS request', async () => {
  let calls = 0;
  const result = await fetchLiveNewsFallback({
    now: NOW,
    fetchImpl: async () => {
      calls += 1;
      return response({ articles: [validArticle] });
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.provider, 'GDELT DOC 2.0');
  assert.equal(result.payload.articles.length, 1);
});

test('GDELT fallback rejects malformed, unsafe and stale records without fabricating articles', async () => {
  let calls = 0;
  const result = await fetchLiveNewsFallback({
    now: NOW,
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) {
        return response({ articles: [
          { ...validArticle, url: 'javascript:alert(1)' },
          { ...validArticle, url: 'https://user:password@news.example.org/story' },
          { ...validArticle, seendate: '20261201T195500Z' },
          { ...validArticle, seendate: 'invalid' },
        ] });
      }
      return response('<rss><channel></channel></rss>', { contentType: 'application/rss+xml' });
    },
  });

  assert.equal(calls, 2);
  assert.equal(result.usedFallback, false);
  assert.equal(result.payload.status, 'unavailable');
  assert.equal(result.payload.persistence, 'skipped_source_unavailable');
  assert.equal(result.payload.articles.length, 0);
  assert.equal(result.errorCode, 'GDELT_LIVE_AND_BBC_RSS_NO_VALID_RECORDS');
});

test('GDELT fallback uses RSS only after a rate-limited upstream response and does not retry either provider', async () => {
  let calls = 0;
  const result = await fetchLiveNewsFallback({
    now: NOW,
    fetchImpl: async (url) => {
      calls += 1;
      if (calls === 1) return response('Too many requests', { status: 429, contentType: 'text/plain' });
      return response(validBbcRss, { contentType: 'application/rss+xml' });
    },
  });
  assert.equal(calls, 2);
  assert.equal(result.usedFallback, true);
  assert.equal(result.provider, 'BBC News RSS');
  assert.equal(result.payload.articles.length, 1);
  assert.equal(result.payload.sourceCauseCode, 'GDELT_RATE_LIMITED');
});

test('GDELT timeout plus BBC timeout returns explicit unavailable status and hides exception details', async () => {
  let calls = 0;
  const result = await fetchLiveNewsFallback({
    now: NOW,
    fetchImpl: async () => {
      calls += 1;
      throw timeoutError(calls === 1 ? 'TimeoutError' : 'AbortError');
    },
  });

  assert.equal(calls, 2);
  assert.equal(result.usedFallback, false);
  assert.equal(result.errorCode, 'GDELT_LIVE_AND_BBC_RSS_TIMEOUT');
  assert.equal(result.payload.status, 'unavailable');
  assert.equal(result.payload.sourceCauseCode, 'GDELT_LIVE_FALLBACK_TIMEOUT');
  assert.equal(JSON.stringify(result.payload).includes('private upstream'), false);
});

test('GDELT fallback has short timeouts and CDN cache interval above its minimum request spacing', () => {
  assert.equal(GDELT_LIVE_FALLBACK_TIMEOUT_MS, 2500);
  assert.equal(BBC_RSS_LIVE_FALLBACK_TIMEOUT_MS, 1500);
  assert.equal(GDELT_LIVE_FALLBACK_CACHE_SECONDS, 120);
  assert.ok(GDELT_LIVE_FALLBACK_CACHE_SECONDS >= 5);
});
