import { NextResponse } from 'next/server';
import { normalizeAircraftFeed } from '@/lib/map/aircraft-feed.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ADSB_LOL_POINT_URL = 'https://api.adsb.lol/v2/point';
// Free open-data fallback (no key), same readsb record shape. Used only
// when the primary snapshot is stale or unavailable, never for routine
// polling, so its strict rate limit is respected.
const ADSB_FI_POINT_URL = 'https://opendata.adsb.fi/api/v2';
const UPSTREAM_TIMEOUT_MS = 7000;
// Short shared cache: an ADS-B snapshot is only live for minutes, so it must
// never be pinned for half an hour (let alone served a day old as "ok").
const SHARED_CACHE_SECONDS = 300;
const STALE_CACHE_SECONDS = 60;
const MAX_RADIUS_NM = 250;
// Per-instance recovery gate: when the shared-cache entry is stale, one
// synchronous recovery attempt per centre per minute is enough; without
// it every visitor during a provider outage would burn provider quota.
// This is a quota guard, not a distributed lock.
const RECOVERY_GATE_MS = 60_000;
const lastRecoveryAttemptAt = new Map<string, number>();

function validCoordinate(value: string | null, min: number, max: number) {
  if (value === null || value.trim() === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) return null;
  return Math.round(number * 2) / 2;
}

type Feed = ReturnType<typeof normalizeAircraftFeed>;
type ProviderResult =
  | { ok: true; provider: 'adsb.lol' | 'adsb.fi'; feed: Feed }
  | { ok: false; provider: 'adsb.lol' | 'adsb.fi'; status: number | null; retryAfter: string | null };

async function fetchProviderFeed(
  provider: 'adsb.lol' | 'adsb.fi',
  endpoint: string,
  cacheMode: 'shared' | 'no-store',
): Promise<ProviderResult> {
  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'ForesightPaths/2.1.6 (https://foresight-paths-mainnet.vercel.app)',
      },
      ...(cacheMode === 'shared'
        ? { cache: 'force-cache' as const, next: { revalidate: SHARED_CACHE_SECONDS } }
        : { cache: 'no-store' as const }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!response.ok) {
      return { ok: false, provider, status: response.status, retryAfter: response.headers.get('Retry-After') };
    }
    return { ok: true, provider, feed: normalizeAircraftFeed(await response.json()) };
  } catch {
    return { ok: false, provider, status: null, retryAfter: null };
  }
}

function feedResponse(result: Extract<ProviderResult, { ok: true }>, lat: number, lon: number, recovered: boolean) {
  const { feed, provider } = result;
  const stale = feed.freshness === 'stale';
  return NextResponse.json({
    // A stale provider snapshot is labelled stale with zero positions,
    // never "ok" — old coordinates must not read as live traffic.
    status: stale ? 'stale' : 'ok',
    freshness: feed.freshness,
    ageSeconds: feed.ageSeconds,
    staleDropped: feed.staleDropped,
    provider,
    // True when this response came from the synchronous recovery path
    // (fresh upstream fetch) instead of the shared-cache entry.
    recovered,
    license: 'ODbL-1.0',
    coverage: { center: { lat, lon }, radiusNm: MAX_RADIUS_NM },
    aircraft: feed.aircraft,
    count: feed.count,
    observedAt: feed.observedAt,
    capped: feed.capped,
    fetchedAt: new Date().toISOString(),
  }, {
    headers: {
      // Never shared-cache a stale or empty snapshot: it would pin
      // "0 aircraft / old positions" for every visitor.
      'Cache-Control': stale || feed.count === 0
        ? 'no-store'
        : `public, max-age=0, s-maxage=${SHARED_CACHE_SECONDS}, stale-while-revalidate=${STALE_CACHE_SECONDS}`,
    },
  });
}

