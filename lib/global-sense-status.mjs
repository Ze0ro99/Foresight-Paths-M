// Phase 28a: honest aggregate status + bounded in-memory stale-if-error
// for the thirteen official global-sense sources.
//
// Before this module the route derived its top-level status/dataMode from
// only the three core feeds (USGS/NASA EONET/GDACS), so a response with
// twelve live sources and one unavailable regional catalogue (observed
// live 2027-01-01: NOA timeout after retry) still reported
// status='ok' / dataMode='live'. The aggregate now considers every
// reported source: 'ok'/'live' is reserved for all thirteen live, any
// cached or unavailable source makes the response 'partial' with
// dataMode 'mixed' (or 'cached' when nothing served is live), and a
// response serving nothing is 'unavailable'.

export const GLOBAL_SENSE_SOURCE_KEYS = [
  'usgs',
  'nasaEonet',
  'gdacs',
  'emsc',
  'noaa',
  'geonet',
  'ingv',
  'bmkg',
  'jma',
  'afad',
  'ga',
  'imo',
  'noa',
];

// Regional catalogues are live-only and never persisted. The stale-if-error
// fallback below keeps only the last successful normalized records in this
// process's memory, capped at the same 6h ceiling as the persisted core
// cache, so a transient upstream stall degrades to explicitly labelled
// cached data instead of silently dropping a whole region. It adds no
// Supabase storage, no extra upstream requests and no invented records:
// a cold instance (first visitor, no prior success) still reports the
// source unavailable.
export const REGIONAL_STALE_CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000;
export const REGIONAL_STALE_CACHE_MAX_RECORDS = 30;

/**
 * Derive the honest top-level status/dataMode from the per-source status
 * map. Missing or unrecognized per-source values count as unavailable:
 * absence of evidence is never reported as live.
 *
 * @param {Record<string, string> | null | undefined} sourceStatus
 * @returns {{ status: 'ok' | 'partial' | 'unavailable',
 *   dataMode: 'live' | 'mixed' | 'cached' | 'unavailable',
 *   okCount: number, cachedCount: number, unavailableCount: number,
 *   totalCount: number }}
 */
export function deriveGlobalSenseStatus(sourceStatus) {
  let okCount = 0;
  let cachedCount = 0;
  let unavailableCount = 0;
  for (const key of GLOBAL_SENSE_SOURCE_KEYS) {
    const value = sourceStatus ? sourceStatus[key] : undefined;
    if (value === 'ok' || value === 'live') okCount += 1;
    else if (value === 'cached') cachedCount += 1;
    else unavailableCount += 1;
  }
  const totalCount = GLOBAL_SENSE_SOURCE_KEYS.length;
  if (okCount === totalCount) {
    return { status: 'ok', dataMode: 'live', okCount, cachedCount, unavailableCount, totalCount };
  }
  if (okCount + cachedCount === 0) {
    return { status: 'unavailable', dataMode: 'unavailable', okCount, cachedCount, unavailableCount, totalCount };
  }
  // Something is served but not everything is live: partial, and the mode
  // is 'mixed' whenever live data is combined with cached/unavailable
  // sources, 'cached' only when everything served is cached.
  return {
    status: 'partial',
    dataMode: okCount > 0 ? 'mixed' : 'cached',
    okCount,
    cachedCount,
    unavailableCount,
    totalCount,
  };
}

/**
 * Bounded in-memory stale-if-error store for regional catalogue records.
 * Only the last successful response per source is retained (a successful
 * empty response is retained too: a truthful zero). Entries older than
 * maxAgeMs are evicted on recall and never served.
 */
export function createStaleIfErrorCache({
  maxAgeMs = REGIONAL_STALE_CACHE_MAX_AGE_MS,
  maxRecordsPerSource = REGIONAL_STALE_CACHE_MAX_RECORDS,
} = {}) {
  const entries = new Map();
  return {
    remember(sourceKey, records, nowMs) {
      if (typeof sourceKey !== 'string' || !sourceKey) return false;
      if (!Array.isArray(records) || !Number.isFinite(nowMs)) return false;
      entries.set(sourceKey, {
        // Copy the array so later caller mutation cannot rewrite history;
        // record objects are treated as immutable downstream.
        records: records.slice(0, Math.max(0, maxRecordsPerSource)),
        storedAtMs: nowMs,
      });
      return true;
    },
    recall(sourceKey, nowMs) {
      const entry = entries.get(sourceKey);
      if (!entry || !Number.isFinite(nowMs)) return null;
      const ageMs = nowMs - entry.storedAtMs;
      if (ageMs < 0 || ageMs > maxAgeMs) {
        entries.delete(sourceKey);
        return null;
      }
      return { records: entry.records.slice(), storedAtMs: entry.storedAtMs, ageMs };
    },
    clear() {
      entries.clear();
    },
    get size() {
      return entries.size;
    },
  };
}
