/**
 * Build a transparent, provenance-preserving snapshot for the map intelligence desk.
 * Counts are observations, never a fabricated global fear/risk score.
 */
export const MAP_SIGNAL_FRESHNESS_BUDGET_MS = 180_000;

const SOURCE_KEYS = Object.freeze(['USGS_Seismic', 'EMSC_Seismic', 'NASA_EONET', 'GDACS', 'OSINT_Relay']);
const CATEGORY_KEYS = Object.freeze(['seismic', 'natural_hazard', 'cyber_infra', 'maritime']);
const SOURCE_STATES = new Set(['ok', 'cached', 'unavailable', 'unknown']);
const SOURCE_STATUS_KEYS = Object.freeze({
  USGS_Seismic: 'usgs',
  EMSC_Seismic: 'emsc',
  NASA_EONET: 'nasaEonet',
  GDACS: 'gdacs',
  OSINT_Relay: 'osint',
});


const MAP_SOURCE_URL_HOSTS = new Set([
  'earthquake.usgs.gov',
  'seismicportal.eu',
  'www.seismicportal.eu',
  'eonet.gsfc.nasa.gov',
  'gdacs.org',
  'www.gdacs.org',
]);

/**
 * Accept links only from the official global-signal providers. These URLs
 * are rendered as external links in the map HUD, so HTTP, credentials,
 * alternate ports and lookalike domains are rejected.
 */
export function normalizeMapSourceUrl(value) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    if (
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      !MAP_SOURCE_URL_HOSTS.has(url.hostname.toLowerCase())
    ) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function normalizedTimestamp(value) {
  if (typeof value !== 'string' || value.trim().length === 0) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

/**
 * Keep provider/event time separate from the time this platform observed it.
 * Sorting prefers the observation timestamp, then falls back to source time.
 */
export function getMapSignalTimeline(signal) {
  const sourceTimestamp = normalizedTimestamp(signal?.occurredAtIso)
    ?? normalizedTimestamp(signal?.publishedAtIso);
  const observationTimestamp = normalizedTimestamp(signal?.observedAtIso);
  const providerUpdatedTimestamp = normalizedTimestamp(signal?.providerUpdatedAtIso);
  return {
    sourceTimestamp,
    observationTimestamp,
    providerUpdatedTimestamp,
    sortTimestamp: observationTimestamp ?? providerUpdatedTimestamp ?? sourceTimestamp,
  };
}

/**
 * Records with a platform observation timestamp are ranked before records
 * that only carry source time; those two clocks must not be compared as equal.
 */
export function compareMapSignalRecency(left, right) {
  const leftTimeline = getMapSignalTimeline(left);
  const rightTimeline = getMapSignalTimeline(right);
  const rank = (item) => item.observationTimestamp !== null
    ? 3
    : item.providerUpdatedTimestamp !== null
      ? 2
      : item.sourceTimestamp !== null
        ? 1
        : 0;
  const rankDifference = rank(rightTimeline) - rank(leftTimeline);
  if (rankDifference !== 0) return rankDifference;
  return Date.parse(rightTimeline.sortTimestamp) - Date.parse(leftTimeline.sortTimestamp);
}

function validSignal(signal) {
  if (!signal || typeof signal !== 'object' || Array.isArray(signal)) return false;
  if (typeof signal.id !== 'string' || !signal.id.trim()) return false;
  if (typeof signal.title !== 'string' || !signal.title.trim()) return false;
  if (!SOURCE_KEYS.includes(signal.source) || !CATEGORY_KEYS.includes(signal.category)) return false;
  if (!Number.isFinite(signal.lat) || signal.lat < -90 || signal.lat > 90) return false;
  if (!Number.isFinite(signal.lng) || signal.lng < -180 || signal.lng > 180) return false;
  const timeline = getMapSignalTimeline(signal);
  return timeline.sortTimestamp !== null;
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
    .map((signal) => ({ ...signal, ...getMapSignalTimeline(signal) }))
    .sort(compareMapSignalRecency);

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
  const freshness = ageMs === null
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


/**
 * Return the age of a source-check timestamp in whole seconds.
 * A missing/invalid timestamp or a clock skew greater than five minutes
 * is reported as unavailable rather than shown as a fresh feed.
 */
export function getMapFeedAgeSeconds(lastSenseUtc, now = Date.now()) {
  if (typeof lastSenseUtc !== 'string' || lastSenseUtc.trim().length === 0) return null;
  const checkedAt = Date.parse(lastSenseUtc);
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(checkedAt) || !Number.isFinite(nowMs)) return null;
  if (checkedAt > nowMs + 5 * 60 * 1000) return null;
  return Math.max(0, Math.floor((nowMs - checkedAt) / 1000));
}

/** Format the live age of the global source check using the selected interface locale. */
export function formatMapFeedAge(ageSeconds, locale = 'en-US') {
  if (!Number.isFinite(ageSeconds) || ageSeconds < 0) return null;
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'long' });
  const age = Math.floor(ageSeconds);
  if (age < 60) return relative.format(-age, 'second');
  const minutes = Math.floor(age / 60);
  if (minutes < 60) return relative.format(-minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');
  return relative.format(-Math.floor(hours / 24), 'day');
}
