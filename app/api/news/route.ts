import { NextResponse } from 'next/server';
import { getSupabaseServerKeyKind } from '@/lib/supabase-server-headers.mjs';
import { buildCachedNewsRefreshPayload } from '@/lib/news-cache-response.mjs';
import { fetchLiveNewsFallback, GDELT_LIVE_FALLBACK_CACHE_SECONDS } from '@/lib/news-live-fallback.mjs';
import { fetchBoundedJson } from '@/lib/global-sense-fetch.mjs';
import { DISASTER_SENSING, normalizeUsgsFeatures, toDisasterNewsArticles } from '@/lib/global-sense-normalization.mjs';
import { mergeDisasterNewsArticles } from '@/lib/news-refresh-response.mjs';
import { compactNewsPayload } from '@/lib/news-compact.mjs';

export const dynamic = 'force-dynamic';
export const maxDuration = 8;

const SUPABASE_URL_PATTERN = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i;
const NEWS_CACHE_TIMEOUT_MS = 3500;
const SOURCE_REGISTRY_TIMEOUT_MS = 1500;
const MAX_NEWS_RESPONSE_BYTES = 256 * 1024;
const MAX_SOURCE_RESPONSE_BYTES = 32 * 1024;
const CACHE_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
// Phase 29c: on the cache path the live USGS merge must not hold the
// whole response hostage on 4G. Cached disaster rows are already in the
// payload; if USGS has not answered within this deadline we serve them
// (freshness stays honest via observedAt) instead of waiting up to
// 1800ms. The no-cache fallback path still waits for the full fetch.
const DISASTER_MERGE_DEADLINE_MS = 900;

type SupabasePublicConfig = {
  url: string;
  key: string;
  keyKind: string;
};

