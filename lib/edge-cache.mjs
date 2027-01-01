/**
 * Cloudflare edge cache for public read-only GET APIs (phase30a).
 *
 * Measured live 2027-01-01: Vercel's CDN absorbs repeat polls
 * (HIT/STALE, Age>0), but the Cloudflare Primary/Backup Workers had no
 * edge cache at all — every `/api/global-sense` poll (60s per client)
 * re-ran the full 13-source fan-out (~12s, ~78 KB) plus a Supabase
 * persistence-gate attempt, despite `s-maxage=30` on the response.
 * `s-maxage` alone does nothing for a Worker: the Cache API must be
 * used explicitly. This module is that layer, deliberately narrow:
 *
 * - Allowlisted public GET paths only; anything else (auth, payments,
 *   MCP POST, wallet, admin) never touches the cache.
 * - Requests carrying Cookie/Authorization, or asking for revalidation
 *   (`Cache-Control: no-cache/no-store`), bypass entirely.
 * - Only `200` JSON responses whose own `Cache-Control` already says
 *   `public` + `s-maxage>0` (and no private/no-store/no-cache, no
 *   Set-Cookie) are stored. A route that decides `no-store` (partial
 *   intelligence overview, unavailable global-sense, …) is never
 *   pinned at the edge.
 * - The cache key keeps only the query parameters the route actually
 *   reads, so `?x=random` cannot bypass or pollute the cache.
 * - Freshness is honest: within `s-maxage` → `hit`; within the
 *   route's stale-while-revalidate window → stale body served
 *   immediately, labelled, with one background revalidation; beyond
 *   that, origin is tried synchronously and the last good body is
 *   served only on origin failure, only within a bounded
 *   stale-if-error window, and always labelled via
 *   `X-Foresight-Edge-Cache: stale-if-error` + `Age`. Payloads carry
 *   their own `fetchedAtUtc`, so age is visible in-band too. Health
 *   gets no stale-if-error window: an outage must read as an outage.
 * - Stored bodies are capped (512 KB) and internal bookkeeping
 *   headers are stripped before serving.
 *
 * No new service, account, key or cost: the Cache API is part of the
 * existing Workers free tier and stores only public, rebuildable
 * responses in the colo that served them.
 */

export const EDGE_CACHE_MAX_BODY_BYTES = 512_000;

const STORED_AT_HEADER = 'x-foresight-stored-at';
const FRESH_SECONDS_HEADER = 'x-foresight-fresh-seconds';
const SWR_SECONDS_HEADER = 'x-foresight-swr-seconds';
const ORIGINAL_CACHE_CONTROL_HEADER = 'x-foresight-original-cache-control';
export const EDGE_CACHE_STATUS_HEADER = 'x-foresight-edge-cache';

/**
 * path → { params: query parameters the route reads (cache-key
 * allowlist), skipIfParam: presence means a free-form variant that
 * must not be cached, staleIfErrorSeconds: bounded labelled fallback }
 */
export const EDGE_CACHE_ROUTES = new Map([
  ['/api/global-sense', { params: [], staleIfErrorSeconds: 1800 }],
  ['/api/news', { params: ['full'], staleIfErrorSeconds: 1800 }],
  ['/api/market-indicators', { params: [], staleIfErrorSeconds: 900 }],
  ['/api/dollar-stress-index', { params: [], staleIfErrorSeconds: 3600 }],
  ['/api/health', { params: [], staleIfErrorSeconds: 0 }],
  ['/api/agent-catalog', { params: ['kind', 'limit', 'offset'], skipIfParam: 'q', staleIfErrorSeconds: 3600 }],
  ['/api/community/reputation', { params: [], staleIfErrorSeconds: 1800 }],
  ['/api/cyber/kev', { params: [], staleIfErrorSeconds: 3600 }],
  ['/api/global-sense/snapshot', { params: [], staleIfErrorSeconds: 1800 }],
  ['/api/intelligence/overview', { params: [], staleIfErrorSeconds: 900 }],
  ['/api/pi/mainnet-heartbeat', { params: [], staleIfErrorSeconds: 120 }],
  ['/api/public-data', { params: ['dataset', 'limit'], skipIfParam: 'since', staleIfErrorSeconds: 900 }],
]);

const MAX_PARAM_VALUE_LENGTH = 128;

