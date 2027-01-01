import {
  GDELT_BROAD_QUERY,
  classifyGdeltUpstreamError,
  normalizeGdeltArticles,
  normalizeRssArticles,
} from '../supabase/functions/news-refresh/workbench.mjs';
import { normalizeNewsRefreshPayload } from './news-refresh-response.mjs';

const GDELT_DOC_URL = 'https://api.gdeltproject.org/api/v2/doc/doc';
const BBC_WORLD_RSS_URL = 'https://feeds.bbci.co.uk/news/world/rss.xml';
const MAX_RESPONSE_BYTES = 128 * 1024;

export const GDELT_LIVE_FALLBACK_TIMEOUT_MS = 2500;
export const BBC_RSS_LIVE_FALLBACK_TIMEOUT_MS = 1500;
export const GDELT_LIVE_FALLBACK_CACHE_SECONDS = 120;

function safeCode(value, fallback) {
  return typeof value === 'string' && /^[A-Z0-9_:-]{1,80}$/.test(value)
    ? value
    : fallback;
}

function clockValue(now) {
  const value = now instanceof Date
    ? now.getTime()
    : typeof now === 'string'
      ? Date.parse(now)
      : Number(now);
  if (!Number.isFinite(value)) throw new TypeError('A valid observation clock is required.');
  return value;
}

function buildPayload({
  nowMs,
  cacheFailureCode,
  causeCode,
  httpStatus,
  articles = [],
  fallbackProvider = null,
}) {
  const payload = normalizeNewsRefreshPayload({
    fetchedAtUtc: new Date(nowMs).toISOString(),
    status: articles.length > 0 ? 'partial' : 'unavailable',
    persistence: 'skipped_source_unavailable',
    sourceError: cacheFailureCode,
    sourceCauseCode: causeCode,
    sourceHttpStatus: httpStatus,
    fallbackProvider,
    staleFallback: false,
    articles,
  }, nowMs);
  if (!payload) throw new TypeError('The normalized live news fallback payload is invalid.');
  return payload;
}

function boundedBodyLength(response) {
  const header = response?.headers?.get?.('content-length');
  if (header === null || header === undefined || header === '') return null;
  const length = Number(header);
  return Number.isFinite(length) && length >= 0 ? length : null;
}

async function readBoundedText(response) {
  const declaredLength = boundedBodyLength(response);
  if (declaredLength !== null && declaredLength > MAX_RESPONSE_BYTES) {
    return { text: null, errorCode: 'NEWS_UPSTREAM_RESPONSE_TOO_LARGE' };
  }
  const text = await response.text();
  if (new TextEncoder().encode(text).byteLength > MAX_RESPONSE_BYTES) {
    return { text: null, errorCode: 'NEWS_UPSTREAM_RESPONSE_TOO_LARGE' };
  }
  return { text, errorCode: null };
}

function safeTimeoutCode(error, prefix) {
  const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
  return name === 'TimeoutError' || name === 'AbortError'
    ? prefix + '_TIMEOUT'
    : prefix + '_FAILED';
}

function isSafeBbcArticle(article) {
  if (!article || typeof article.url !== 'string') return false;
  try {
    const url = new URL(article.url);
    const host = url.hostname.toLowerCase();
    const bbcHost = host === 'bbc.com' || host.endsWith('.bbc.com') ||
      host === 'bbc.co.uk' || host.endsWith('.bbc.co.uk');
    return url.protocol === 'https:' && !url.username && !url.password && bbcHost;
  } catch {
    return false;
  }
}

/**
 * Fetch a small GDELT snapshot first, then one fixed BBC World RSS feed if
 * GDELT is slow or unavailable. Both requests are public GETs with strict
 * time and size bounds. No Supabase or D1 write is performed.
 */
