import { NextResponse } from 'next/server';
import { getSupabaseServerHeaders, getSupabaseServerKey, getSupabaseServerKeyKind, getSupabaseServerUrl } from '@/lib/supabase-server-headers.mjs';
import { enrichGlobalSignal } from '@/lib/world-monitor-engine';
import { fetchBoundedJson, fetchBoundedJsonWithRetry, fetchBoundedTextWithRetry } from '@/lib/global-sense-fetch.mjs';
import { fetchCachedHazards } from '@/lib/global-sense-cache.mjs';
import { createStaleIfErrorCache, deriveGlobalSenseStatus, REGIONAL_STALE_CACHE_MAX_AGE_MS } from '@/lib/global-sense-status.mjs';
import { GlobalSensedSignal } from '@/lib/types';
import {
  DISASTER_SENSING,
  rankDisasterSignals,
  normalizeUsgsFeatures,
  normalizeEmscFeatures,
  normalizeEonetEvents,
  normalizeGdacsFeatures,
  normalizeNoaaAlerts,
  normalizeGeonetFeatures,
  normalizeIngvFeatures,
  normalizeBmkgEvents,
  normalizeJmaEntries,
  normalizeAfadEvents,
  normalizeGaFeatures,
  normalizeImoFeatures,
  normalizeNoaText,
  matchSeismicIncident,
  toUsgsHazardPersistenceRows,
  toEonetHazardPersistenceRows,
} from '@/lib/global-sense-normalization.mjs';

const CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const PERSIST_GATE_MS = 15 * 60 * 1000;
const lastPersistAttemptAt = new Map<string, number>();
const GDACS_APP_FEED_URL = 'https://www.gdacs.org/contentdata/xml/gdacs_app_feed.json';
// Phase 28a: last-success in-memory stale-if-error for the regional
// catalogues (GeoNet..NOA). Bounded to <=6h, labelled 'cached' with its
// capture time/age, never persisted and never invented: a cold instance
// with no prior success still reports the source unavailable/partial.
const regionalStaleCache = createStaleIfErrorCache({ maxAgeMs: REGIONAL_STALE_CACHE_MAX_AGE_MS });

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
// 15s (was 10s): the slowest bounded path is now a 5s attempt + 300ms
// backoff + one 5s retry (NOA/NOAA, phase 27a), then the bounded cache
// read / persistence gate. A 10s ceiling could kill the whole partial
// response instead of returning it with explicit sourceErrors. Other
// routes already run at 15-30s within the free tier.
export const maxDuration = 15;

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
  const ingvParams = new URLSearchParams({
    format: 'geojson',
    // INGV FDSN rejects fractional seconds / zone suffix (HTTP 400, verified live).
    starttime: new Date(sourceClockMs - DISASTER_SENSING.ingvWindowHours * 60 * 60 * 1000).toISOString().slice(0, 19),
    minmagnitude: String(DISASTER_SENSING.ingvMinMagnitude),
    limit: '30',
    orderby: 'time',
  });
  const ingvUrl = 'https://webservices.ingv.it/fdsnws/event/1/query?' + ingvParams.toString();
  const afadParams = new URLSearchParams({
    start: new Date(sourceClockMs - DISASTER_SENSING.afadWindowHours * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' '),
    end: new Date(sourceClockMs).toISOString().slice(0, 19).replace('T', ' '),
    minmag: String(DISASTER_SENSING.afadMinMagnitude),
    orderby: 'timedesc',
    limit: '30',
  });
  const afadUrl = 'https://deprem.afad.gov.tr/apiv2/event/filter?' + afadParams.toString();
  const gaParams = new URLSearchParams({
    service: 'WFS',
    version: '1.0.0',
    request: 'GetFeature',
    typeName: 'earthquakes:earthquakes',
    outputFormat: 'application/json',
    maxFeatures: '30',
    sortBy: 'origin_time D',
    CQL_FILTER: "origin_time >= '" + new Date(sourceClockMs - DISASTER_SENSING.gaWindowHours * 60 * 60 * 1000).toISOString() + "' AND preferred_magnitude >= " + DISASTER_SENSING.gaMinMagnitude,
  });
  const gaUrl = 'https://earthquakes.ga.gov.au/geoserver/earthquakes/wfs?' + gaParams.toString();
  // IMO Iceland: no limit parameter exists; bound by start_time + size_min
  // and the bounded fetch byte cap. CC BY 4.0, attribution in sourceProviders.
  const imoParams = new URLSearchParams({
    size_min: String(DISASTER_SENSING.imoMinMagnitude),
    start_time: new Date(sourceClockMs - DISASTER_SENSING.imoWindowHours * 60 * 60 * 1000).toISOString(),
  });
  const imoUrl = 'https://api.vedur.is/quakes/events?' + imoParams.toString();
  // NOA Greece FDSN: format=text only (geojson rejected HTTP 400, verified
  // live 2027-01-01); origin times are UTC, cross-checked against EMSC.
  const noaParams = new URLSearchParams({
    format: 'text',
    starttime: new Date(sourceClockMs - DISASTER_SENSING.noaWindowHours * 60 * 60 * 1000).toISOString().slice(0, 19),
    minmagnitude: String(DISASTER_SENSING.noaMinMagnitude),
    orderby: 'time',
    limit: '30',
  });
  const noaUrl = 'https://eida.gein.noa.gr/fdsnws/event/1/query?' + noaParams.toString();
  const [usgsResult, eonetResult, gdacsResult, emscResult, noaaResult, geonetResult, ingvResult, bmkgResult, jmaResult, afadResult, gaResult, imoResult, noaResult] = await Promise.all([
    // Phase 27a: USGS/EONET were the only core feeds on a single 2.5s
    // attempt with no retry, so one transient stall marked a healthy
    // official source unavailable for a whole cycle (failures moved
    // between surfaces while the sources themselves were live). They now
    // get the same one bounded retry as the auxiliary catalogues, at
    // 3.5s per attempt. Retry never fires on HTTP 429 (rate limit).
    fetchBoundedJsonWithRetry(
      'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/' + DISASTER_SENSING.usgsFeed + '.geojson',
      { timeoutMs: 3500, maxResponseBytes: 1000000 },
    ),
    fetchBoundedJsonWithRetry(
      'https://eonet.gsfc.nasa.gov/api/v3/events?limit=50&status=open',
      { timeoutMs: 3500, maxResponseBytes: 2000000 },
    ),
    fetchGdacsFeed(),
    fetchBoundedJsonWithRetry(emscUrl, { timeoutMs: 2500, maxResponseBytes: 1000000 }),
    // NOAA active alerts measured up to ~3.36s live, at the old 3.5s
    // ceiling; NOA FDSN text measured 1.14-1.90s with stalls past it.
    // Both get 5s per attempt with the same single 300ms-backoff retry.
    fetchBoundedJsonWithRetry(noaaUrl, { timeoutMs: 5000, maxResponseBytes: 3000000 }),
    // Regional official catalogues: free, no key, each failure-isolated
    // and live-only (never persisted, so no duplicate Supabase storage).
    fetchBoundedJsonWithRetry('https://api.geonet.org.nz/quake?MMI=3', { timeoutMs: 2500, maxResponseBytes: 1000000 }),
    fetchBoundedJsonWithRetry(ingvUrl, { timeoutMs: 2500, maxResponseBytes: 1000000 }),
    fetchBoundedJsonWithRetry('https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json', { timeoutMs: 2500, maxResponseBytes: 500000 }),
    fetchBoundedJsonWithRetry('https://www.jma.go.jp/bosai/quake/data/list.json', { timeoutMs: 3500, maxResponseBytes: 1000000 }),
    fetchBoundedJsonWithRetry(afadUrl, { timeoutMs: 3500, maxResponseBytes: 500000 }),
    fetchBoundedJsonWithRetry(gaUrl, { timeoutMs: 3500, maxResponseBytes: 1000000 }),
    fetchBoundedJsonWithRetry(imoUrl, { timeoutMs: 3500, maxResponseBytes: 1000000 }),
    fetchBoundedTextWithRetry(noaUrl, { timeoutMs: 5000, maxResponseBytes: 500000 }),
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
    for (const event of emscFeatures) {
      if (matchSeismicIncident(event, liveSignals)) {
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

  // Regional official seismic catalogues (GeoNet NZ, INGV Italy, BMKG
  // Indonesia, JMA Japan, AFAD Türkiye). Auxiliary like EMSC: records matching an
  // already-sensed incident (USGS first, then earlier catalogues) are
  // suppressed instead of double-pinned, provider magnitude estimates are
  // labelled with their source, and a failure here never degrades the
  // core USGS/EONET/GDACS status.
  const regionalCatalogues = [
    {
      key: 'geonet', source: 'GeoNet_Seismic' as const, label: 'GeoNet',
      available: geonetResult.ok && geonetResult.data && typeof geonetResult.data === 'object'
        && Array.isArray((geonetResult.data as { features?: unknown }).features),
      features: geonetResult.ok && geonetResult.data && typeof geonetResult.data === 'object'
        && Array.isArray((geonetResult.data as { features?: unknown }).features)
        ? normalizeGeonetFeatures((geonetResult.data as { features: unknown[] }).features, sourceClockMs)
        : [],
      error: geonetResult.ok ? 'invalid_feature_collection' : geonetResult.reason,
    },
    {
      key: 'ingv', source: 'INGV_Seismic' as const, label: 'INGV',
      available: ingvResult.ok && ingvResult.data && typeof ingvResult.data === 'object'
        && Array.isArray((ingvResult.data as { features?: unknown }).features),
      features: ingvResult.ok && ingvResult.data && typeof ingvResult.data === 'object'
        && Array.isArray((ingvResult.data as { features?: unknown }).features)
        ? normalizeIngvFeatures((ingvResult.data as { features: unknown[] }).features, sourceClockMs)
        : [],
      error: ingvResult.ok ? 'invalid_feature_collection' : ingvResult.reason,
    },
    {
      key: 'bmkg', source: 'BMKG_Seismic' as const, label: 'BMKG',
      available: bmkgResult.ok && bmkgResult.data && typeof bmkgResult.data === 'object'
        && Array.isArray((bmkgResult.data as { Infogempa?: { gempa?: unknown } }).Infogempa?.gempa),
      features: bmkgResult.ok && bmkgResult.data && typeof bmkgResult.data === 'object'
        && Array.isArray((bmkgResult.data as { Infogempa?: { gempa?: unknown } }).Infogempa?.gempa)
        ? normalizeBmkgEvents((bmkgResult.data as { Infogempa: { gempa: unknown[] } }).Infogempa.gempa, sourceClockMs)
        : [],
      error: bmkgResult.ok ? 'invalid_event_list' : bmkgResult.reason,
    },
    {
      key: 'jma', source: 'JMA_Seismic' as const, label: 'JMA',
      available: jmaResult.ok && Array.isArray(jmaResult.data),
      features: jmaResult.ok && Array.isArray(jmaResult.data)
        ? normalizeJmaEntries(jmaResult.data as unknown[], sourceClockMs)
        : [],
      error: jmaResult.ok ? 'invalid_event_list' : jmaResult.reason,
    },
    {
      key: 'afad', source: 'AFAD_Seismic' as const, label: 'AFAD',
      available: afadResult.ok && Array.isArray(afadResult.data),
      features: afadResult.ok && Array.isArray(afadResult.data)
        ? normalizeAfadEvents(afadResult.data as unknown[], sourceClockMs)
        : [],
      error: afadResult.ok ? 'invalid_event_list' : afadResult.reason,
    },
    {
      key: 'ga', source: 'GA_Seismic' as const, label: 'Geoscience Australia',
      available: gaResult.ok && gaResult.data && typeof gaResult.data === 'object'
        && Array.isArray((gaResult.data as { features?: unknown }).features),
      features: gaResult.ok && gaResult.data && typeof gaResult.data === 'object'
        && Array.isArray((gaResult.data as { features?: unknown }).features)
        ? normalizeGaFeatures((gaResult.data as { features: unknown[] }).features, sourceClockMs)
        : [],
      error: gaResult.ok ? 'invalid_feature_collection' : gaResult.reason,
    },
    {
      key: 'imo', source: 'IMO_Seismic' as const, label: 'IMO Iceland',
      available: imoResult.ok && imoResult.data && typeof imoResult.data === 'object'
        && Array.isArray((imoResult.data as { features?: unknown }).features),
      features: imoResult.ok && imoResult.data && typeof imoResult.data === 'object'
        && Array.isArray((imoResult.data as { features?: unknown }).features)
        ? normalizeImoFeatures((imoResult.data as { features: unknown[] }).features, sourceClockMs)
        : [],
      error: imoResult.ok ? 'invalid_feature_collection' : imoResult.reason,
    },
    {
      key: 'noa', source: 'NOA_Seismic' as const, label: 'NOA Greece',
      // An empty 2xx body is FDSN "no data": a truthful zero, not an outage.
      available: noaResult.ok && typeof noaResult.data === 'string'
        && (noaResult.data.startsWith('#') || noaResult.data.trim() === ''),
      features: noaResult.ok && typeof noaResult.data === 'string'
        ? normalizeNoaText(noaResult.data, sourceClockMs)
        : [],
      error: noaResult.ok ? 'invalid_event_text' : noaResult.reason,
    },
  ];
  const regionalStats: Record<string, { count: number; uniqueCount: number; matchedCount: number; available: boolean; cached: boolean; cachedAtUtc: string | null; cacheAgeMs: number | null; error: string | null }> = {};
  for (const catalogue of regionalCatalogues) {
    const stats = { count: catalogue.features.length, uniqueCount: 0, matchedCount: 0, available: Boolean(catalogue.available), cached: false, cachedAtUtc: null as string | null, cacheAgeMs: null as number | null, error: catalogue.available ? null : catalogue.error };
    regionalStats[catalogue.key] = stats;
    let effectiveFeatures = catalogue.features;
    let observedAtIso = new Date(sourceClockMs).toISOString();
    if (catalogue.available) {
      // Retain only this last successful response (including a truthful
      // empty one) for the bounded stale-if-error path below.
      regionalStaleCache.remember(catalogue.key, catalogue.features, sourceClockMs);
    } else {
      const stale = regionalStaleCache.recall(catalogue.key, sourceClockMs);
      if (!stale) continue;
      // Serve the last successful records explicitly as cached: original
      // capture time as observedAt, 'cached' in the severity label, the
      // live error retained in sourceErrors, and the same dedupe below.
      stats.cached = true;
      stats.cachedAtUtc = new Date(stale.storedAtMs).toISOString();
      stats.cacheAgeMs = stale.ageMs;
      stats.count = stale.records.length;
      effectiveFeatures = stale.records;
      observedAtIso = stats.cachedAtUtc;
    }
    for (const event of effectiveFeatures) {
      if (matchSeismicIncident(event, liveSignals)) {
        stats.matchedCount += 1;
        continue;
      }
      liveSignals.push(enrichGlobalSignal({
        id: `${catalogue.key}-${event.id}`,
        source: catalogue.source,
        category: 'seismic',
        title: event.title,
        locationName: event.place,
        lat: event.lat,
        lng: event.lng,
        magnitudeOrSeverity: event.magnitude,
        severityLabel: `M${event.magnitude.toFixed(1)} · ${catalogue.label}${stats.cached ? ' · cached' : ''}`,
        publishedAtIso: event.observedAt,
        occurredAtIso: event.observedAt,
        observedAtIso,
        url: event.url,
      }));
      stats.uniqueCount += 1;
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
  // This is the stale-if-error path for USGS/EONET/GDACS (verified phase
  // 27a): on live failure the last persisted rows (<=6h old) are served
  // labelled 'cached' with their original observedAt and an explicit
  // cacheNote, never as live telemetry. It only reads rows the existing
  // gated persistence already wrote — no extra Supabase storage.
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
  const auxiliarySeismicSources = new Set(['EMSC_Seismic', 'GeoNet_Seismic', 'INGV_Seismic', 'BMKG_Seismic', 'JMA_Seismic', 'AFAD_Seismic', 'GA_Seismic', 'IMO_Seismic', 'NOA_Seismic']);
  const signals = mergedSignals.filter((signal) => {
    if (!auxiliarySeismicSources.has(signal.source)) return true;
    const isCachedUspsDuplicate = mergedSignals.some((candidate) => {
      if (candidate.source !== 'USGS_Seismic') return false;
      return matchSeismicIncident(
        { magnitude: signal.magnitudeOrSeverity, lat: signal.lat, lng: signal.lng, observedAt: signal.occurredAtIso || signal.publishedAtIso },
        [candidate],
      );
    });
    if (isCachedUspsDuplicate) {
      if (signal.source === 'EMSC_Seismic') {
        emscMatchedCount += 1;
        emscUniqueCount = Math.max(0, emscUniqueCount - 1);
      } else {
        const stats = regionalStats[signal.source.replace('_Seismic', '').toLowerCase()];
        if (stats) {
          stats.matchedCount += 1;
          stats.uniqueCount = Math.max(0, stats.uniqueCount - 1);
        }
      }
      return false;
    }
    return true;
  });
  const rankedSignals = rankDisasterSignals(signals, sourceClockMs);



  // Phase 28a: the aggregate status/dataMode consider all thirteen
  // reported sources, not only the three core feeds. Previously a
  // response with NOA (or any regional catalogue) unavailable still
  // reported status 'ok' / dataMode 'live' (observed live 2027-01-01,
  // 12/13 ok). Now any cached/unavailable source yields 'partial' with
  // dataMode 'mixed' (or 'cached' when nothing served is live).
  const sourceStatus = {
    usgs: usgsAvailable ? 'ok' : cachedUsgsCount > 0 ? 'cached' : 'unavailable',
    nasaEonet: eonetAvailable ? 'ok' : cachedEonetCount > 0 ? 'cached' : 'unavailable',
    gdacs: gdacsAvailable ? 'ok' : cachedGdacsCount > 0 ? 'cached' : 'unavailable',
    emsc: emscAvailable ? 'ok' : 'unavailable',
    noaa: noaaAvailable ? 'ok' : 'unavailable',
    geonet: regionalStats.geonet.available ? 'ok' : regionalStats.geonet.cached ? 'cached' : 'unavailable',
    ingv: regionalStats.ingv.available ? 'ok' : regionalStats.ingv.cached ? 'cached' : 'unavailable',
    bmkg: regionalStats.bmkg.available ? 'ok' : regionalStats.bmkg.cached ? 'cached' : 'unavailable',
    jma: regionalStats.jma.available ? 'ok' : regionalStats.jma.cached ? 'cached' : 'unavailable',
    afad: regionalStats.afad.available ? 'ok' : regionalStats.afad.cached ? 'cached' : 'unavailable',
    ga: regionalStats.ga.available ? 'ok' : regionalStats.ga.cached ? 'cached' : 'unavailable',
    imo: regionalStats.imo.available ? 'ok' : regionalStats.imo.cached ? 'cached' : 'unavailable',
    noa: regionalStats.noa.available ? 'ok' : regionalStats.noa.cached ? 'cached' : 'unavailable',
  };
  const aggregate = deriveGlobalSenseStatus(sourceStatus);
  const status = aggregate.status;
  const dataMode = aggregate.dataMode;
  const regionalCachedKeys = Object.keys(regionalStats).filter((key) => regionalStats[key].cached);
  const oldestCacheObservation = [
    ...fallbackRows.map((row) => Date.parse(row.observedAt)),
    ...regionalCachedKeys.map((key) => Date.parse(regionalStats[key].cachedAtUtc ?? '')),
  ]
    .filter(Number.isFinite)
    .sort((a, b) => a - b)[0];
  const coreCacheNote = cachedSignals.length > 0
    ? ` Upstream feeds unavailable for part of this response; ${cachedUsgsCount} cached USGS, ${cachedEonetCount} cached NASA EONET and ${cachedGdacsCount} cached GDACS records are shown from prior observations.`
    : '';
  const regionalCacheNote = regionalCachedKeys.length > 0
    ? ` Regional catalogue(s) ${regionalCachedKeys.map((key) => `${key} (captured ${regionalStats[key].cachedAtUtc}, age ${Math.round((regionalStats[key].cacheAgeMs ?? 0) / 60000)} min, in-memory stale-if-error capped at 6h)`).join(', ')} are shown from the last successful observation because the live feed failed; the live error is retained in sourceErrors.`
    : '';
  const cacheNote = coreCacheNote || regionalCacheNote
    ? `${coreCacheNote}${regionalCacheNote} The oldest cached observation is ${new Date(oldestCacheObservation!).toISOString()}; cached data is not live telemetry.`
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
    sourceStatus,
    sourceErrors: {
      gdacs: gdacsResult.ok ? null : gdacsResult.reason,
      // Phase 27a: core-feed failures were previously invisible here (only
      // auxiliary sources reported a reason), so a USGS/EONET outage could
      // not be told apart from a timeout vs an HTTP error vs bad payload.
      usgs: usgsAvailable ? null : usgsResult.ok ? 'invalid_feature_collection' : usgsResult.reason,
      nasaEonet: eonetAvailable ? null : eonetResult.ok ? 'invalid_event_list' : eonetResult.reason,
      emsc: emscAvailable ? null : emscResult.ok ? 'invalid_feature_collection' : emscResult.reason,
      noaa: noaaAvailable ? null : noaaResult.ok ? 'invalid_feature_collection' : noaaResult.reason,
      geonet: regionalStats.geonet.error,
      ingv: regionalStats.ingv.error,
      bmkg: regionalStats.bmkg.error,
      jma: regionalStats.jma.error,
      afad: regionalStats.afad.error,
      ga: regionalStats.ga.error,
      imo: regionalStats.imo.error,
      noa: regionalStats.noa.error,
    },
    sourceProviders: { gdacs: gdacsResult.provider, emsc: 'EMSC SeismicPortal FDSN GeoJSON', noaa: 'NOAA National Weather Service api.weather.gov active alerts', geonet: 'GeoNet (GNS Science, New Zealand) api.geonet.org.nz quake GeoJSON', ingv: 'INGV (Italy) FDSN event GeoJSON', bmkg: 'BMKG (Indonesia) public M5+ list', jma: 'JMA (Japan Meteorological Agency) public quake list', afad: 'AFAD (Türkiye Disaster and Emergency Management Presidency) public event filter', ga: 'Geoscience Australia earthquake catalogue WFS GeoJSON', imo: 'IMO Icelandic Meteorological Office (Veðurstofa Íslands) api.vedur.is quake events, CC BY 4.0, downloaded ' + observedAt, noa: 'NOA National Observatory of Athens (Institute of Geodynamics) eida.gein.noa.gr FDSN event text' },
    fetchedAtUtc: observedAt,
    sensing: {
      ranking: 'significance_plus_recency',
      usgs: { feed: DISASTER_SENSING.usgsFeed, minMagnitude: DISASTER_SENSING.usgsMinMagnitude, windowHours: DISASTER_SENSING.usgsWindowHours, maxRecords: DISASTER_SENSING.usgsMaxRecords },
      emsc: { minMagnitude: DISASTER_SENSING.emscMinMagnitude, windowHours: DISASTER_SENSING.emscWindowHours, maxRecords: DISASTER_SENSING.emscMaxRecords },
      gdacs: { maxRecords: DISASTER_SENSING.gdacsMaxRecords, ranking: 'alert_level_then_occurrence_time' },
      eonet: { maxRecords: DISASTER_SENSING.eonetMaxRecords, ranking: 'category_round_robin_by_recency' },
      noaa: { maxRecords: DISASTER_SENSING.noaaMaxRecords, severities: ['Extreme', 'Severe', 'Moderate'], geometryOnly: true, coverage: 'US and territories' },
      geonet: { minMagnitude: DISASTER_SENSING.geonetMinMagnitude, windowHours: DISASTER_SENSING.geonetWindowHours, maxRecords: DISASTER_SENSING.geonetMaxRecords, coverage: 'New Zealand; provider MMI>=3 feed is bounded, so older regional events can fall out' },
      ingv: { minMagnitude: DISASTER_SENSING.ingvMinMagnitude, windowHours: DISASTER_SENSING.ingvWindowHours, maxRecords: DISASTER_SENSING.ingvMaxRecords, coverage: 'Italy region plus large global events catalogued by INGV' },
      bmkg: { minMagnitude: DISASTER_SENSING.bmkgMinMagnitude, windowHours: DISASTER_SENSING.bmkgWindowHours, maxRecords: DISASTER_SENSING.bmkgMaxRecords, coverage: 'Indonesia M5+ list; BMKG magnitude estimates can differ from USGS' },
      jma: { minMagnitude: DISASTER_SENSING.jmaMinMagnitude, windowHours: DISASTER_SENSING.jmaWindowHours, maxRecords: DISASTER_SENSING.jmaMaxRecords, coverage: 'Japan' },
      afad: { minMagnitude: DISASTER_SENSING.afadMinMagnitude, windowHours: DISASTER_SENSING.afadWindowHours, maxRecords: DISASTER_SENSING.afadMaxRecords, coverage: 'Türkiye and surrounding region; origin times are provider UTC' },
      ga: { minMagnitude: DISASTER_SENSING.gaMinMagnitude, windowHours: DISASTER_SENSING.gaWindowHours, maxRecords: DISASTER_SENSING.gaMaxRecords, coverage: 'Australia and Pacific/global events located by Geoscience Australia; origin_time UTC (epicentral_time is local and unused)' },
      imo: { minMagnitude: DISASTER_SENSING.imoMinMagnitude, windowHours: DISASTER_SENSING.imoWindowHours, maxRecords: DISASTER_SENSING.imoMaxRecords, coverage: 'Iceland; automatic evaluations are preliminary; M4+ is infrequent so zero records most cycles is truthful' },
      noa: { minMagnitude: DISASTER_SENSING.noaMinMagnitude, windowHours: DISASTER_SENSING.noaWindowHours, maxRecords: DISASTER_SENSING.noaMaxRecords, coverage: 'Greece and Aegean Sea; FDSN text origin times are UTC' },
      prominentMagnitude: DISASTER_SENSING.prominentMagnitude,
    },
    cache: {
      used: cachedSignals.length > 0 || regionalCachedKeys.length > 0,
      maxAgeMinutes: CACHE_MAX_AGE_MS / 60_000,
      oldestObservedAtUtc: oldestCacheObservation ? new Date(oldestCacheObservation).toISOString() : null,
      // Phase 28a: per-regional-source stale-if-error disclosure. Null
      // means that source was not served from the in-memory cache.
      regionalStaleIfError: Object.fromEntries(
        Object.entries(regionalStats).map(([key, stats]) => [
          key,
          stats.cached
            ? { cachedAtUtc: stats.cachedAtUtc, ageMinutes: Math.round((stats.cacheAgeMs ?? 0) / 60000), maxAgeMinutes: REGIONAL_STALE_CACHE_MAX_AGE_MS / 60_000, recordCount: stats.count }
            : null,
        ]),
      ),
    },
    sourceCountsSummary: {
      ok: aggregate.okCount,
      cached: aggregate.cachedCount,
      unavailable: aggregate.unavailableCount,
      total: aggregate.totalCount,
    },
    persistence: { usgs: persistence[0], nasaEonet: persistence[1], gdacs: cachedGdacsCount > 0 ? 'cached_from_hazard_refresh' : 'live_only_not_persisted', noaa: 'live_only_not_persisted', emsc: 'live_only_not_persisted', geonet: 'live_only_not_persisted', ingv: 'live_only_not_persisted', bmkg: 'live_only_not_persisted', jma: 'live_only_not_persisted', afad: 'live_only_not_persisted', ga: 'live_only_not_persisted', imo: 'live_only_not_persisted', noa: 'live_only_not_persisted' },
    coverage: 'partial',
    coverageNote:
      'Live map observations come from source-attributed USGS (M4.5+ past week), EMSC (M4.0+ past 72h), NASA EONET, current GDACS GeoJSON point feeds and NOAA National Weather Service active Moderate-or-higher alerts (US and territories; pin is the provider alert-area centroid, alerts not pinned (no provider geometry, expired, or beyond the bounded cap) are counted in noaaUnpinnedCount, never placed at a guessed point), ranked by significance plus recency so prominent disasters are not buried by newer minor events or stale episodes. EMSC and the regional official catalogues GeoNet (New Zealand, M4.0+ within a provider-bounded MMI>=3 feed), INGV (Italy, M4.0+ past 72h), BMKG (Indonesia M5+ list; its magnitude estimates can differ from USGS), JMA (Japan, M4.0+ past 72h), AFAD (Türkiye, M4.0+ past 72h), Geoscience Australia (Australia/Pacific, M4.0+ past 72h) IMO (Iceland, M4.0+ past 72h, CC BY 4.0, automatic evaluations preliminary) and NOA (Greece/Aegean, M4.0+ past 72h) are auxiliary seismic catalogues; likely matches to an already-sensed incident are suppressed using bounded time, magnitude and distance checks, not counted as separate incidents, and none is treated as independent corroboration or persisted to storage. GDELT and publisher RSS remain in the news/evidence layer and are not assigned guessed coordinates. Unavailable sources are shown explicitly; records without valid coordinates or timestamps are omitted.' + cacheNote,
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
      geonetCount: regionalStats.geonet.count,
      geonetUniqueCount: regionalStats.geonet.uniqueCount,
      geonetMatchedCount: regionalStats.geonet.matchedCount,
      ingvCount: regionalStats.ingv.count,
      ingvUniqueCount: regionalStats.ingv.uniqueCount,
      ingvMatchedCount: regionalStats.ingv.matchedCount,
      bmkgCount: regionalStats.bmkg.count,
      bmkgUniqueCount: regionalStats.bmkg.uniqueCount,
      bmkgMatchedCount: regionalStats.bmkg.matchedCount,
      jmaCount: regionalStats.jma.count,
      jmaUniqueCount: regionalStats.jma.uniqueCount,
      jmaMatchedCount: regionalStats.jma.matchedCount,
      afadCount: regionalStats.afad.count,
      afadUniqueCount: regionalStats.afad.uniqueCount,
      afadMatchedCount: regionalStats.afad.matchedCount,
      gaCount: regionalStats.ga.count,
      gaUniqueCount: regionalStats.ga.uniqueCount,
      gaMatchedCount: regionalStats.ga.matchedCount,
      imoCount: regionalStats.imo.count,
      imoUniqueCount: regionalStats.imo.uniqueCount,
      imoMatchedCount: regionalStats.imo.matchedCount,
      noaCount: regionalStats.noa.count,
      noaUniqueCount: regionalStats.noa.uniqueCount,
      noaMatchedCount: regionalStats.noa.matchedCount,
      cachedUsgsCount,
      cachedEonetCount,
      cachedGdacsCount,
      cachedRegionalCount: regionalCachedKeys.reduce((sum, key) => sum + regionalStats[key].uniqueCount, 0),
      osintCount: 0,
    },
    signals: rankedSignals,
  }, { status: responseStatus, headers: cacheHeaders });
}