/**
 * On-demand, bounded regional aircraft snapshot.
 * The provider keyless quota is 500 requests per 24h per IP, so requests are
 * quantized to half-degree regional centres, cached for 5 minutes and capped
 * to 250 nautical miles. No continuous world-wide polling is performed.
 *
 * Stale-entry recovery: Next's data cache serves the expired entry to the
 * first visitor after an idle period while revalidating in the background,
 * so that visitor used to receive an hours-old snapshot with zero aircraft
 * (verified live 2027-01-01: Amman 6h old, New York 35h old, while both
 * providers were live). When the cached snapshot is stale or the primary
 * fetch fails, this request synchronously retries upstream bypassing the
 * cache, then falls back to adsb.fi, instead of returning the dead entry.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const lat = validCoordinate(params.get('lat'), -90, 90);
  const lon = validCoordinate(params.get('lon'), -180, 180);
  if (lat === null || lon === null) {
    return NextResponse.json({ status: 'invalid_request', error: 'VALID_CENTER_REQUIRED' }, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const primaryEndpoint = [
    ADSB_LOL_POINT_URL,
    encodeURIComponent(lat.toFixed(1)),
    encodeURIComponent(lon.toFixed(1)),
    String(MAX_RADIUS_NM),
  ].join('/');
  const fallbackEndpoint = [
    ADSB_FI_POINT_URL,
    'lat', encodeURIComponent(lat.toFixed(1)),
    'lon', encodeURIComponent(lon.toFixed(1)),
    'dist', String(MAX_RADIUS_NM),
  ].join('/');

  const primary = await fetchProviderFeed('adsb.lol', primaryEndpoint, 'shared');
  if (primary.ok && primary.feed.freshness !== 'stale' && primary.feed.count > 0) {
    return feedResponse(primary, lat, lon, false);
  }
  // Phase 29d: a fresh-but-empty primary sample is not yet a true zero.
  // It can mean the primary simply had no receivers for this centre
  // while the fallback does ("live aircraft (0)" beside a recent source
  // sample). Fall through to the bounded recovery/fallback below; only
  // if every provider agrees on empty is zero reported as genuine.

  // Recovery path, gated per centre so a provider outage cannot turn
  // visitor traffic into a quota burn.
  const centreKey = lat.toFixed(1) + ',' + lon.toFixed(1);
  const now = Date.now();
  const gateOpen = now - (lastRecoveryAttemptAt.get(centreKey) ?? 0) >= RECOVERY_GATE_MS;
  if (gateOpen) {
    lastRecoveryAttemptAt.set(centreKey, now);
    const retry = await fetchProviderFeed('adsb.lol', primaryEndpoint, 'no-store');
    if (retry.ok && retry.feed.freshness !== 'stale' && retry.feed.count > 0) {
      return feedResponse(retry, lat, lon, true);
    }
    const fallback = await fetchProviderFeed('adsb.fi', fallbackEndpoint, 'no-store');
    if (fallback.ok && fallback.feed.freshness !== 'stale' && fallback.feed.count > 0) {
      return feedResponse(fallback, lat, lon, true);
    }
    // Genuine zero: a fresh sample from some provider with no aircraft
    // in range. Prefer the primary's fresh empty sample so the client
    // can honestly say "none observed right now" instead of stale.
    const freshEmpty = [primary, retry, fallback]
      .find((result) => result.ok && result.feed.freshness !== 'stale');
    if (freshEmpty && freshEmpty.ok) {
      return feedResponse(freshEmpty, lat, lon, true);
    }
    // Both providers stale/unavailable: prefer a labelled stale snapshot
    // (zero positions) over an error, keeping the freshest observation.
    const staleCandidates = [retry, fallback, primary]
      .filter((result): result is Extract<ProviderResult, { ok: true }> => result.ok);
    if (staleCandidates.length > 0) {
      staleCandidates.sort((a, b) => (a.feed.ageSeconds ?? Infinity) - (b.feed.ageSeconds ?? Infinity));
      return feedResponse(staleCandidates[0], lat, lon, true);
    }
    const rateLimited = [retry, fallback, primary]
      .find((result) => !result.ok && result.status === 429);
    if (rateLimited && !rateLimited.ok) {
      return NextResponse.json({
        status: 'unavailable',
        provider: rateLimited.provider,
        reason: 'provider_rate_limited',
        retryAfterSeconds: rateLimited.retryAfter ? Number(rateLimited.retryAfter) || null : null,
        aircraft: [],
        count: 0,
        observedAt: null,
        fetchedAt: new Date().toISOString(),
      }, {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          ...(rateLimited.retryAfter ? { 'Retry-After': rateLimited.retryAfter } : {}),
        },
      });
    }
  } else if (primary.ok) {
    // Gate closed: serve the labelled snapshot (stale, or fresh-empty)
    // rather than fetching.
    return feedResponse(primary, lat, lon, false);
  }

  return NextResponse.json({
    status: 'unavailable',
    provider: 'adsb.lol',
    reason: primary.ok ? 'provider_stale' : primary.status === 429
      ? 'provider_rate_limited'
      : primary.status === null
        ? 'provider_timeout_or_invalid_response'
        : 'provider_unavailable',
    retryAfterSeconds: !primary.ok && primary.retryAfter
      ? Number(primary.retryAfter) || null
      : null,
    aircraft: [],
    count: 0,
    observedAt: null,
    fetchedAt: new Date().toISOString(),
  }, {
    status: !primary.ok && primary.status === 429 ? 429 : 503,
    headers: {
      'Cache-Control': 'no-store',
      ...(!primary.ok && primary.retryAfter ? { 'Retry-After': primary.retryAfter } : {}),
    },
  });
}
