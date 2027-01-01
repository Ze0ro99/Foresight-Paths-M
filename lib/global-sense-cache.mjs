const ALLOWED_SOURCE_KEYS = new Set(['usgs-earthquakes', 'nasa-eonet', 'gdacs-global-disasters']);
const DEFAULT_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 1500;
const MAX_ROWS = 50;

function asText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function safeSourceUrl(value, sourceKey) {
  if (typeof value !== 'string' || value.length > 2048) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return '';
    const allowedHost = sourceKey === 'usgs-earthquakes'
      ? url.hostname === 'earthquake.usgs.gov'
      : sourceKey === 'nasa-eonet'
        ? url.hostname === 'eonet.gsfc.nasa.gov'
        : sourceKey === 'gdacs-global-disasters'
          ? url.hostname === 'www.gdacs.org'
          : false;
    return allowedHost ? url.toString() : '';
  } catch {
    return '';
  }
}

function safeProviderRecordId(value) {
  const id = asText(value, 200);
  return /^[A-Za-z0-9_]+$/.test(id) ? id : '';
}

function isNumericProviderId(value) {
  const id = asText(value, 20);
  return id.length > 0 && [...id].every((character) => character >= '0' && character <= '9');
}

function buildUsgsRecordUrl(externalId) {
  const id = safeProviderRecordId(externalId);
  if (!id) return '';
  return new URL(
    `/earthquakes/eventpage/${encodeURIComponent(id)}`,
    'https://earthquake.usgs.gov',
  ).toString();
}

function buildEonetRecordUrl(externalId) {
  const id = safeProviderRecordId(externalId);
  if (!id) return '';
  return new URL(
    `/api/v3/events/${encodeURIComponent(id)}`,
    'https://eonet.gsfc.nasa.gov',
  ).toString();
}

function buildGdacsRecordUrl(eventId, episodeId, eventType) {
  const id = asText(eventId, 80);
  const episode = asText(episodeId, 80);
  const type = asText(eventType, 8).toUpperCase();
  if (!isNumericProviderId(id) || !/^(EQ|TC|FL|VO|WF|FF|DR|TS)$/.test(type)) return '';
  if (episode && !isNumericProviderId(episode)) return '';
  const url = new URL('/report.aspx', 'https://www.gdacs.org');
  url.searchParams.set('eventid', id);
  if (episode) url.searchParams.set('episodeid', episode);
  url.searchParams.set('eventtype', type);
  return url.toString();
}

function resolveCachedSourceUrl(row, sourceKey, externalId) {
  const suppliedUrl = safeSourceUrl(row.source_url, sourceKey);
  if (sourceKey === 'usgs-earthquakes') return buildUsgsRecordUrl(externalId) || suppliedUrl;
  if (sourceKey === 'nasa-eonet') return buildEonetRecordUrl(externalId) || suppliedUrl;
  if (sourceKey === 'gdacs-global-disasters') {
    return buildGdacsRecordUrl(
      row.provider_event_id,
      row.provider_episode_id,
      row.provider_event_type,
    ) || suppliedUrl;
  }
  return suppliedUrl;
}

function boundedNumber(value, min, max) {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : null;
}

/**
 * Read only recently observed, source-attributed hazard rows for graceful
 * degradation when an upstream feed is unavailable. This cache is never
 * written back as a new observation and never treated as live telemetry.
 */
/**
 * @param {{
 *   baseUrl?: string,
 *   headers?: Record<string, string>,
 *   fetchImpl?: typeof fetch,
 *   now?: number,
 *   maxAgeMs?: number,
 *   timeoutMs?: number,
 * }} options
 */
