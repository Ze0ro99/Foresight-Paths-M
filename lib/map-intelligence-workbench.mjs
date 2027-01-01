/**
 * Build a transparent, provenance-preserving snapshot for the map intelligence desk.
 * Counts are observations, never a fabricated global fear/risk score.
 */
export const MAP_SIGNAL_FRESHNESS_BUDGET_MS = 180_000;

// All 13 connected disaster sources plus the OSINT relay. Phase29b fix:
// NOAA and the eight regional seismic catalogues were sensed and mapped,
// but silently dropped here because this allowlist still named only five.
const SOURCE_KEYS = Object.freeze([
  'USGS_Seismic', 'EMSC_Seismic', 'GeoNet_Seismic', 'INGV_Seismic',
  'BMKG_Seismic', 'JMA_Seismic', 'AFAD_Seismic', 'GA_Seismic',
  'IMO_Seismic', 'NOA_Seismic', 'NASA_EONET', 'GDACS', 'NOAA_NWS',
  'OSINT_Relay',
]);
const CATEGORY_KEYS = Object.freeze(['seismic', 'natural_hazard', 'cyber_infra', 'maritime']);
const SOURCE_STATES = new Set(['ok', 'cached', 'unavailable', 'unknown']);
const SOURCE_STATUS_KEYS = Object.freeze({
  USGS_Seismic: 'usgs',
  EMSC_Seismic: 'emsc',
  NASA_EONET: 'nasaEonet',
  GDACS: 'gdacs',
  NOAA_NWS: 'noaa',
  GeoNet_Seismic: 'geonet',
  INGV_Seismic: 'ingv',
  BMKG_Seismic: 'bmkg',
  JMA_Seismic: 'jma',
  AFAD_Seismic: 'afad',
  GA_Seismic: 'ga',
  IMO_Seismic: 'imo',
  NOA_Seismic: 'noa',
  OSINT_Relay: 'osint',
});

function timestampForSignal(signal) {
  return signal.observedAtIso || signal.occurredAtIso || signal.publishedAtIso || null;
}

function validSignal(signal) {
  if (!signal || typeof signal !== 'object' || Array.isArray(signal)) return false;
  if (typeof signal.id !== 'string' || !signal.id.trim()) return false;
  if (typeof signal.title !== 'string' || !signal.title.trim()) return false;
  if (!SOURCE_KEYS.includes(signal.source) || !CATEGORY_KEYS.includes(signal.category)) return false;
  if (!Number.isFinite(signal.lat) || signal.lat < -90 || signal.lat > 90) return false;
  if (!Number.isFinite(signal.lng) || signal.lng < -180 || signal.lng > 180) return false;
  const timestamp = timestampForSignal(signal);
  return typeof timestamp === 'string' && Number.isFinite(Date.parse(timestamp));
}

function validForecast(forecast) {
  return Boolean(
    forecast &&
    typeof forecast === 'object' &&
    !Array.isArray(forecast) &&
    typeof forecast.id === 'string' &&
    forecast.id.trim() &&
    typeof forecast.title === 'string' &&
    forecast.title.trim() &&
    Number.isFinite(forecast.probability) &&
    forecast.probability >= 0 &&
    forecast.probability <= 100
  );
}

/**
 * @param {{
 *   signals?: import('./types').GlobalSensedSignal[],
 *   forecasts?: import('./types').ForecastBranch[],
 *   sourceStatus?: Record<string, string>,
 *   lastSenseUtc?: string | null,
 *   now?: number,
 * }} options
 */
export function buildMapIntelligenceSnapshot({
  signals = [],
  forecasts = [],
  sourceStatus = {},
  lastSenseUtc = null,
  now = Date.now(),
} = {}) {
  const validSignals = (Array.isArray(signals) ? signals : [])
    .filter(validSignal)
    .map((signal) => ({ ...signal, observationTimestamp: timestampForSignal(signal) }))
    .sort((left, right) => Date.parse(right.observationTimestamp) - Date.parse(left.observationTimestamp));

  const validForecasts = (Array.isArray(forecasts) ? forecasts : [])
    .filter(validForecast)
    .slice()
    .sort((left, right) => {
      const leftEta = Number.isFinite(left.etaMinutes) ? left.etaMinutes : Number.POSITIVE_INFINITY;
      const rightEta = Number.isFinite(right.etaMinutes) ? right.etaMinutes : Number.POSITIVE_INFINITY;
      return leftEta - rightEta;
    })
    .map((forecast) => ({
      ...forecast,
      modelWeightPct: Math.round(forecast.probability * 10) / 10,
      complementaryModelWeightPct: Math.round((100 - forecast.probability) * 10) / 10,
    }));

  const categoryCounts = Object.fromEntries(
    CATEGORY_KEYS.map((category) => [category, validSignals.filter((signal) => signal.category === category).length]),
  );
  const sourceCounts = Object.fromEntries(
    SOURCE_KEYS.map((source) => [source, validSignals.filter((signal) => signal.source === source).length]),
  );

  const fetchedAt = typeof lastSenseUtc === 'string' ? Date.parse(lastSenseUtc) : Number.NaN;
  const ageMs = Number.isFinite(fetchedAt) && Number.isFinite(now) ? now - fetchedAt : null;
  const ageState = ageMs === null
    ? 'unavailable'
    : ageMs >= -30_000 && ageMs <= MAP_SIGNAL_FRESHNESS_BUDGET_MS
      ? 'fresh'
      : 'stale';

  const normalizedSourceStatus = Object.fromEntries(
    SOURCE_KEYS.map((source) => {
      const raw = sourceStatus && typeof sourceStatus === 'object' ? sourceStatus[SOURCE_STATUS_KEYS[source]] : null;
      return [source, typeof raw === 'string' && SOURCE_STATES.has(raw) ? raw : 'unknown'];
    }),
  );
  const hasLiveSource = Object.values(normalizedSourceStatus).some((status) => status === 'ok');
  const hasCachedSource = Object.values(normalizedSourceStatus).some((status) => status === 'cached');
  const freshness = ageState === 'fresh' && !hasLiveSource && hasCachedSource ? 'cached' : ageState;

  return {
    signals: validSignals,
    forecasts: validForecasts,
    categoryCounts,
    sourceCounts,
    sourceStatus: normalizedSourceStatus,
    freshness,
    ageSeconds: ageMs === null ? null : Math.max(0, Math.floor(ageMs / 1000)),
    lastSenseUtc: Number.isFinite(fetchedAt) ? new Date(fetchedAt).toISOString() : null,
    observationCount: validSignals.length,
    forecastCount: validForecasts.length,
  };
}
