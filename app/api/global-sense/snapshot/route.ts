import { NextResponse } from 'next/server';
import { getSupabaseServerHeaders, getSupabaseServerKey, getSupabaseServerUrl } from '@/lib/supabase-server-headers.mjs';
import { fetchCachedHazards } from '@/lib/global-sense-cache.mjs';
import { enrichGlobalSignal } from '@/lib/world-monitor-engine';
import { rankDisasterSignals } from '@/lib/global-sense-normalization.mjs';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MAINNET_SUPABASE_HOST = 'zbnhrfndkonltgvwsiev.supabase.co';
const SNAPSHOT_MAX_AGE_MS = 6 * 60 * 60 * 1000;

function isCanonicalMainnetSupabaseUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && url.hostname.toLowerCase() === MAINNET_SUPABASE_HOST
      && !url.username
      && !url.password
      && !url.port
      && url.pathname === '/'
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}

/**
 * Read-only, bounded snapshot for Broadcast invalidation consumers.
 * This endpoint only reads previously persisted public hazard observations;
 * it never contacts upstream feeds, claims refresh leases or writes database rows.
 */
export async function GET() {
  const baseUrl = getSupabaseServerUrl();
  const key = getSupabaseServerKey();
  if (!baseUrl || !key || !isCanonicalMainnetSupabaseUrl(baseUrl)) {
    return NextResponse.json(
      { status: 'unavailable', dataMode: 'unavailable', signals: [], error: 'Mainnet hazard snapshot is not configured.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let rows;
  try {
    rows = await fetchCachedHazards({
      baseUrl,
      headers: getSupabaseServerHeaders(key),
      maxAgeMs: SNAPSHOT_MAX_AGE_MS,
      timeoutMs: 2000,
    });
  } catch {
    return NextResponse.json(
      { status: 'unavailable', dataMode: 'unavailable', signals: [], error: 'Mainnet hazard snapshot is unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const signals = rankDisasterSignals(rows.map((row) => {
    const isUsgs = row.sourceKey === 'usgs-earthquakes';
    const isEonet = row.sourceKey === 'nasa-eonet';
    return enrichGlobalSignal({
      id: isUsgs ? `usgs-${row.externalId}` : isEonet ? `eonet-${row.externalId}` : row.externalId,
      source: isUsgs ? 'USGS_Seismic' : isEonet ? 'NASA_EONET' : 'GDACS',
      category: isUsgs ? 'seismic' : 'natural_hazard',
      title: row.title,
      locationName: row.locationLabel,
      lat: row.latitude,
      lng: row.longitude,
      magnitudeOrSeverity: isUsgs ? row.magnitude ?? 0 : 0,
      severityLabel: row.severityLabel,
      publishedAtIso: row.occurredAt,
      occurredAtIso: row.occurredAt,
      observedAtIso: row.observedAt,
      url: row.sourceUrl,
    });
  }));

  const fetchedAtUtc = new Date().toISOString();
  const usgsCount = rows.filter((row) => row.sourceKey === 'usgs-earthquakes').length;
  const eonetCount = rows.filter((row) => row.sourceKey === 'nasa-eonet').length;
  const gdacsCount = rows.filter((row) => row.sourceKey === 'gdacs-global-disasters').length;
  // Phase 28a: an empty snapshot is unavailable, not 'cached' data, and
  // answers 503 so consumers keep their current state instead of
  // treating zero persisted rows as a fresh empty world. A non-empty
  // snapshot is always 'partial'/'cached': persisted observations are
  // never presented as live or complete.
  const snapshotStatus = signals.length > 0 ? 'partial' : 'unavailable';
  return NextResponse.json({
    status: snapshotStatus,
    dataMode: signals.length > 0 ? 'cached' : 'unavailable',
    snapshotMode: 'read_only_persisted_observations',
    fetchedAtUtc,
    sourceStatus: {
      usgs: usgsCount > 0 ? 'cached' : 'unavailable',
      nasaEonet: eonetCount > 0 ? 'cached' : 'unavailable',
      gdacs: gdacsCount > 0 ? 'cached' : 'unavailable',
    },
    sourceErrors: {
      usgs: usgsCount > 0 ? null : 'no_persisted_observations_within_6h',
      nasaEonet: eonetCount > 0 ? null : 'no_persisted_observations_within_6h',
      gdacs: gdacsCount > 0 ? null : 'no_persisted_observations_within_6h',
    },
    sources: { usgsCount, eonetCount, gdacsCount },
    coverageNote: 'This is a read-only snapshot of previously persisted, source-attributed hazard observations. It does not fetch upstream feeds or create new observations. Cached records are not live telemetry; unavailable sources remain explicit.',
    signals,
  }, snapshotStatus === 'unavailable'
    ? { status: 503, headers: { 'Cache-Control': 'no-store' } }
    : { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300', 'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } });
}