export async function fetchLiveNewsFallback({
  fetchImpl = fetch,
  now = Date.now(),
  cacheFailureCode = 'NEWS_CACHE_UNAVAILABLE',
  timeoutMs = GDELT_LIVE_FALLBACK_TIMEOUT_MS,
  rssTimeoutMs = BBC_RSS_LIVE_FALLBACK_TIMEOUT_MS,
} = {}) {
  const nowMs = clockValue(now);
  const safeCacheFailureCode = safeCode(cacheFailureCode, 'NEWS_CACHE_READ_FAILED');

  // A weak-but-valid GDELT snapshot (stale newest record, or every row
  // classified 'other') is kept as a floor: BBC is
  // still consulted and merged, and if BBC also fails the GDELT rows are
  // served as labelled partial instead of vanishing into 'unavailable'.
  let weakGdeltArticles = [];
  let weakGdeltCode = null;
  let gdeltHttpStatus = null;
  const unavailable = (causeCode, httpStatus = null, gdeltFailureCode = causeCode) => (
    weakGdeltArticles.length > 0
      ? {
          usedFallback: true,
          provider: 'GDELT DOC 2.0',
          errorCode: null,
          httpStatus: gdeltHttpStatus,
          payload: buildPayload({
            nowMs,
            cacheFailureCode: safeCacheFailureCode,
            causeCode: weakGdeltCode,
            httpStatus: null,
            articles: weakGdeltArticles,
          }),
        }
      : {
          usedFallback: false,
          provider: null,
          errorCode: causeCode,
          httpStatus,
          payload: buildPayload({
            nowMs,
            cacheFailureCode: safeCacheFailureCode,
            causeCode: gdeltFailureCode,
            httpStatus,
          }),
        }
  );

  if (typeof fetchImpl !== 'function') {
    return unavailable('NEWS_LIVE_FALLBACK_UNAVAILABLE');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 ||
      !Number.isFinite(rssTimeoutMs) || rssTimeoutMs < 1) {
    throw new RangeError('Positive finite GDELT and RSS timeouts are required.');
  }

  let gdeltFailureCode = 'GDELT_LIVE_FALLBACK_UNAVAILABLE';

  const gdeltUrl = new URL(GDELT_DOC_URL);
  gdeltUrl.searchParams.set('query', GDELT_BROAD_QUERY);
  gdeltUrl.searchParams.set('mode', 'ArtList');
  gdeltUrl.searchParams.set('format', 'json');
  gdeltUrl.searchParams.set('maxrecords', '25');
  gdeltUrl.searchParams.set('sort', 'DateDesc');
  gdeltUrl.searchParams.set('timespan', '1d');

  try {
    const response = await fetchImpl(gdeltUrl.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(Math.floor(timeoutMs)),
    });
    gdeltHttpStatus = Number.isInteger(response?.status) ? response.status : null;
    const contentType = response?.headers?.get?.('content-type') || '';

    if (!response?.ok) {
      gdeltFailureCode = classifyGdeltUpstreamError(gdeltHttpStatus ?? 0, contentType, '');
    } else if (contentType && !contentType.toLowerCase().includes('application/json')) {
      gdeltFailureCode = classifyGdeltUpstreamError(gdeltHttpStatus ?? 200, contentType, '');
    } else {
      const bounded = await readBoundedText(response);
      if (bounded.errorCode) {
        gdeltFailureCode = 'GDELT_RESPONSE_TOO_LARGE';
      } else {
        let value;
        try {
          value = JSON.parse(bounded.text);
        } catch {
          value = null;
        }
        if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.articles)) {
          gdeltFailureCode = 'GDELT_INVALID_RESPONSE';
        } else {
          const articles = normalizeGdeltArticles(value.articles, nowMs);
          if (articles.length > 0) {
            // A technically successful GDELT response can still bury the
            // signal: rate-limited/cached upstream snapshots return a
            // stale newest record, or 25 rows that
            // all classify as 'other' while a disaster is unfolding.
            // Only a fresh, reasonably sized, categorized snapshot ends
            // the search; a weak one falls through to BBC and merges.
            const newestObservedMs = Math.max(
              ...articles.map((article) => Date.parse(article.observedAt) || 0),
            );
            const weakCode = nowMs - newestObservedMs > 60 * 60 * 1000
              ? 'GDELT_STALE_SNAPSHOT'
              : articles.every((article) => article.category === 'other')
                ? 'GDELT_UNCATEGORIZED_SNAPSHOT'
                : null;
            if (weakCode === null) {
              return {
                usedFallback: true,
                provider: 'GDELT DOC 2.0',
                errorCode: null,
                httpStatus: gdeltHttpStatus,
                payload: buildPayload({
                  nowMs,
                  cacheFailureCode: safeCacheFailureCode,
                  causeCode: null,
                  httpStatus: null,
                  articles,
                }),
              };
            }
            weakGdeltArticles = articles;
            weakGdeltCode = weakCode;
            gdeltFailureCode = weakCode;
          } else {
            gdeltFailureCode = 'GDELT_NO_VALID_RECORDS';
          }
        }
      }
    }
  } catch (error) {
    gdeltFailureCode = safeTimeoutCode(error, 'GDELT_LIVE_FALLBACK');
  }

  // GDELT is frequently slow during upstream load. Try one publisher RSS feed
  // before returning unavailable. The URL is fixed; user input cannot redirect it.
  try {
    const response = await fetchImpl(BBC_WORLD_RSS_URL, {
      method: 'GET',
      headers: { Accept: 'application/rss+xml, application/xml, text/xml;q=0.9' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(Math.floor(rssTimeoutMs)),
    });
    const rssHttpStatus = Number.isInteger(response?.status) ? response.status : null;
    const contentType = response?.headers?.get?.('content-type') || '';
    if (!response?.ok) {
      const finalCode = rssHttpStatus === 429
        ? 'GDELT_LIVE_AND_BBC_RSS_RATE_LIMITED'
        : 'GDELT_LIVE_AND_BBC_RSS_HTTP_ERROR';
      return unavailable(finalCode, rssHttpStatus, gdeltFailureCode);
    }
    if (contentType && !/(?:rss|xml)/i.test(contentType)) {
      return unavailable('GDELT_LIVE_AND_BBC_RSS_INVALID_CONTENT_TYPE', rssHttpStatus, gdeltFailureCode);
    }

    const bounded = await readBoundedText(response);
    if (bounded.errorCode) {
      return unavailable('GDELT_LIVE_AND_BBC_RSS_RESPONSE_TOO_LARGE', rssHttpStatus, gdeltFailureCode);
    }
    const articles = normalizeRssArticles(
      bounded.text,
      nowMs,
      'BBC News — World',
      null,
    ).filter(isSafeBbcArticle);
    if (articles.length === 0) {
      return unavailable('GDELT_LIVE_AND_BBC_RSS_NO_VALID_RECORDS', rssHttpStatus, gdeltFailureCode);
    }

    return {
      usedFallback: true,
      provider: weakGdeltArticles.length > 0 ? 'GDELT DOC 2.0 + BBC News RSS' : 'BBC News RSS',
      errorCode: null,
      httpStatus: rssHttpStatus,
      payload: buildPayload({
        nowMs,
        cacheFailureCode: safeCacheFailureCode,
        causeCode: gdeltFailureCode,
        httpStatus: null,
        // Merge, never replace: a weak GDELT snapshot may still hold the
        // only disaster row, and BBC may hold the fresher publisher row.
        articles: [...weakGdeltArticles, ...articles],
        fallbackProvider: 'BBC News RSS',
      }),
    };
  } catch (error) {
    const rssFailureCode = safeTimeoutCode(error, 'BBC_RSS_LIVE_FALLBACK');
    const finalCode = rssFailureCode === 'BBC_RSS_LIVE_FALLBACK_TIMEOUT'
      ? 'GDELT_LIVE_AND_BBC_RSS_TIMEOUT'
      : 'GDELT_LIVE_AND_BBC_RSS_FAILED';
    return unavailable(finalCode, null, gdeltFailureCode);
  }
}


// Compatibility export for callers that used the original GDELT-only name.
export const fetchLiveGdeltNewsFallback = fetchLiveNewsFallback;