export function parseCacheControl(header) {
  const directives = new Map();
  if (!header) return directives;
  for (const part of String(header).split(',')) {
    const [rawName, rawValue] = part.split('=', 2);
    const name = rawName.trim().toLowerCase();
    if (!name) continue;
    directives.set(name, rawValue === undefined ? true : rawValue.trim().replace(/^"|"$/g, ''));
  }
  return directives;
}

function directiveSeconds(directives, name) {
  const value = directives.get(name);
  if (value === undefined || value === true) return null;
  const seconds = Number.parseInt(value, 10);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/** Route config for a request that may use the edge cache, else null. */
export function edgeCacheRouteFor(request) {
  if (!request || request.method !== 'GET') return null;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return null;
  }
  // The cron self-refresh uses a service-binding-only host; it must
  // always execute the route (persistence gate, warming), never read
  // a cached copy of its own previous refresh.
  if (url.hostname === 'foresight-paths-m') return null;
  const route = EDGE_CACHE_ROUTES.get(url.pathname);
  if (!route) return null;
  if (request.headers.get('authorization') || request.headers.get('cookie')) return null;
  const requestDirectives = parseCacheControl(request.headers.get('cache-control'));
  if (requestDirectives.has('no-cache') || requestDirectives.has('no-store')) return null;
  if (route.skipIfParam && url.searchParams.has(route.skipIfParam)) return null;
  for (const param of route.params) {
    const value = url.searchParams.get(param);
    if (value !== null && value.length > MAX_PARAM_VALUE_LENGTH) return null;
  }
  return route;
}

/** Normalized cache key: origin + path + allowlisted params only. */
export function edgeCacheKey(request, route) {
  const url = new URL(request.url);
  const key = new URL(url.origin + url.pathname);
  for (const param of [...route.params].sort()) {
    const value = url.searchParams.get(param);
    if (value !== null) key.searchParams.set(param, value);
  }
  return key.toString();
}

/**
 * Fresh/SWR windows for a response, or null when the response must
 * not be stored. The route's own Cache-Control is the authority.
 */
export function cacheableResponseWindows(response) {
  if (!response || response.status !== 200) return null;
  if (response.headers.has('set-cookie')) return null;
  // Cache keys do not include request headers; preserve Vary semantics by bypassing.
  if (response.headers.has('vary')) return null;
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) return null;
  const declaredLength = Number.parseInt(response.headers.get('content-length') || '', 10);
  if (Number.isFinite(declaredLength) && declaredLength > EDGE_CACHE_MAX_BODY_BYTES) return null;
  const directives = parseCacheControl(response.headers.get('cache-control'));
  if (!directives.has('public')) return null;
  if (directives.has('private') || directives.has('no-store') || directives.has('no-cache')) return null;
  const freshSeconds = directiveSeconds(directives, 's-maxage');
  if (!freshSeconds || freshSeconds <= 0) return null;
  const swrSeconds = directiveSeconds(directives, 'stale-while-revalidate') ?? 0;
  return { freshSeconds, swrSeconds };
}

async function storedCopy(response, windows, nowMs) {
  const body = await response.clone().arrayBuffer();
  if (body.byteLength > EDGE_CACHE_MAX_BODY_BYTES) return null;
  const headers = new Headers(response.headers);
  headers.delete('vercel-cdn-cache-control');
  headers.delete('content-length');
  headers.delete('content-encoding');
  // Cache API expiry: keep the entry for the longest window any
  // caller may use; freshness decisions below use the stored-at
  // stamp, not this header.
  headers.set('cache-control', `public, max-age=${windows.freshSeconds + windows.swrSeconds + 3600}`);
  headers.set(STORED_AT_HEADER, String(nowMs));
  headers.set(FRESH_SECONDS_HEADER, String(windows.freshSeconds));
  headers.set(SWR_SECONDS_HEADER, String(windows.swrSeconds));
  headers.set(ORIGINAL_CACHE_CONTROL_HEADER, response.headers.get('cache-control') || '');
  return new Response(body, { status: response.status, headers });
}

