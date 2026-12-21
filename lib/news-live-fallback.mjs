import {
  GDELT_BROAD_QUERY,
  classifyGdeltUpstreamError,
  normalizeGdeltArticles,
} from '../supabase/functions/news-refresh/workbench.mjs';
import { normalizeNewsRefreshPayload } from './news-refresh-response.mjs';

const GDELT_DOC_URL = 'https://api.gdeltproject.org/api/v2/doc/doc';
const MAX_RESPONSE_BYTES = 128 * 1024;

export const GDELT_LIVE_FALLBACK_TIMEOUT_MS = 2500;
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
}) {
  const payload = normalizeNewsRefreshPayload({
    fetchedAtUtc: new Date(nowMs).toISOString(),
    status: articles.length > 0 ? 'partial' : 'unavailable',
    persistence: 'skipped_source_unavailable',
    sourceError: cacheFailureCode,
    sourceCauseCode: causeCode,
    sourceHttpStatus: httpStatus,
    fallbackProvider: null,
    staleFallback: false,
    articles,
  }, nowMs);
  if (!payload) throw new TypeError('The normalized GDELT fallback payload is invalid.');
  return payload;
}

/**
 * Fetch one bounded, public GDELT snapshot only when the Supabase cache cannot
 * be read. This path never writes to Supabase or D1 and never retries GDELT.
 */
export async function fetchLiveGdeltNewsFallback({
  fetchImpl = fetch,
  now = Date.now(),
  cacheFailureCode = 'NEWS_CACHE_UNAVAILABLE',
  timeoutMs = GDELT_LIVE_FALLBACK_TIMEOUT_MS,
} = {}) {
  const nowMs = clockValue(now);
  const safeCacheFailureCode = safeCode(cacheFailureCode, 'NEWS_CACHE_READ_FAILED');

  const unavailable = (causeCode, httpStatus = null) => ({
    usedFallback: false,
    errorCode: causeCode,
    httpStatus,
    payload: buildPayload({
      nowMs,
      cacheFailureCode: safeCacheFailureCode,
      causeCode,
      httpStatus,
    }),
  });

  if (typeof fetchImpl !== 'function') {
    return unavailable('GDELT_LIVE_FALLBACK_UNAVAILABLE');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1) {
    throw new RangeError('A positive finite timeout is required.');
  }

  const url = new URL(GDELT_DOC_URL);
  url.searchParams.set('query', GDELT_BROAD_QUERY);
  url.searchParams.set('mode', 'ArtList');
  url.searchParams.set('format', 'json');
  url.searchParams.set('maxrecords', '25');
  url.searchParams.set('sort', 'DateDesc');
  url.searchParams.set('timespan', '1d');

  try {
    const response = await fetchImpl(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(Math.floor(timeoutMs)),
    });
    const httpStatus = Number.isInteger(response?.status) ? response.status : null;
    const contentType = response?.headers?.get?.('content-type') || '';

    if (!response?.ok) {
      return unavailable(
        classifyGdeltUpstreamError(httpStatus ?? 0, contentType, ''),
        httpStatus,
      );
    }
    if (contentType && !contentType.toLowerCase().includes('application/json')) {
      return unavailable(
        classifyGdeltUpstreamError(httpStatus ?? 200, contentType, ''),
        httpStatus,
      );
    }

    const declaredLength = Number(response?.headers?.get?.('content-length') ?? '0');
    if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
      return unavailable('GDELT_RESPONSE_TOO_LARGE', httpStatus);
    }

    const raw = await response.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_RESPONSE_BYTES) {
      return unavailable('GDELT_RESPONSE_TOO_LARGE', httpStatus);
    }

    let value;
    try {
      value = JSON.parse(raw);
    } catch {
      return unavailable('GDELT_INVALID_RESPONSE', httpStatus);
    }
    if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.articles)) {
      return unavailable('GDELT_INVALID_RESPONSE', httpStatus);
    }

    const articles = normalizeGdeltArticles(value.articles, nowMs);
    if (articles.length === 0) {
      return unavailable('GDELT_NO_VALID_RECORDS', httpStatus);
    }

    return {
      usedFallback: true,
      errorCode: null,
      httpStatus,
      payload: buildPayload({
        nowMs,
        cacheFailureCode: safeCacheFailureCode,
        causeCode: null,
        httpStatus: null,
        articles,
      }),
    };
  } catch (error) {
    const code = error && typeof error === 'object' && 'name' in error &&
      (error.name === 'TimeoutError' || error.name === 'AbortError')
      ? 'GDELT_LIVE_FALLBACK_TIMEOUT'
      : 'GDELT_LIVE_FALLBACK_FAILED';
    return unavailable(code);
  }
}
