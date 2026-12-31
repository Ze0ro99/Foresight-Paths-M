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
 */
export async function GET() {
  try {
    const response = await fetch(DIGITRAFFIC_AIS_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip',
        'Digitraffic-User': 'ForesightPaths/2.1.6',
      },
      cache: 'force-cache',
      next: { revalidate: SHARED_CACHE_SECONDS },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!response.ok) {
      const retryAfter = response.headers.get('Retry-After');
      return NextResponse.json({
        status: 'unavailable',
        provider: 'digitraffic',
        reason: response.status === 429 ? 'provider_rate_limited' : 'provider_unavailable',
        retryAfterSeconds: retryAfter ? Number(retryAfter) || null : null,
        vessels: [],
        count: 0,
        observedAt: null,
        fetchedAt: new Date().toISOString(),
      }, {
        status: response.status === 429 ? 429 : 503,
        headers: {
          'Cache-Control': 'no-store',
          ...(retryAfter ? { 'Retry-After': retryAfter } : {}),
        },
      });
    }

    const feed = normalizeVesselFeed(await response.json());
    return NextResponse.json({
      status: 'ok',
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
        // Never shared-cache an empty snapshot: a momentarily stale upstream
        // payload must not pin "0 vessels" for every visitor for minutes.
        'Cache-Control': feed.count > 0
          ? `public, max-age=0, s-maxage=${SHARED_CACHE_SECONDS}, stale-while-revalidate=${STALE_CACHE_SECONDS}`
          : 'no-store',
      },
    });
  } catch {
    return NextResponse.json({
      status: 'unavailable',
      provider: 'digitraffic',
      reason: 'provider_timeout_or_invalid_response',
      vessels: [],
      count: 0,
      observedAt: null,
      fetchedAt: new Date().toISOString(),
    }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