function jsonResponse(payload: unknown, status = 200, cacheSeconds = 60) {
  const cacheable = status === 200 &&
    typeof payload === 'object' && payload !== null &&
    (payload as { status?: unknown }).status !== 'unavailable';
  const headers: Record<string, string> = cacheable
    ? {
        'Cache-Control': `public, max-age=0, s-maxage=${cacheSeconds}, stale-while-revalidate=300`,
        'Vercel-CDN-Cache-Control': `public, s-maxage=${cacheSeconds}, stale-while-revalidate=300`,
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
 * Serve the already-ingested public feed first. If its Supabase cache cannot
 * be read, try one bounded GDELT request and then one conditional BBC World
 * RSS request. Successful live responses are briefly CDN-cached and never
 * persisted; publisher publication and observation timestamps remain separate.
 */
async function serveLiveFallback(cacheFailureCode: string, unavailableHttpStatus = 503, full = false) {
  const [fallback, disasterArticles] = await Promise.all([
    fetchLiveNewsFallback({ cacheFailureCode }),
    fetchDisasterNewsArticles(Date.now()),
  ]);
  fallback.payload = mergeDisasterNewsArticles(fallback.payload, disasterArticles, Date.now());
  if (fallback.usedFallback) {
    console.warn('Public news cache unavailable; serving bounded live news fallback', {
      cacheCode: cacheFailureCode,
      articleCount: fallback.payload.articles.length,
    });
    return jsonResponse(full ? fallback.payload : compactNewsPayload(fallback.payload), 200, GDELT_LIVE_FALLBACK_CACHE_SECONDS);
  }

  console.warn('Public news fallback unavailable', {
    cacheCode: cacheFailureCode,
    fallbackCode: fallback.errorCode,
    fallbackHttpStatus: fallback.httpStatus,
  });
  return jsonResponse(full ? fallback.payload : compactNewsPayload(fallback.payload), unavailableHttpStatus);
}

/**
 * Prominent earthquakes sensed directly from USGS appear under Disasters
 * even when publisher RSS/GDELT have not indexed them yet. Bounded and
 * failure-isolated; the CDN cache on /api/news absorbs repeat calls.
 */
async function fetchDisasterNewsArticles(now: number) {
  try {
    const result = await fetchBoundedJson(
      'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/' + DISASTER_SENSING.usgsFeed + '.geojson',
      { timeoutMs: 1800, maxResponseBytes: 1000000 },
    );
    if (!result.ok || !result.data || typeof result.data !== 'object'
      || !Array.isArray((result.data as { features?: unknown }).features)) return [];
    const records = normalizeUsgsFeatures(
      (result.data as { features: unknown[] }).features,
      now,
      DISASTER_SENSING.usgsMaxRecords,
    );
    return toDisasterNewsArticles(records, now);
  } catch {
    return [];
  }
}

export async function GET(request: Request) {
  // Default response is compacted for phones/4G (5 per category, bounded
  // summaries). Export tooling can request the full 50 with ?full=1.
  const full = new URL(request.url).searchParams.get('full') === '1';
  const config = getPublicSupabaseConfig();
  if (!config) {
    return serveLiveFallback('SUPABASE_PUBLIC_CONFIG_MISSING', 503, full);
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

  // Reserve disaster rows at the database cap too: the newest-50 window
  // alone can contain zero disasters on a major-event day. A small
  // category-scoped read guarantees recent disaster items reach the merge,
  // where reserved slots keep them inside the response cap.
  const disasterQuery = new URLSearchParams({
    select: 'external_id,category,title,summary,canonical_url,language_code,source_country,published_at,observed_at,metadata,source_id',
    category: 'eq.disasters',
    observed_at: 'gte.' + new Date(now - CACHE_LOOKBACK_MS).toISOString(),
    order: 'published_at.desc.nullslast,observed_at.desc',
    limit: '10',
  });
  // Same burial class at the database cap for every requested category:
  // the newest-50 window can be flooded by 'other' publisher stories and
  // contain zero economy/health/cyber/science items even when the cache
  // holds them (live 2027-01-01). One bounded non-'other' read lets the
  // merge's per-category reserved slots actually see those rows.
  const categorizedQuery = new URLSearchParams({
    select: 'external_id,category,title,summary,canonical_url,language_code,source_country,published_at,observed_at,metadata,source_id',
    category: 'neq.other',
    observed_at: 'gte.' + new Date(now - CACHE_LOOKBACK_MS).toISOString(),
    order: 'observed_at.desc',
    limit: '50',
  });
  const disasterArticlesPromise = fetchDisasterNewsArticles(now);
  const [newsResult, sourceResult, disasterResult, categorizedResult] = await Promise.allSettled([
    readPublicRows(config, 'news_items', newsQuery, NEWS_CACHE_TIMEOUT_MS, MAX_NEWS_RESPONSE_BYTES),
    readPublicRows(config, 'source_registry', sourceQuery, SOURCE_REGISTRY_TIMEOUT_MS, MAX_SOURCE_RESPONSE_BYTES),
    readPublicRows(config, 'news_items', disasterQuery, NEWS_CACHE_TIMEOUT_MS, MAX_SOURCE_RESPONSE_BYTES),
    readPublicRows(config, 'news_items', categorizedQuery, NEWS_CACHE_TIMEOUT_MS, MAX_NEWS_RESPONSE_BYTES),
  ]);

  if (newsResult.status === 'rejected') {
    const code = safeFailureCode(newsResult.reason);
    console.warn('Public news cache read failed', { code });
    return serveLiveFallback(code, 503, full);
  }

  // Source diagnostics are useful context, but their temporary unavailability
  // must not make already-readable news disappear.
  const sourceRows = sourceResult.status === 'fulfilled' ? sourceResult.value : [];
  const sourceDiagnosticsUnavailable = sourceResult.status === 'rejected' || sourceRows.length === 0;
  if (newsResult.value.length === 0) {
    return serveLiveFallback('NEWS_CACHE_EMPTY', 200, full);
  }
  const disasterRows = disasterResult.status === 'fulfilled' ? disasterResult.value : [];
  const categorizedRows = categorizedResult.status === 'fulfilled' ? categorizedResult.value : [];
  // Dedupe by URL keeping the strongest copy (disaster-classified first,
  // then newest observed), mirroring the response normalizer: first-wins
  // here let a generic main-window copy evict the disaster copy of the
  // same story before the reserved-slot merge ever saw it.
  const rowByKey = new Map<string, unknown>();
  const unkeyedRows: unknown[] = [];
  for (const row of [...newsResult.value, ...categorizedRows, ...disasterRows]) {
    const record = row as { external_id?: unknown; canonical_url?: unknown; category?: unknown; observed_at?: unknown };
    const key = typeof record.canonical_url === 'string' ? record.canonical_url
      : typeof record.external_id === 'string' ? record.external_id : '';
    if (!key) { unkeyedRows.push(row); continue; }
    const previous = rowByKey.get(key) as typeof record | undefined;
    const observedMs = typeof record.observed_at === 'string' ? Date.parse(record.observed_at) : NaN;
    const previousMs = typeof previous?.observed_at === 'string' ? Date.parse(previous.observed_at) : NaN;
    if (!previous
      || (record.category === 'disasters' && previous.category !== 'disasters')
      || (previous.category !== 'disasters' && Number.isFinite(observedMs)
        && (!Number.isFinite(previousMs) || observedMs > previousMs))) {
      rowByKey.set(key, row);
    }
  }
  const mergedRows = [...rowByKey.values(), ...unkeyedRows];
  const payload = buildCachedNewsRefreshPayload(mergedRows, sourceRows, now, {
    sourceDiagnosticsUnavailable,
  });
  const disasterArticles = await Promise.race([
    disasterArticlesPromise,
    new Promise<never[]>((resolve) => {
      setTimeout(() => resolve([]), DISASTER_MERGE_DEADLINE_MS);
    }),
  ]);
  const merged = mergeDisasterNewsArticles(payload, disasterArticles, now);
  return jsonResponse(full ? merged : compactNewsPayload(merged), 200);
}
