/**
 * Disaster archive: confirmed provider events must not disappear when the
 * live feed window moves on (USGS week / EMSC 72h / GDACS current list).
 *
 * Storage is the visitor's own device (localStorage) — free, no account, no
 * server write, and no invented record: a row exists only because a named
 * provider (USGS / EMSC / NASA EONET / GDACS / NOAA NWS) reported it with a time,
 * coordinates and a source link, which are preserved verbatim.
 *
 * Retention: records do not expire by age. The only bound is a generous
 * per-device cap; when it is exceeded the oldest lowest-significance rows
 * are dropped first, so a prominent quake is the last thing ever evicted.
 * The archive is therefore "everything this device has witnessed", not a
 * complete global catalogue — the UI must say so.
 */

export const DISASTER_ARCHIVE_STORAGE_KEY = 'foresight.disaster-archive.v1';
export const DISASTER_ARCHIVE_VERSION = 1;
export const DISASTER_ARCHIVE_MAX_RECORDS = 300;

const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const SOURCE_LABELS = Object.freeze({
  USGS_Seismic: 'USGS Earthquake Hazards Program',
  EMSC_Seismic: 'EMSC SeismicPortal',
  NASA_EONET: 'NASA EONET',
  GDACS: 'GDACS',
  NOAA_NWS: 'NOAA National Weather Service',
});
const APPROVED_SOURCE_LINK_HOSTS = new Set([
  'earthquake.usgs.gov',
  'seismicportal.eu',
  'www.seismicportal.eu',
  'eonet.gsfc.nasa.gov',
  'gdacs.org',
  'www.gdacs.org',
  'api.weather.gov',
  'www.weather.gov',
]);

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function parseClock(now) {
  const value = now instanceof Date ? now.getTime() : typeof now === 'string' ? Date.parse(now) : Number(now);
  if (!Number.isFinite(value)) throw new TypeError('A valid archive clock is required');
  return value;
}

function safeSourceUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password
      || !APPROVED_SOURCE_LINK_HOSTS.has(url.hostname.toLowerCase())) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function validLatLng(lat, lng) {
  return typeof lat === 'number' && typeof lng === 'number'
    && Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/**
 * Convert one live sensed signal into an archive record, or null when the
 * signal is not a documented provider event (unknown source, no valid
 * occurrence time, no coordinates, or a future timestamp). Nothing is
 * fabricated: magnitude is kept only for seismic records, other hazards
 * keep the provider's own severity label.
 */
export function toDisasterArchiveRecord(signal, now = Date.now()) {
  if (!signal || typeof signal !== 'object' || Array.isArray(signal)) return null;
  const nowMs = parseClock(now);
  const source = cleanText(signal.source, 40);
  if (!Object.hasOwn(SOURCE_LABELS, source)) return null;
  const id = cleanText(signal.id, 220);
  const title = cleanText(signal.title, 500);
  if (!id || !title) return null;
  const occurredMs = Date.parse(signal.occurredAtIso || signal.publishedAtIso || '');
  if (!Number.isFinite(occurredMs) || occurredMs <= 0 || occurredMs > nowMs + MAX_FUTURE_SKEW_MS) return null;
  if (!validLatLng(signal.lat, signal.lng)) return null;
  const category = signal.category === 'seismic' ? 'seismic' : 'natural_hazard';
  const magnitude = category === 'seismic'
    && typeof signal.magnitudeOrSeverity === 'number'
    && Number.isFinite(signal.magnitudeOrSeverity)
    && signal.magnitudeOrSeverity >= -2 && signal.magnitudeOrSeverity <= 10
    ? signal.magnitudeOrSeverity
    : null;
  if (category === 'seismic' && magnitude === null) return null;
  const observedMs = Date.parse(signal.observedAtIso || '');
  const nowIso = new Date(nowMs).toISOString();
  return {
    key: `${source}:${id}`,
    id,
    source,
    sourceLabel: SOURCE_LABELS[source],
    category,
    title,
    locationName: cleanText(signal.locationName, 250) || 'Global event area',
    lat: signal.lat,
    lng: signal.lng,
    magnitude,
    severityLabel: cleanText(signal.severityLabel, 100)
      || (magnitude !== null ? `M${magnitude.toFixed(1)}` : 'Unrated'),
    occurredAtIso: new Date(occurredMs).toISOString(),
    firstArchivedAtIso: nowIso,
    lastSeenAtIso: Number.isFinite(observedMs) && observedMs <= nowMs + MAX_FUTURE_SKEW_MS
      ? new Date(Math.min(observedMs, nowMs)).toISOString()
      : nowIso,
    url: safeSourceUrl(signal.url),
  };
}

/** Validate a record read back from storage; returns null for anything malformed. */
export function normalizeArchiveRecord(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = toDisasterArchiveRecord({
    id: raw.id,
    source: raw.source,
    category: raw.category,
    title: raw.title,
    locationName: raw.locationName,
    lat: raw.lat,
    lng: raw.lng,
    magnitudeOrSeverity: raw.magnitude,
    severityLabel: raw.severityLabel,
    occurredAtIso: raw.occurredAtIso,
    observedAtIso: raw.lastSeenAtIso,
    url: raw.url,
  }, now);
  if (!record) return null;
  const firstMs = Date.parse(raw.firstArchivedAtIso || '');
  if (Number.isFinite(firstMs) && firstMs > 0) {
    record.firstArchivedAtIso = new Date(Math.min(firstMs, parseClock(now))).toISOString();
  }
  return record;
}

function significance(record) {
  if (record.category === 'seismic' && record.magnitude !== null) return record.magnitude * 10;
  const label = record.severityLabel.toUpperCase();
  if (label.includes('RED')) return 60;
  if (label.includes('ORANGE')) return 45;
  if (label.includes('GREEN')) return 25;
  return 15;
}

/** Display ranking: significance plus recency, so the prominent list is
 * led by the biggest recent events, not merely the newest minor ones.
 * Storage order (sortArchive) stays chronological. */
export function rankArchiveRecords(records, now = Date.now()) {
  const nowMs = parseClock(now);
  const score = (record) => significance(record) * 3
    + Math.max(0, 48 - Math.max(0, (nowMs - Date.parse(record.occurredAtIso)) / 3600000));
  return (Array.isArray(records) ? [...records] : [])
    .sort((a, b) => score(b) - score(a)
      || Date.parse(b.occurredAtIso) - Date.parse(a.occurredAtIso));
}

function sortArchive(records) {
  return records.sort((a, b) =>
    Date.parse(b.occurredAtIso) - Date.parse(a.occurredAtIso)
    || significance(b) - significance(a)
    || a.key.localeCompare(b.key));
}

/**
 * Merge freshly sensed signals into the archive. Existing rows keep their
 * first-archived time (proof of when this device first witnessed the event)
 * and adopt provider revisions (title/magnitude/severity/link) with a newer
 * last-seen time. Rows absent from the live feed are kept — that is the
 * whole point: the disaster does not disappear when the feed window ends.
 */
export function mergeDisasterArchive(existing, signals, now = Date.now(), maxRecords = DISASTER_ARCHIVE_MAX_RECORDS) {
  const nowMs = parseClock(now);
  const byKey = new Map();
  for (const raw of Array.isArray(existing) ? existing : []) {
    const record = normalizeArchiveRecord(raw, nowMs);
    if (record) byKey.set(record.key, record);
  }
  for (const signal of Array.isArray(signals) ? signals : []) {
    const incoming = toDisasterArchiveRecord(signal, nowMs);
    if (!incoming) continue;
    const previous = byKey.get(incoming.key);
    if (!previous) {
      byKey.set(incoming.key, incoming);
      continue;
    }
    byKey.set(incoming.key, {
      ...incoming,
      firstArchivedAtIso: previous.firstArchivedAtIso,
      lastSeenAtIso: Date.parse(incoming.lastSeenAtIso) >= Date.parse(previous.lastSeenAtIso)
        ? incoming.lastSeenAtIso
        : previous.lastSeenAtIso,
      url: incoming.url || previous.url,
    });
  }
  let records = sortArchive([...byKey.values()]);
  const cap = Number.isInteger(maxRecords) && maxRecords > 0 ? maxRecords : DISASTER_ARCHIVE_MAX_RECORDS;
  if (records.length > cap) {
    // Evict oldest + least significant first; prominent events survive.
    const evictionOrder = [...records].sort((a, b) =>
      significance(a) - significance(b)
      || Date.parse(a.occurredAtIso) - Date.parse(b.occurredAtIso));
    const evicted = new Set(evictionOrder.slice(0, records.length - cap).map((r) => r.key));
    records = records.filter((record) => !evicted.has(record.key));
  }
  return records;
}

export function serializeDisasterArchive(records, now = Date.now()) {
  return JSON.stringify({
    version: DISASTER_ARCHIVE_VERSION,
    savedAtIso: new Date(parseClock(now)).toISOString(),
    records: Array.isArray(records) ? records : [],
  });
}

export function parseDisasterArchive(text, now = Date.now()) {
  if (typeof text !== 'string' || !text) return [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  const rows = Array.isArray(parsed) ? parsed : parsed?.records;
  if (!Array.isArray(rows)) return [];
  return mergeDisasterArchive(rows, [], now);
}

/** Read the archive from a localStorage-like object; never throws. */
export function loadDisasterArchive(storage, now = Date.now()) {
  try {
    return parseDisasterArchive(storage?.getItem(DISASTER_ARCHIVE_STORAGE_KEY), now);
  } catch {
    return [];
  }
}

/** Persist the archive; returns false instead of throwing on quota/privacy errors. */
export function saveDisasterArchive(storage, records, now = Date.now()) {
  try {
    storage?.setItem(DISASTER_ARCHIVE_STORAGE_KEY, serializeDisasterArchive(records, now));
    return Boolean(storage);
  } catch {
    return false;
  }
}