function serveStored(stored, status, ageSeconds) {
  const headers = new Headers(stored.headers);
  const original = headers.get(ORIGINAL_CACHE_CONTROL_HEADER);
  headers.delete(STORED_AT_HEADER);
  headers.delete(FRESH_SECONDS_HEADER);
  headers.delete(SWR_SECONDS_HEADER);
  headers.delete(ORIGINAL_CACHE_CONTROL_HEADER);
  if (original) headers.set('cache-control', original);
  headers.set(EDGE_CACHE_STATUS_HEADER, status);
  headers.set('age', String(Math.max(0, Math.floor(ageSeconds))));
  if (status === 'stale-if-error') headers.set('warning', '110 - "Response is stale"');
  return new Response(stored.body, { status: stored.status, headers });
}

function labelMiss(response) {
  const headers = new Headers(response.headers);
  headers.set(EDGE_CACHE_STATUS_HEADER, 'miss');
  return new Response(response.body, { status: response.status, headers });
}

const revalidationsInFlight = new Map();

/**
 * Serve `request` through the edge cache when eligible.
 * `originFetch` performs the real dispatch; `cache` is a Cache API
 * cache (caches.default in production, a fake in tests); `waitUntil`
 * schedules background store/revalidation work when available.
 * Any cache-layer failure degrades to a plain origin fetch — the
 * cache must never become an outage of its own.
 */
export async function withEdgeCache(request, originFetch, { cache, waitUntil, now = () => Date.now() } = {}) {
  const route = edgeCacheRouteFor(request);
  if (!route || !cache) return originFetch(request);
  const key = edgeCacheKey(request, route);
  const cacheRequest = new Request(key, { method: 'GET' });

  const store = async (response) => {
    const windows = cacheableResponseWindows(response);
    if (!windows) return;
    const copy = await storedCopy(response, windows, now());
    if (copy) await cache.put(cacheRequest, copy);
  };
  const schedule = (promise) => {
    const guarded = Promise.resolve(promise).catch(() => {});
    if (typeof waitUntil === 'function') waitUntil(guarded);
    return guarded;
  };
  // Without waitUntil (tests, non-Worker hosts) the store must finish
  // before returning or the entry may never land.
  const persist = async (responseClone) => {
    const pending = store(responseClone);
    if (typeof waitUntil === 'function') schedule(pending);
    else await pending.catch(() => {});
  };

  let stored = null;
  try {
    stored = await cache.match(cacheRequest);
  } catch {
    stored = null;
  }

  if (stored) {
    const storedAtMs = Number.parseInt(stored.headers.get(STORED_AT_HEADER) || '', 10);
    const freshSeconds = Number.parseInt(stored.headers.get(FRESH_SECONDS_HEADER) || '', 10);
    const swrSeconds = Number.parseInt(stored.headers.get(SWR_SECONDS_HEADER) || '', 10);
    if (Number.isFinite(storedAtMs) && Number.isFinite(freshSeconds)) {
      const ageSeconds = (now() - storedAtMs) / 1000;
      if (ageSeconds <= freshSeconds) {
        return serveStored(stored, 'hit', ageSeconds);
      }
      if (Number.isFinite(swrSeconds) && ageSeconds <= freshSeconds + swrSeconds) {
        if (!revalidationsInFlight.has(key)) {
          const revalidate = (async () => {
            try {
              const fresh = await originFetch(request);
              if (fresh && fresh.status === 200) await store(fresh);
            } catch {
              // Stale body already served; next poll retries.
            } finally {
              revalidationsInFlight.delete(key);
            }
          })();
          revalidationsInFlight.set(key, revalidate);
          schedule(revalidate);
        }
        return serveStored(stored, 'stale-while-revalidate', ageSeconds);
      }
      // Beyond SWR: synchronous origin, bounded labelled stale-if-error.
      try {
        const fresh = await originFetch(request);
        if (fresh && fresh.status < 500) {
          if (fresh.status === 200) await persist(fresh.clone());
          return labelMiss(fresh);
        }
        if (ageSeconds <= freshSeconds + route.staleIfErrorSeconds) {
          return serveStored(stored, 'stale-if-error', ageSeconds);
        }
        return fresh;
      } catch (error) {
        if (ageSeconds <= freshSeconds + route.staleIfErrorSeconds) {
          return serveStored(stored, 'stale-if-error', ageSeconds);
        }
        throw error;
      }
    }
  }

  const fresh = await originFetch(request);
  if (fresh && fresh.status === 200) await persist(fresh.clone());
  return fresh && fresh.status === 200 ? labelMiss(fresh) : fresh;
}
