import { NextResponse } from 'next/server';
import { getSupabaseServerKeyKind } from '@/lib/supabase-server-headers.mjs';
import { buildCachedNewsRefreshPayload } from '@/lib/news-cache-response.mjs';
import { fetchLiveGdeltNewsFallback, GDELT_LIVE_FALLBACK_CACHE_SECONDS } from '@/lib/news-live-fallback.mjs';

export const dynamic = 'force-dynamic';
export const maxDuration = 8;

const SUPABASE_URL_PATTERN = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i;
const NEWS_CACHE_TIMEOUT_MS = 3500;
const SOURCE_REGISTRY_TIMEOUT_MS = 1500;
const MAX_NEWS_RESPONSE_BYTES = 256 * 1024;
const MAX_SOURCE_RESPONSE_BYTES = 32 * 1024;
const CACHE_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;

type SupabasePublicConfig = {
  url: string;
  key: string;
  keyKind: string;
};

function jsonResponse(payload: unknown, status = 200, cacheSeconds = 30) {
  const cacheable = status === 200 &&
    typeof payload === 'object' && payload !== null &&
    (payload as { status?: unknown }).status !== 'unavailable';
  const headers: Record<string, string> = cacheable
    ? {
        'Cache-Control': `public, max-age=0, s-maxage=${cacheSeconds}, stale-while-revalidate=180`,
        'Vercel-CDN-Cache-Control': `public, s-maxage=${cacheSeconds}, stale-while-revalidate=180`,
      }
    : { 'Cache-Control': 'no-store' };
  return NextResponse.json(payload, { status, headers });
}

function getPublicSupabaseConfig(): SupabasePublicConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  if (!SUPABASE_URL_PATTERN.test(url) || !key) return null;

  const keyKind = getSupabaseServerKeyKind(key);
  if (keyKind !== 'publishable_key' && keyKind !== 'legacy_anon_jwt') return null;
  return { url: url.replace(/\/$/, ''), key, keyKind };
}

function getPublicHeaders(config: SupabasePublicConfig): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: config.key,
    Accept: 'application/json',
  };
  // Legacy anon JWTs carry the Postgres role in Authorization. New sb_publishable
  // keys are opaque and must be sent only as apikey.
  if (config.keyKind === 'legacy_anon_jwt') {
    headers.Authorization = 'Bearer ' + config.key;
  }
  return headers;
}

async function readPublicRows(
  config: SupabasePublicConfig,
  table: 'news_items' | 'source_registry',
  query: URLSearchParams,
  timeoutMs: number,
  maxBytes: number,
) {
  const response = await fetch(config.url + '/rest/v1/' + table + '?' + query.toString(), {
    method: 'GET',
    headers: getPublicHeaders(config),
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(table === 'news_items'
      ? 'NEWS_CACHE_READ_HTTP_' + response.status
      : 'NEWS_SOURCE_STATUS_HTTP_' + response.status);
  }

  const declaredLength = Number(response.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new Error(table === 'news_items'
      ? 'NEWS_CACHE_RESPONSE_TOO_LARGE'
      : 'NEWS_SOURCE_STATUS_RESPONSE_TOO_LARGE');
  }

  const raw = await response.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) {
    throw new Error(table === 'news_items'
      ? 'NEWS_CACHE_RESPONSE_TOO_LARGE'
      : 'NEWS_SOURCE_STATUS_RESPONSE_TOO_LARGE');
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error(table === 'news_items'
      ? 'NEWS_CACHE_INVALID_RESPONSE'
      : 'NEWS_SOURCE_STATUS_INVALID_RESPONSE');
  }
  if (!Array.isArray(payload)) {
    throw new Error(table === 'news_items'
      ? 'NEWS_CACHE_INVALID_RESPONSE'
      : 'NEWS_SOURCE_STATUS_INVALID_RESPONSE');
  }
  return payload;
}

function safeFailureCode(error: unknown) {
  if (error instanceof Error && error.name === 'TimeoutError') return 'NEWS_CACHE_READ_TIMEOUT';
  if (error instanceof Error && /^[A-Z0-9_:-]{1,80}$/.test(error.message)) return error.message;
  return 'NEWS_CACHE_READ_FAILED';
}

/**
 * Serve the already-ingested public feed first. If its private Supabase cache
 * cannot be read, use exactly one short, read-only GDELT request as a temporary
 * bounded GDELT and BBC RSS fallbacks. Successful responses are CDN-cached
 * briefly and never persisted; RSS publication and observation timestamps stay separate.
 */
async function serveLiveFallback(cacheFailureCode: string, unavailableHttpStatus = 503) {
  const fallback = await fetchLiveGdeltNewsFallback({ cacheFailureCode });
  if (fallback.usedFallback) {
    console.warn('Public news cache unavailable; serving bounded GDELT fallback', {
      cacheCode: cacheFailureCode,
      articleCount: fallback.payload.articles.length,
    });
    return jsonResponse(fallback.payload, 200, GDELT_LIVE_FALLBACK_CACHE_SECONDS);
  }

  console.warn('Public news fallback unavailable', {
    cacheCode: cacheFailureCode,
    fallbackCode: fallback.errorCode,
    fallbackHttpStatus: fallback.httpStatus,
  });
  return jsonResponse(fallback.payload, unavailableHttpStatus);
}

export async function GET() {
  const config = getPublicSupabaseConfig();
  if (!config) {
    return serveLiveFallback('SUPABASE_PUBLIC_CONFIG_MISSING');
  }

  const now = Date.now();
  const newsQuery = new URLSearchParams({
    select: 'external_id,category,title,summary,canonical_url,language_code,source_country,published_at,observed_at,metadata,source_id',
    observed_at: 'gte.' + new Date(now - CACHE_LOOKBACK_MS).toISOString(),
    order: 'observed_at.desc',
    limit: '50',
  });
  const sourceQuery = new URLSearchParams({
    select: 'id,source_key,last_success_at,last_error_at,last_error_code',
    source_key: 'in.(gdelt-doc,bbc-news-rss,who-disease-outbreak-news,nasa-cneos-fireballs)',
    enabled: 'eq.true',
    limit: '8',
  });

  const [newsResult, sourceResult] = await Promise.allSettled([
    readPublicRows(config, 'news_items', newsQuery, NEWS_CACHE_TIMEOUT_MS, MAX_NEWS_RESPONSE_BYTES),
    readPublicRows(config, 'source_registry', sourceQuery, SOURCE_REGISTRY_TIMEOUT_MS, MAX_SOURCE_RESPONSE_BYTES),
  ]);

  if (newsResult.status === 'rejected') {
    const code = safeFailureCode(newsResult.reason);
    console.warn('Public news cache read failed', { code });
    return serveLiveFallback(code);
  }

  // Source diagnostics are useful context, but their temporary unavailability
  // must not make already-readable news disappear.
  const sourceRows = sourceResult.status === 'fulfilled' ? sourceResult.value : [];
  const sourceDiagnosticsUnavailable = sourceResult.status === 'rejected' || sourceRows.length === 0;
  if (newsResult.value.length === 0) {
    return serveLiveFallback('NEWS_CACHE_EMPTY', 200);
  }
  const payload = buildCachedNewsRefreshPayload(newsResult.value, sourceRows, now, {
    sourceDiagnosticsUnavailable,
  });
  return jsonResponse(payload, 200);
}
