import { NextResponse } from 'next/server';
import { getSpaceWeatherSnapshot } from '@/lib/space-weather.mjs';

export const runtime = 'nodejs';
export const maxDuration = 10;

/**
 * Planetary space-weather signal (NOAA SWPC alerts + planetary Kp),
 * deliberately separate from local map pins: Kp and the G/S/R scales
 * describe the whole Earth, so this route never emits coordinates.
 *
 * SPACE_WEATHER_ENABLED is off by default. While off, the route makes
 * zero upstream requests and returns an explicit disabled status with
 * no fabricated signal, so production surfaces stay unchanged. When
 * enabled, fetching is server-side only with a 5-minute shared cache,
 * single-flight, >=60s retry spacing and a circuit breaker (see
 * lib/space-weather.mjs); nothing is written to Supabase.
 */
export async function GET() {
  try {
    const snapshot = await getSpaceWeatherSnapshot({
      env: { SPACE_WEATHER_ENABLED: process.env.SPACE_WEATHER_ENABLED },
    });

    if (snapshot.status === 'disabled') {
      return NextResponse.json(snapshot, {
        headers: {
          'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
          'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      });
    }
    if (snapshot.status === 'unavailable') {
      return NextResponse.json(snapshot, {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    const sharedSeconds = snapshot.status === 'connected' ? 300 : 120;
    return NextResponse.json(snapshot, {
      headers: {
        'Cache-Control':
          'public, max-age=0, s-maxage=' + sharedSeconds + ', stale-while-revalidate=900',
        'Vercel-CDN-Cache-Control':
          'public, s-maxage=' + sharedSeconds + ', stale-while-revalidate=900',
      },
    });
  } catch {
    return NextResponse.json(
      { status: 'unavailable', errorCode: 'SPACE_WEATHER_FETCH_FAILED' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
