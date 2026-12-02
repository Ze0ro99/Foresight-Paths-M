import { NextResponse } from 'next/server';
import { getSupabaseServerHeaders, getSupabaseServerKey, getSupabaseServerKeyKind, getSupabaseServerUrl } from '@/lib/supabase-server-headers.mjs';
import { enrichGlobalSignal } from '@/lib/world-monitor-engine';
import { GlobalSensedSignal } from '@/lib/types';
import {
  normalizeUsgsFeatures,
  normalizeEonetEvents,
  toUsgsHazardPersistenceRows,
  toEonetHazardPersistenceRows,
} from '@/lib/global-sense-normalization.mjs';

async function persistHazards(
  sourceKey: 'usgs-earthquakes' | 'nasa-eonet',
  rows: Array<Record<string, unknown>>,
): Promise<string> {
  const base = getSupabaseServerUrl();
  const key = getSupabaseServerKey();
  if (!base || !key) return 'not_configured';
  const keyKind = getSupabaseServerKeyKind(key);
  if (keyKind !== 'secret_key' && keyKind !== 'legacy_service_role_jwt') return 'server_key_misconfigured';
  if (rows.length === 0) return 'no_new_rows';

  const headers = {
    ...getSupabaseServerHeaders(key),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  try {
    const claim = await fetch(`${base}/rest/v1/rpc/claim_source_refresh`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_source_key: sourceKey, p_min_interval_seconds: 90 }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!claim.ok) return 'unavailable';
    if (!(await claim.json())) return 'rate_limited';

    const response = await fetch(`${base}/rest/v1/rpc/ingest_hazard_batch`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_source_key: sourceKey, p_rows: rows }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return 'write_failed';
    return `persisted:${await response.json() as number}`;
  } catch {
    return 'unavailable';
  }
}

export async function GET() {
  const signals: GlobalSensedSignal[] = [];
  let usgsCount = 0;
  let eonetCount = 0;
  let usgsAvailable = false;
  let eonetAvailable = false;

  // USGS authoritative earthquake feed (M4.5+, past 24 hours).
  try {
    const usgsRes = await fetch(
      'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson',
      {
        signal: AbortSignal.timeout(4500),
        next: { revalidate: 60 },
      }
    );
    if (usgsRes.ok) {
      const geo = await usgsRes.json() as { features?: unknown };
      if (geo && typeof geo === 'object' && Array.isArray(geo.features)) {
        usgsAvailable = true;
        const features = normalizeUsgsFeatures(geo.features, Date.now(), 8);
        for (const feature of features) {
          const mag = Number(feature.magnitude.toFixed(1));
          signals.push(
            enrichGlobalSignal({
              id: `usgs-${feature.id}`,
              source: 'USGS_Seismic',
              category: 'seismic',
              title: feature.title || `M ${mag} Earthquake`,
              locationName: feature.place,
              lat: feature.lat,
              lng: feature.lng,
              magnitudeOrSeverity: mag,
              severityLabel: `M${mag}`,
              publishedAtIso: feature.observedAt,
              url: feature.url,
            })
          );
        }
        usgsCount = features.length;
      }
    }
  } catch {
    // Keep the endpoint available when USGS is temporarily unreachable.
  }

  // NASA EONET open natural-hazard events.
  try {
    const eonetRes = await fetch(
      'https://eonet.gsfc.nasa.gov/api/v3/events?limit=6&status=open',
      {
        signal: AbortSignal.timeout(4500),
        next: { revalidate: 120 },
      }
    );
    if (eonetRes.ok) {
      const data = await eonetRes.json() as { events?: unknown };
      if (data && typeof data === 'object' && Array.isArray(data.events)) {
        eonetAvailable = true;
        const events = normalizeEonetEvents(data.events, Date.now(), 6);
        for (const event of events) {
          signals.push(
            enrichGlobalSignal({
              id: `eonet-${event.id}`,
              source: 'NASA_EONET',
              category: 'natural_hazard',
              title: event.title,
              // EONET geometry is not necessarily a named city or exact incident location.
              locationName: `${event.categoryTitle} event geometry`,
              lat: event.lat,
              lng: event.lng,
              // EONET does not provide a comparable severity score here; do not invent one.
              magnitudeOrSeverity: 0,
              severityLabel: 'Unrated (NASA EONET)',
              publishedAtIso: event.observedAt,
              url: event.url,
            })
          );
        }
        eonetCount = events.length;
      }
    }
  } catch {
    // Keep the endpoint available when NASA EONET is temporarily unreachable.
  }

  signals.sort((a, b) => a.ageHours - b.ageHours);

  const observedAt = new Date().toISOString();
  const usgsRows = toUsgsHazardPersistenceRows(signals, observedAt);
  const eonetRows = toEonetHazardPersistenceRows(signals, observedAt);
  const persistence = await Promise.all([
    persistHazards('usgs-earthquakes', usgsRows),
    persistHazards('nasa-eonet', eonetRows),
  ]);

  const status = usgsAvailable && eonetAvailable
    ? 'ok'
    : usgsAvailable || eonetAvailable
      ? 'partial'
      : 'unavailable';

  return NextResponse.json({
    status,
    sourceStatus: {
      usgs: usgsAvailable ? 'ok' : 'unavailable',
      nasaEonet: eonetAvailable ? 'ok' : 'unavailable',
    },
    fetchedAtUtc: observedAt,
    persistence: { usgs: persistence[0], nasaEonet: persistence[1] },
    coverage: 'partial',
    coverageNote:
      'Only source-attributed USGS and NASA EONET events are included. This endpoint is not a comprehensive global news feed; unavailable sources are not replaced with synthetic alerts. Records without valid source timestamps are omitted.',
    sources: {
      usgsCount,
      eonetCount,
      osintCount: 0,
    },
    signals,
  }, { status: status === 'unavailable' ? 503 : 200 });
}