export async function fetchCachedHazards({
  baseUrl,
  headers,
  fetchImpl = fetch,
  now = Date.now(),
  maxAgeMs = DEFAULT_MAX_AGE_MS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  if (typeof baseUrl !== 'string' || !headers || typeof headers !== 'object') return [];
  if (!Number.isFinite(now) || !Number.isInteger(maxAgeMs) || maxAgeMs < 60_000 || maxAgeMs > DEFAULT_MAX_AGE_MS ||
      !Number.isInteger(timeoutMs) || timeoutMs < 250 || timeoutMs > 5000) return [];

  let base;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  if (base.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/i.test(base.hostname)) return [];

  const url = new URL('/rest/v1/rpc/get_recent_public_map_hazards', base);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url.toString(), {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: '{}',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response || !response.ok) return [];
    const rows = await response.json();
    if (!Array.isArray(rows)) return [];

    const normalized = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
      const sourceKey = asText(row.source_key, 80);
      if (!ALLOWED_SOURCE_KEYS.has(sourceKey)) continue;

      const externalId = asText(row.external_id, 220);
      const title = asText(row.title, 500);
      const occurredAtMs = typeof row.occurred_at === 'string' ? Date.parse(row.occurred_at) : NaN;
      const observedAtMs = typeof row.observed_at === 'string' ? Date.parse(row.observed_at) : NaN;
      const latitude = boundedNumber(row.latitude, -90, 90);
      const longitude = boundedNumber(row.longitude, -180, 180);
      const providerEventId = asText(row.provider_event_id, 80);
      const providerEpisodeId = asText(row.provider_episode_id, 80);
      const providerEventType = asText(row.provider_event_type, 8).toUpperCase();
      const sourceUrl = resolveCachedSourceUrl(row, sourceKey, externalId);

      if (!externalId || !title || !Number.isFinite(occurredAtMs) || occurredAtMs <= 0 ||
          !Number.isFinite(observedAtMs) || observedAtMs < now - maxAgeMs ||
          observedAtMs > now + 5 * 60 * 1000 || latitude === null || longitude === null || !sourceUrl) continue;

      const magnitude = row.magnitude === null || row.magnitude === undefined
        ? null
        : boundedNumber(row.magnitude, -10, 10_000);
      normalized.push({
        sourceKey,
        externalId,
        title,
        severityLabel: asText(row.severity_label, 100) || (sourceKey === 'nasa-eonet' ? 'Unrated (NASA EONET)' : sourceKey === 'gdacs-global-disasters' ? 'GDACS alert level unavailable' : 'Magnitude unavailable'),
        hazardType: asText(row.hazard_type, 40),
        magnitude,
        latitude,
        longitude,
        locationLabel: asText(row.location_label, 250) || title,
        occurredAt: new Date(occurredAtMs).toISOString(),
        observedAt: new Date(observedAtMs).toISOString(),
        sourceUrl,
        providerEventId,
        providerEpisodeId,
        providerEventType,
      });
    }

    // Rank by occurrence time and significance, never fetch/observed
    // order: every row in one snapshot shares ~the same observed_at, so
    // observed-order slicing buried a fresh M6.0 below stale episodes.
    const significance = (row) => {
      if (row.sourceKey === 'usgs-earthquakes' && Number.isFinite(row.magnitude)) {
        return (row.magnitude - 4) * 30;
      }
      const label = row.severityLabel.toUpperCase();
      if (label.includes('RED')) return 90;
      if (label.includes('ORANGE')) return 62;
      if (label.includes('GREEN')) return 25;
      return 10;
    };
    const score = (row) => significance(row)
      + Math.max(0, 48 - Math.max(0, (now - Date.parse(row.occurredAt)) / 3600000));
    // Per-source cap first so one source's burst cannot fill the snapshot.
    const perSourceCap = Math.ceil(MAX_ROWS / 2);
    const sourceCounts = new Map();
    const selected = [];
    const deferred = [];
    for (const row of normalized.sort((a, b) => score(b) - score(a)
      || Date.parse(b.occurredAt) - Date.parse(a.occurredAt))) {
      const count = sourceCounts.get(row.sourceKey) ?? 0;
      if (count >= perSourceCap) { deferred.push(row); continue; }
      sourceCounts.set(row.sourceKey, count + 1);
      selected.push(row);
    }
    return [...selected, ...deferred].slice(0, MAX_ROWS);
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
