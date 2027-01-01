import { NextResponse } from 'next/server';
import { normalizeVesselFeed } from '@/lib/map/vessel-feed.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Fixed upstream only: no user-supplied URL, centre or radius is accepted,
// so this route cannot be turned into a general-purpose proxy.
const DIGITRAFFIC_AIS_URL = 'https://meri.digitraffic.fi/api/ais/v1/locations';
const UPSTREAM_TIMEOUT_MS = 7000;
const SHARED_CACHE_SECONDS = 120;
const STALE_CACHE_SECONDS = 300;
// A snapshot whose newest report is older than this is not a live AIS
// picture (Digitraffic's newest shore report is normally seconds old).
// It usually means Next's data cache served the expired entry to the
// first visitor after an idle period while revalidating in the
// background — verified live 2027-01-01: first request returned a
// 52-minute-old all-'recent' snapshot with status 'ok', the next one
// was fresh. Same failure class the aircraft route already recovers
// from; vessels now recover the same way.
const STALE_SNAPSHOT_AGE_SECONDS = 10 * 60;
// Per-instance recovery gate, as on the aircraft route: one synchronous
// recovery attempt per minute is enough during a provider outage.
const RECOVERY_GATE_MS = 60_000;
let lastRecoveryAttemptAt = 0;

type Feed = ReturnType<typeof normalizeVesselFeed>;
type ProviderResult =
  | { ok: true; feed: Feed }
  | { ok: false; status: number | null; retryAfter: string | null };

async function fetchVesselFeed(cacheMode: 'shared' | 'no-store'): Promise<ProviderResult> {
  try {
    const response = await fetch(DIGITRAFFIC_AIS_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip',
        'Digitraffic-User': 'ForesightPaths/2.1.6',
      },
      ...(cacheMode === 'shared'
        ? { cache: 'force-cache' as const, next: { revalidate: SHARED_CACHE_SECONDS } }
        : { cache: 'no-store' as const }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!response.ok) {
      return { ok: false, status: response.status, retryAfter: response.headers.get('Retry-After') };
    }
    return { ok: true, feed: normalizeVesselFeed(await response.json()) };
  } catch {
    return { ok: false, status: null, retryAfter: null };
  }
}

function isStaleSnapshot(feed: Feed) {
  return feed.count === 0
    || feed.ageSeconds === null
    || feed.ageSeconds > STALE_SNAPSHOT_AGE_SECONDS;
}

function feedResponse(feed: Feed, recovered: boolean) {
  const stale = isStaleSnapshot(feed);
  return NextResponse.json({
    // A snapshot that stayed old after recovery is labelled 'stale',
    // never 'ok': old positions must not read as live traffic. The
    // per-vessel freshness labels and observedAt stay truthful either way.
    status: stale ? 'stale' : 'ok',
    freshness: feed.freshness,
    ageSeconds: feed.ageSeconds,
    recovered,
    provider: 'digitraffic',
    license: 'CC-BY-4.0',
    attribution: 'Finnish Transport Infrastructure Agency / Fintraffic, Digitraffic',
    coverage: {
      region: 'Finnish waters and northern Baltic Sea',
      global: false,
    },
    vessels: feed.vessels,
    count: feed.count,
    liveCount: feed.liveCount,
    recentCount: feed.recentCount,
    capped: feed.capped,
    staleDropped: feed.staleDropped,
    observedAt: feed.observedAt,
    oldestObservedAt: feed.oldestObservedAt,
    fetchedAt: new Date().toISOString(),
  }, {
    headers: {
      // Never shared-cache an empty or stale snapshot: a momentarily
      // stale upstream payload must not pin "0 vessels" (or old
      // positions) for every visitor for minutes.
      'Cache-Control': feed.count > 0 && !stale
        ? `public, max-age=0, s-maxage=${SHARED_CACHE_SECONDS}, stale-while-revalidate=${STALE_CACHE_SECONDS}`
        : 'no-store',
    },
  });
}

function unavailableResponse(result: Extract<ProviderResult, { ok: false }>) {
  return NextResponse.json({
    status: 'unavailable',
    provider: 'digitraffic',
    reason: result.status === 429
      ? 'provider_rate_limited'
      : result.status === null
        ? 'provider_timeout_or_invalid_response'
        : 'provider_unavailable',
    retryAfterSeconds: result.retryAfter ? Number(result.retryAfter) || null : null,
    vessels: [],
    count: 0,
    observedAt: null,
    fetchedAt: new Date().toISOString(),
  }, {
    status: result.status === 429 ? 429 : 503,
    headers: {
      'Cache-Control': 'no-store',
      ...(result.retryAfter ? { 'Retry-After': result.retryAfter } : {}),
    },
  });
}

/**
 * On-demand live AIS vessel snapshot for Finnish waters / northern Baltic.
 *
 * Digitraffic (Fintraffic) publishes this as keyless open data under
 * CC BY 4.0. It requires gzip advertisement and asks callers to identify
 * themselves with a Digitraffic-User header. The shared two-minute cache
 * keeps upstream traffic far below the provider's per-IP allowance; the
 * client only requests while the Ships layer is explicitly enabled.
 * Coverage is regional, never global, and stale reports are dropped by the
 * normalizer instead of being shown as live positions.
 *
 * Stale-entry recovery: when the shared-cache entry is empty or its
 * newest report is old, this request synchronously retries upstream
 * bypassing the cache (gated per instance) instead of returning the
 * dead entry to the first visitor after an idle period.
 */
export async function GET() {
  const primary = await fetchVesselFeed('shared');
  if (primary.ok && !isStaleSnapshot(primary.feed)) {
    return feedResponse(primary.feed, false);
  }

  const now = Date.now();
  if (now - lastRecoveryAttemptAt >= RECOVERY_GATE_MS) {
    lastRecoveryAttemptAt = now;
    const retry = await fetchVesselFeed('no-store');
    if (retry.ok) {
      // Prefer the fresher of the two snapshots; both are labelled.
      if (primary.ok
        && (primary.feed.ageSeconds ?? Infinity) < (retry.feed.ageSeconds ?? Infinity)) {
        return feedResponse(primary.feed, true);
      }
      return feedResponse(retry.feed, true);
    }
    if (primary.ok) return feedResponse(primary.feed, true);
    return unavailableResponse(retry);
  }

  if (primary.ok) return feedResponse(primary.feed, false);
  return unavailableResponse(primary);
}
