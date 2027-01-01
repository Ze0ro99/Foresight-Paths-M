import { NextResponse } from 'next/server';
import { normalizeAircraftFeed } from '@/lib/map/aircraft-feed.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ADSB_LOL_POINT_URL = 'https://api.adsb.lol/v2/point';
const UPSTREAM_TIMEOUT_MS = 7000;
// Short shared cache: an ADS-B snapshot is only live for minutes, so it must
// never be pinned for half an hour (let alone served a day old as "ok").
const SHARED_CACHE_SECONDS = 300;
const STALE_CACHE_SECONDS = 60;
const MAX_RADIUS_NM = 250;

function validCoordinate(value: string | null, min: number, max: number) {
  if (value === null || value.trim() === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) return null;
  return Math.round(number * 2) / 2;
}

/**
 * On-demand, bounded regional aircraft snapshot.
 * The provider keyless quota is 500 requests per 24h per IP, so requests are
 * quantized to half-degree regional centres, cached for 5 minutes and capped
 * to 250 nautical miles. No continuous world-wide polling is performed.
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

  const endpoint = [
    ADSB_LOL_POINT_URL,
    encodeURIComponent(lat.toFixed(1)),
    encodeURIComponent(lon.toFixed(1)),
    String(MAX_RADIUS_NM),
  ].join('/');

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'force-cache',
      next: { revalidate: SHARED_CACHE_SECONDS },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!response.ok) {
      const retryAfter = response.headers.get('Retry-After');
      return NextResponse.json({
        status: 'unavailable',
        provider: 'adsb.lol',
        reason: response.status === 429 ? 'provider_rate_limited' : 'provider_unavailable',
        retryAfterSeconds: retryAfter ? Number(retryAfter) || null : null,
        aircraft: [],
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

    const feed = normalizeAircraftFeed(await response.json());
    const stale = feed.freshness === 'stale';
    return NextResponse.json({
      // A stale provider snapshot is labelled stale with zero positions,
      // never "ok" — old coordinates must not read as live traffic.
      status: stale ? 'stale' : 'ok',
      freshness: feed.freshness,
      ageSeconds: feed.ageSeconds,
      staleDropped: feed.staleDropped,
      provider: 'adsb.lol',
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
  } catch {
    return NextResponse.json({
      status: 'unavailable',
      provider: 'adsb.lol',
      reason: 'provider_timeout_or_invalid_response',
      aircraft: [],
      count: 0,
      observedAt: null,
      fetchedAt: new Date().toISOString(),
    }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
