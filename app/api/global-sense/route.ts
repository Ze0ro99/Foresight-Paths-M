import { NextResponse } from 'next/server';
import { getSupabaseServerHeaders, getSupabaseServerKey, getSupabaseServerKeyKind, getSupabaseServerUrl } from '@/lib/supabase-server-headers.mjs';
import { enrichGlobalSignal } from '@/lib/world-monitor-engine';
import { fetchBoundedJson } from '@/lib/global-sense-fetch.mjs';
import { fetchCachedHazards } from '@/lib/global-sense-cache.mjs';
import { GlobalSensedSignal } from '@/lib/types';
import {
  DISASTER_SENSING,
  rankDisasterSignals,
  normalizeUsgsFeatures,
  normalizeEmscFeatures,
  normalizeEonetEvents,
  normalizeGdacsFeatures,
  normalizeNoaaAlerts,
  toUsgsHazardPersistenceRows,
  toEonetHazardPersistenceRows,
} from '@/lib/global-sense-normalization.mjs';

const CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const PERSIST_GATE_MS = 15 * 60 * 1000;
const lastPersistAttemptAt = new Map<string, number>();
const GDACS_APP_FEED_URL = 'https://www.gdacs.org/contentdata/xml/gdacs_app_feed.json';

function isGdacsFeatureCollection(value: unknown): value is { type: 'FeatureCollection'; features: unknown[] } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const collection = value as { type?: unknown; features?: unknown };
  return collection.type === 'FeatureCollection' && Array.isArray(collection.features);
}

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
  // Free-tier guard: a public GET must not spend a Supabase RPC round-trip
  // per request. The scheduled hazard-refresh remains the primary writer.
  // This in-memory gate is per-instance only and is NOT a distributed lock:
  // the durable cross-instance claim is the atomic claim_source_refresh RPC
  // below (single UPDATE ... WHERE last_checked_at < now() - interval, so
  // concurrent instances serialize on the row and exactly one claims).
  // The local timestamp is recorded only after the RPC answers, so a failed
  // claim call never blocks a retry for the whole gate window.
  const now = Date.now();
  if (now - (lastPersistAttemptAt.get(sourceKey) ?? 0) < PERSIST_GATE_MS) return 'rate_limited';

  const headers = {
    ...getSupabaseServerHeaders(key),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  try {
    const claim = await fetch(`${base}/rest/v1/rpc/claim_source_refresh`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_source_key: sourceKey, p_min_interval_seconds: 900 }),
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    if (!claim.ok) return 'unavailable';
    // RPC answered: record the local gate now (claimed or server-limited)
    // so this instance stops spending RPC round-trips for the window.
    lastPersistAttemptAt.set(sourceKey, now);
    if (!(await claim.json())) return 'rate_limited';

    const response = await fetch(`${base}/rest/v1/rpc/ingest_hazard_batch`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_source_key: sourceKey, p_rows: rows }),
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return 'write_failed';
    return `persisted:${await response.json() as number}`;
  } catch {
    return 'unavailable';
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 10;

export async function GET() {
  const liveSignals: GlobalSensedSignal[] = [];
  let usgsCount = 0;
  let eonetCount = 0;
  let gdacsCount = 0;
  let usgsAvailable = false;
  let eonetAvailable = false;
  let gdacsAvailable = false;
  const sourceClockMs = Date.now();
  const gdacsParams = new URLSearchParams({
    eventlist: 'EQ;TC;FL;WF;VO;DR',
    fromdate: new Date(sourceClockMs - 7 * 86400000).toISOString().slice(0, 10),
    todate: new Date(sourceClockMs).toISOString().slice(0, 10),
    alertlevel: 'red;orange;green',
    pagesize: '20',
    pagenumber: '1',
  });
  const gdacsUrl = 'https://www.gdacs.org/gdacsapi/api/Events/geteventlist/SEARCH?' + gdacsParams.toString();
  const emscParams = new URLSearchParams({
    format: 'json',
    limit: '50',
    minmagnitude: String(DISASTER_SENSING.emscMinMagnitude),
    orderby: 'time',
    starttime: new Date(sourceClockMs - DISASTER_SENSING.emscWindowHours * 60 * 60 * 1000).toISOString(),
  });
  const emscUrl = 'https://www.seismicportal.eu/fdsnws/event/1/query?' + emscParams.toString();
  const fetchGdacsFeed = async () => {
    const appFeed = await fetchBoundedJson(GDACS_APP_FEED_URL, {
      timeoutMs: 3500,
      maxResponseBytes: 3000000,
    });
    if (appFeed.ok && isGdacsFeatureCollection(appFeed.data)) {
      return { ...appFeed, provider: 'gdacs_app_feed' as const };
    }

    const searchFallback = await fetchBoundedJson(gdacsUrl, {
      timeoutMs: 2500,
      maxResponseBytes: 3000000,
    });
    if (searchFallback.ok && isGdacsFeatureCollection(searchFallback.data)) {
      return { ...searchFallback, provider: 'gdacs_search_fallback' as const };
    }

    const appFeedReason = appFeed.ok ? 'invalid_feature_collection' : appFeed.reason;
    const fallbackReason = searchFallback.ok ? 'invalid_feature_collection' : searchFallback.reason;
    return {
      ok: false as const,
      reason: `app_feed_${appFeedReason};search_${fallbackReason}`,
      data: null,
      provider: 'unavailable' as const,
    };
  };
  const noaaParams = new URLSearchParams({
    status: 'actual',
    message_type: 'alert,update',
    severity: 'Extreme,Severe,Moderate',
  });
  const noaaUrl = 'https://api.weather.gov/alerts/active?' + noaaParams.toString();
  const [usgsResult, eonetResult, gdacsResult, emscResult, noaaResult] = await Promise.all([
    fetchBoundedJson(
      'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/' + DISASTER_SENSING.usgsFeed + '.geojson',
      { timeoutMs: 2500, maxResponseBytes: 1000000 },
    ),
    fetchBoundedJson(
      'https://eonet.gsfc.nasa.gov/api/v3/events?limit=50&status=open',
      { timeoutMs: 2500, maxResponseBytes: 2000000 },
    ),
    fetchGdacsFeed(),
    fetchBoundedJson(emscUrl, { timeoutMs: 2500, maxResponseBytes: 1000000 }),
    fetchBoundedJson(noaaUrl, { timeoutMs: 3500, maxResponseBytes: 3000000 }),
  ]);

  // USGS authoritative earthquake feed (M4.5+, past week; significance-aware
  // selection keeps prominent quakes from being evicted by newer minor ones).
  if (usgsResult.ok && usgsResult.data && typeof usgsResult.data === 'object'
    && Array.isArray((usgsResult.data as { features?: unknown }).features)) {
    usgsAvailable = true;
    const features = normalizeUsgsFeatures(
      (usgsResult.data as { features: unknown[] }).features,
      Date.now(),
      DISASTER_SENSING.usgsMaxRecords,
    );
    for (const feature of features) {
      const mag = Number(feature.magnitude.toFixed(1));
      liveSignals.push(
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
          occurredAtIso: feature.observedAt,
          observedAtIso: new Date(sourceClockMs).toISOString(),
          url: feature.url,
        }),
      );
    }
    usgsCount = features.length;
  }

  // EMSC is an auxiliary earthquake catalogue. Keep its status independent
  // from the three core feeds and suppress likely duplicates against USGS
  // instead of presenting two provider rows as two separate incidents.
  let emscCount = 0;
  let emscUniqueCount = 0;
  let emscMatchedCount = 0;
  const emscAvailable = emscResult.ok && emscResult.data && typeof emscResult.data === 'object'
    && Array.isArray((emscResult.data as { features?: unknown }).features);
  const emscFeatures = emscAvailable
    ? normalizeEmscFeatures((emscResult.data as { features: unknown[] }).features, sourceClockMs, DISASTER_SENSING.emscMaxRecords)
    : [];
  if (emscAvailable) {
    emscCount = emscFeatures.length;
    const distanceKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
      const radians = (value: number) => value * Math.PI / 180;
      const dLat = radians(lat2 - lat1);
      const dLon = radians(lon2 - lon1);
      const a = Math.sin(dLat / 2) ** 2
        + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
      return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };
    for (const event of emscFeatures) {
      const matchedUsgs = liveSignals.some((signal) => {
        if (signal.source !== 'USGS_Seismic') return false;
        const usgsTime = Date.parse(signal.occurredAtIso || signal.publishedAtIso);
        const emscTime = Date.parse(event.observedAt);
        return Number.isFinite(usgsTime)
          && Math.abs(usgsTime - emscTime) <= 15 * 60 * 1000
          && Math.abs(signal.magnitudeOrSeverity - event.magnitude) <= 0.5
          && distanceKm(signal.lat, signal.lng, event.lat, event.lng) <= 100;
      });
      if (matchedUsgs) {
        emscMatchedCount += 1;
        continue;
      }
      liveSignals.push(enrichGlobalSignal({
        id: `emsc-${event.id}`,
        source: 'EMSC_Seismic',
        category: 'seismic',
        title: event.title,
        locationName: event.place,
        lat: event.lat,
        lng: event.lng,
        magnitudeOrSeverity: event.magnitude,
        severityLabel: `M${event.magnitude.toFixed(1)} · EMSC`,
        publishedAtIso: event.observedAt,
        occurredAtIso: event.observedAt,
        observedAtIso: new Date(sourceClockMs).toISOString(),
        url: event.url,
      }));
      emscUniqueCount += 1;
    }
  }

  // NASA EONET open natural-hazard events. Failure is isolated from USGS.
  if (eonetResult.ok && eonetResult.data && typeof eonetResult.data === 'object'
    && Array.isArray((eonetResult.data as { events?: unknown }).events)) {
    eonetAvailable = true;
    const events = normalizeEonetEvents(
      (eonetResult.data as { events: unknown[] }).events,
      Date.now(),
      DISASTER_SENSING.eonetMaxRecords,
    );
    for (const event of events) {
      liveSignals.push(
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
          occurredAtIso: event.observedAt,
          observedAtIso: new Date(sourceClockMs).toISOString(),
          url: event.url,
        }),
      );
    }
    eonetCount = events.length;
  }

  // NOAA National Weather Service active alerts (free, no key, US and
  // territories). Auxiliary like EMSC: its failure never degrades the core
  // USGS/EONET/GDACS status, and zone-only alerts without provider geometry
  // are reported as unpinned instead of being placed at a guessed point.
  let noaaCount = 0;
  let noaaUnpinnedCount = 0;
  const noaaAvailable = noaaResult.ok && noaaResult.data && typeof noaaResult.data === 'object'
    && Array.isArray((noaaResult.data as { features?: unknown }).features);
  if (noaaAvailable) {
    const rawAlerts = (noaaResult.data as { features: unknown[] }).features;
    const alerts = normalizeNoaaAlerts(rawAlerts, sourceClockMs, DISASTER_SENSING.noaaMaxRecords);
    noaaUnpinnedCount = Math.max(0, rawAlerts.length - alerts.length);
    for (const alert of alerts) {
      liveSignals.push(enrichGlobalSignal({
        id: `noaa-${alert.id}`,
        source: 'NOAA_NWS',
        category: 'natural_hazard',
        title: alert.title,
        // Pin is the provider alert-area centroid, not an exact impact point.
        locationName: `${alert.areaDesc} (alert-area centroid${alert.groupedCount > 1 ? `; ${alert.groupedCount} similar county alerts grouped` : ''})`,
        lat: alert.lat,
        lng: alert.lng,
        // Provider severity is a category, not a magnitude; do not invent one.
        magnitudeOrSeverity: 0,
        severityLabel: alert.severityLabel,
        publishedAtIso: alert.occurredAt,
        occurredAtIso: alert.occurredAt,
        observedAtIso: new Date(sourceClockMs).toISOString(),
        url: alert.url,
      }));
    }
    noaaCount = alerts.length;
  }

  // GDACS supplies provider-owned Point coordinates and current alert classes.
  let gdacsMatchedCount = 0;
  if (gdacsResult.ok && isGdacsFeatureCollection(gdacsResult.data)) {
    gdacsAvailable = true;
    const events = normalizeGdacsFeatures(
      (gdacsResult.data as { features: unknown[] }).features,
      sourceClockMs,
      DISASTER_SENSING.gdacsMaxRecords,
    );
    for (const event of events) {
      // A GDACS earthquake episode for an event already sensed via USGS/EMSC
      // is the same incident, not a second pin on the map.
      if (event.eventType === 'TS') {
        // A GDACS tsunami episode matching a live NOAA tsunami alert is the
        // same incident already pinned from the issuing authority.
        const gdacsTime = Date.parse(event.occurredAt);
        const matchedNoaa = liveSignals.some((signal) => {
          if (signal.source !== 'NOAA_NWS' || !/tsunami/i.test(signal.title + signal.severityLabel)) return false;
          const signalTime = Date.parse(signal.occurredAtIso || signal.publishedAtIso);
          return Number.isFinite(signalTime) && Number.isFinite(gdacsTime)
            && Math.abs(signalTime - gdacsTime) <= 6 * 60 * 60 * 1000;
        });
        if (matchedNoaa) {
          gdacsMatchedCount += 1;
          continue;
        }
      }
      if (event.eventType === 'EQ') {
        const gdacsTime = Date.parse(event.occurredAt);
        const matchedSeismic = liveSignals.some((signal) => {
          if (signal.category !== 'seismic') return false;
          const signalTime = Date.parse(signal.occurredAtIso || signal.publishedAtIso);
          const radians = (value: number) => value * Math.PI / 180;
          const dLat = radians(event.lat - signal.lat);
          const dLng = radians(event.lng - signal.lng);
          const h = Math.sin(dLat / 2) ** 2
            + Math.cos(radians(signal.lat)) * Math.cos(radians(event.lat)) * Math.sin(dLng / 2) ** 2;
          const distanceKm = 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
          const magnitudeMatches = event.severityValue === null
            || Math.abs(signal.magnitudeOrSeverity - event.severityValue) <= 0.7;
          return Number.isFinite(signalTime) && Number.isFinite(gdacsTime)
            && Math.abs(signalTime - gdacsTime) <= 30 * 60 * 1000
            && distanceKm <= 150 && magnitudeMatches;
        });
        if (matchedSeismic) {
          gdacsMatchedCount += 1;
          continue;
        }
      }
      liveSignals.push(enrichGlobalSignal({
        id: event.id,
        source: 'GDACS',
        category: 'natural_hazard',
        title: event.title,
        locationName: event.country || 'Global event area',
        lat: event.lat,
        lng: event.lng,
        magnitudeOrSeverity: 0,
        severityLabel: event.alertLevel === 'unknown'
          ? 'GDACS alert level unavailable'
          : 'GDACS ' + event.alertLevel.toUpperCase() + ' alert',
        publishedAtIso: event.occurredAt,
        occurredAtIso: event.occurredAt,
        observedAtIso: event.observedAt,
        url: event.url,
      }));
    }
    gdacsCount = events.length;
  }

  // Read recent Supabase observations only for sources that failed live retrieval.
  // Cached records retain their original observation time and are never re-ingested.
  const cacheBase = getSupabaseServerUrl();
  const cacheKey = getSupabaseServerKey();
  const cacheKeyKind = cacheKey ? getSupabaseServerKeyKind(cacheKey) : 'missing';
  const publicCacheKey = typeof process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY === 'string'
    ? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.trim()
    : '';
  const elevatedCacheReady = Boolean(cacheKey &&
    (cacheKeyKind === 'secret_key' || cacheKeyKind === 'legacy_service_role_jwt'));
  const publicCacheReady = publicCacheKey.startsWith('sb_publishable_');
  const cacheReady = Boolean(cacheBase && (elevatedCacheReady || publicCacheReady));
  const mapCacheRequestHeaders = elevatedCacheReady
    ? getSupabaseServerHeaders(cacheKey!)
    : publicCacheReady
      ? { apikey: publicCacheKey }
      : null;
  const cachedRowsPromise = (!usgsAvailable || !eonetAvailable || !gdacsAvailable) && cacheReady && mapCacheRequestHeaders !== null
    ? fetchCachedHazards({
      baseUrl: cacheBase!,
      headers: mapCacheRequestHeaders,
      maxAgeMs: CACHE_MAX_AGE_MS,
      timeoutMs: 1500,
    })
    : Promise.resolve([]);
  const observedAt = new Date().toISOString();
  const usgsRows = toUsgsHazardPersistenceRows(liveSignals, observedAt);
  const eonetRows = toEonetHazardPersistenceRows(liveSignals, observedAt);
  const persistencePromise = Promise.all([
    persistHazards('usgs-earthquakes', usgsRows),
    persistHazards('nasa-eonet', eonetRows),
  ]);
  // Await the bounded cache read and persistence writes together before using either result.
  const [cachedRows, persistence] = await Promise.all([cachedRowsPromise, persistencePromise]);

  const fallbackRows = cachedRows.filter((row) =>
    (row.sourceKey === 'usgs-earthquakes' && !usgsAvailable) ||
    (row.sourceKey === 'nasa-eonet' && !eonetAvailable) ||
    (row.sourceKey === 'gdacs-global-disasters' && !gdacsAvailable));
  const cachedUsgsCount = fallbackRows.filter((row) => row.sourceKey === 'usgs-earthquakes').length;
  const cachedEonetCount = fallbackRows.filter((row) => row.sourceKey === 'nasa-eonet').length;
  const cachedGdacsCount = fallbackRows.filter((row) => row.sourceKey === 'gdacs-global-disasters').length;

  const cachedSignals: GlobalSensedSignal[] = fallbackRows.map((row) => enrichGlobalSignal({
    id: row.sourceKey === 'usgs-earthquakes'
      ? `usgs-${row.externalId}`
      : row.sourceKey === 'nasa-eonet'
        ? `eonet-${row.externalId}`
        : row.externalId,
    source: row.sourceKey === 'usgs-earthquakes'
      ? 'USGS_Seismic'
      : row.sourceKey === 'nasa-eonet'
        ? 'NASA_EONET'
        : 'GDACS',
    category: row.sourceKey === 'usgs-earthquakes' ? 'seismic' : 'natural_hazard',
    title: row.title,
    locationName: row.locationLabel,
    lat: row.latitude,
    lng: row.longitude,
    magnitudeOrSeverity: row.sourceKey === 'usgs-earthquakes' ? row.magnitude ?? 0 : 0,
    severityLabel: row.severityLabel,
    publishedAtIso: row.occurredAt,
    occurredAtIso: row.occurredAt,
    observedAtIso: row.observedAt,
    url: row.sourceUrl,
  }));

  const mergedSignals = [...liveSignals, ...cachedSignals];
  const radians = (value: number) => value * Math.PI / 180;
  const mergedDistanceKm = (a: GlobalSensedSignal, b: GlobalSensedSignal) => {
    const dLat = radians(b.lat - a.lat);
    const dLng = radians(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2
      + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  };
  const signals = mergedSignals.filter((signal) => {
    if (signal.source !== 'EMSC_Seismic') return true;
    const isCachedUspsDuplicate = mergedSignals.some((candidate) => {
      if (candidate.source !== 'USGS_Seismic') return false;
      const aTime = Date.parse(candidate.occurredAtIso || candidate.publishedAtIso);
      const bTime = Date.parse(signal.occurredAtIso || signal.publishedAtIso);
      return Number.isFinite(aTime) && Number.isFinite(bTime)
        && Math.abs(aTime - bTime) <= 15 * 60 * 1000
        && Math.abs(candidate.magnitudeOrSeverity - signal.magnitudeOrSeverity) <= 0.5
        && mergedDistanceKm(candidate, signal) <= 100;
    });
    if (isCachedUspsDuplicate) {
      emscMatchedCount += 1;
      emscUniqueCount = Math.max(0, emscUniqueCount - 1);
      return false;
    }
    return true;
  });
  const rankedSignals = rankDisasterSignals(signals, sourceClockMs);



  const usgsServed = usgsAvailable || cachedUsgsCount > 0;
  const eonetServed = eonetAvailable || cachedEonetCount > 0;
  const gdacsServed = gdacsAvailable || cachedGdacsCount > 0;
  const liveSourceCount = [usgsAvailable, eonetAvailable, gdacsAvailable].filter(Boolean).length;
  const servedSourceCount = [usgsServed, eonetServed, gdacsServed].filter(Boolean).length;
  const status = liveSourceCount === 3
    ? 'ok'
    : servedSourceCount > 0
      ? 'partial'
      : 'unavailable';
  const dataMode = cachedSignals.length === 0
    ? (liveSourceCount > 0 ? 'live' : 'unavailable')
    : (liveSignals.length > 0 ? 'mixed' : 'cached');
  const oldestCacheObservation = fallbackRows
    .map((row) => Date.parse(row.observedAt))
    .filter(Number.isFinite)
    .sort((a, b) => a - b)[0];
  const cacheNote = cachedSignals.length > 0
    ? ` Upstream feeds unavailable for part of this response; ${cachedUsgsCount} cached USGS, ${cachedEonetCount} cached NASA EONET and ${cachedGdacsCount} cached GDACS records are shown from prior observations. The oldest cached observation is ${new Date(oldestCacheObservation!).toISOString()}; cached data is not live telemetry.`
    : '';

  const responseStatus = status === 'unavailable' ? 503 : 200;
  const cacheHeaders: Record<string, string> = responseStatus === 200
    ? {
        'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=120',
        'Vercel-CDN-Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120',
      }
    : { 'Cache-Control': 'no-store' };

  return NextResponse.json({
    status,
    dataMode,
    sourceStatus: {
      usgs: usgsAvailable ? 'ok' : cachedUsgsCount > 0 ? 'cached' : 'unavailable',
      nasaEonet: eonetAvailable ? 'ok' : cachedEonetCount > 0 ? 'cached' : 'unavailable',
      gdacs: gdacsAvailable ? 'ok' : cachedGdacsCount > 0 ? 'cached' : 'unavailable',
      emsc: emscAvailable ? 'ok' : 'unavailable',
      noaa: noaaAvailable ? 'ok' : 'unavailable',
    },
    sourceErrors: {
      gdacs: gdacsResult.ok ? null : gdacsResult.reason,
      emsc: emscAvailable ? null : emscResult.ok ? 'invalid_feature_collection' : emscResult.reason,
      noaa: noaaAvailable ? null : noaaResult.ok ? 'invalid_feature_collection' : noaaResult.reason,
    },
    sourceProviders: { gdacs: gdacsResult.provider, emsc: 'EMSC SeismicPortal FDSN GeoJSON', noaa: 'NOAA National Weather Service api.weather.gov active alerts' },
    fetchedAtUtc: observedAt,
    sensing: {
      ranking: 'significance_plus_recency',
      usgs: { feed: DISASTER_SENSING.usgsFeed, minMagnitude: DISASTER_SENSING.usgsMinMagnitude, windowHours: DISASTER_SENSING.usgsWindowHours, maxRecords: DISASTER_SENSING.usgsMaxRecords },
      emsc: { minMagnitude: DISASTER_SENSING.emscMinMagnitude, windowHours: DISASTER_SENSING.emscWindowHours, maxRecords: DISASTER_SENSING.emscMaxRecords },
      gdacs: { maxRecords: DISASTER_SENSING.gdacsMaxRecords, ranking: 'alert_level_then_occurrence_time' },
      eonet: { maxRecords: DISASTER_SENSING.eonetMaxRecords, ranking: 'category_round_robin_by_recency' },
      noaa: { maxRecords: DISASTER_SENSING.noaaMaxRecords, severities: ['Extreme', 'Severe', 'Moderate'], geometryOnly: true, coverage: 'US and territories' },
      prominentMagnitude: DISASTER_SENSING.prominentMagnitude,
    },
    cache: {
      used: cachedSignals.length > 0,
      maxAgeMinutes: CACHE_MAX_AGE_MS / 60_000,
      oldestObservedAtUtc: oldestCacheObservation ? new Date(oldestCacheObservation).toISOString() : null,
    },
    persistence: { usgs: persistence[0], nasaEonet: persistence[1], gdacs: cachedGdacsCount > 0 ? 'cached_from_hazard_refresh' : 'live_only_not_persisted', noaa: 'live_only_not_persisted' },
    coverage: 'partial',
    coverageNote:
      'Live map observations come from source-attributed USGS (M4.5+ past week), EMSC (M4.0+ past 72h), NASA EONET, current GDACS GeoJSON point feeds and NOAA National Weather Service active Moderate-or-higher alerts (US and territories; pin is the provider alert-area centroid, alerts not pinned (no provider geometry, expired, or beyond the bounded cap) are counted in noaaUnpinnedCount, never placed at a guessed point), ranked by significance plus recency so prominent disasters are not buried by newer minor events or stale episodes. EMSC is an auxiliary seismic catalogue; likely matches to USGS are suppressed using bounded time, magnitude and distance checks, not counted as separate incidents. EMSC is not treated as independent corroboration. GDELT and publisher RSS remain in the news/evidence layer and are not assigned guessed coordinates. Unavailable sources are shown explicitly; records without valid coordinates or timestamps are omitted.' + cacheNote,
    sources: {
      usgsCount: usgsCount + cachedUsgsCount,
      eonetCount: eonetCount + cachedEonetCount,
      gdacsCount: gdacsCount + cachedGdacsCount,
      gdacsMatchedCount,
      emscCount,
      emscUniqueCount,
      emscMatchedCount,
      noaaCount,
      noaaUnpinnedCount,
      cachedUsgsCount,
      cachedEonetCount,
      cachedGdacsCount,
      osintCount: 0,
    },
    signals: rankedSignals,
  }, { status: responseStatus, headers: cacheHeaders });
}
