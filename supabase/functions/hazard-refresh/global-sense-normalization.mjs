const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const DEFAULT_USGS_MAX_AGE_MS = 48 * 60 * 60 * 1000;

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function safeHttpUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return undefined;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function validCoordinates(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  const [lng, lat] = coordinates;
  if (
    typeof lng !== 'number' ||
    typeof lat !== 'number' ||
    !Number.isFinite(lng) ||
    !Number.isFinite(lat) ||
    lng < -180 ||
    lng > 180 ||
    lat < -90 ||
    lat > 90
  ) return null;
  return { lng, lat };
}

function parseClock(now) {
  const value = now instanceof Date ? now.getTime() : typeof now === 'string' ? Date.parse(now) : Number(now);
  if (!Number.isFinite(value)) throw new TypeError('A valid observation clock is required');
  return value;
}

function dedupeLatest(records) {
  const unique = new Map();
  for (const record of records) {
    const previous = unique.get(record.id);
    if (!previous || Date.parse(record.observedAt) > Date.parse(previous.observedAt)) {
      unique.set(record.id, record);
    }
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
}

export function normalizeUsgsFeatures(rawFeatures, now = Date.now(), maxRecords = 8) {
  if (!Array.isArray(rawFeatures)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : 8;
  const records = [];

  for (const feature of rawFeatures) {
    if (!feature || typeof feature !== 'object' || Array.isArray(feature)) continue;
    const id = cleanText(feature.id, 200);
    const properties = feature.properties;
    if (!id || !properties || typeof properties !== 'object' || Array.isArray(properties)) continue;
    const coordinates = validCoordinates(feature.geometry?.coordinates);
    const sourceTime = properties.time;
    const magnitude = properties.mag;
    if (!coordinates || typeof sourceTime !== 'number' || !Number.isFinite(sourceTime)) continue;
    if (sourceTime <= 0 || sourceTime > nowMs + MAX_FUTURE_SKEW_MS || sourceTime < nowMs - DEFAULT_USGS_MAX_AGE_MS) continue;
    if (typeof magnitude !== 'number' || !Number.isFinite(magnitude)) continue;

    const observedAt = new Date(sourceTime).toISOString();
    records.push({
      id,
      magnitude,
      place: cleanText(properties.place, 250) || 'Global Seismic Zone',
      title: cleanText(properties.title, 500) || `M ${Number(magnitude.toFixed(1))} Earthquake`,
      lat: coordinates.lat,
      lng: coordinates.lng,
      observedAt,
      url: safeHttpUrl(properties.url),
    });
  }

  return dedupeLatest(records).slice(0, safeLimit);
}

export function normalizeEonetEvents(rawEvents, now = Date.now(), maxRecords = 20) {
  if (!Array.isArray(rawEvents)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : 20;
  const records = [];

  for (const event of rawEvents) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) continue;
    const id = cleanText(event.id, 200);
    const title = cleanText(event.title, 500);
    if (!id || !title || !Array.isArray(event.geometry)) continue;

    const geometries = event.geometry.flatMap((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
      const coordinates = validCoordinates(item.coordinates);
      const dateMs = typeof item.date === 'string' ? Date.parse(item.date) : NaN;
      if (!coordinates || !Number.isFinite(dateMs) || dateMs <= 0 || dateMs > nowMs + MAX_FUTURE_SKEW_MS) return [];
      return [{ ...coordinates, observedAt: new Date(dateMs).toISOString(), dateMs }];
    }).sort((a, b) => b.dateMs - a.dateMs);

    const latest = geometries[0];
    if (!latest) continue;
    const categoryTitle = Array.isArray(event.categories)
      ? cleanText(event.categories.find((item) => item && typeof item.title === 'string')?.title, 120) || 'Natural Hazard'
      : 'Natural Hazard';

    records.push({
      id,
      title,
      categoryTitle,
      lat: latest.lat,
      lng: latest.lng,
      observedAt: latest.observedAt,
      url: safeHttpUrl(event.link),
    });
  }

  return dedupeLatest(records).slice(0, safeLimit);
}

export function classifyEonetHazard(title) {
  const value = cleanText(title, 500).toLowerCase();
  if (/wildfire|fire/.test(value)) return 'wildfire';
  if (/flood/.test(value)) return 'flood';
  if (/storm|hurricane|cyclone|typhoon/.test(value)) return 'storm';
  if (/volcano|volcanic/.test(value)) return 'volcano';
  if (/tsunami/.test(value)) return 'tsunami';
  if (/drought/.test(value)) return 'drought';
  return 'other';
}

export function toUsgsHazardPersistenceRows(signals, observedAt) {
  if (!Array.isArray(signals)) return [];
  const timestamp = new Date(parseClock(observedAt)).toISOString();
  return signals.filter((signal) => signal?.source === 'USGS_Seismic').map((signal) => ({
    external_id: cleanText(signal.id, 220).replace(/^usgs-/, ''),
    hazard_type: 'earthquake',
    title: cleanText(signal.title, 500),
    description: null,
    severity_label: cleanText(signal.severityLabel, 80),
    magnitude: signal.magnitudeOrSeverity,
    latitude: signal.lat,
    longitude: signal.lng,
    location_label: cleanText(signal.locationName, 250),
    occurred_at: signal.publishedAtIso,
    observed_at: timestamp,
    source_url: safeHttpUrl(signal.url) || 'https://earthquake.usgs.gov/',
    status: 'active',
    properties: { provider: 'USGS', signal_category: signal.category },
  })).filter((row) => row.external_id && row.title && Number.isFinite(row.magnitude) &&
    Number.isFinite(row.latitude) && Number.isFinite(row.longitude) &&
    Number.isFinite(Date.parse(row.occurred_at)));
}

export function toEonetHazardPersistenceRows(signals, observedAt) {
  if (!Array.isArray(signals)) return [];
  const timestamp = new Date(parseClock(observedAt)).toISOString();
  return signals.filter((signal) => signal?.source === 'NASA_EONET').map((signal) => ({
    external_id: cleanText(signal.id, 220).replace(/^eonet-/, ''),
    hazard_type: classifyEonetHazard(signal.title),
    title: cleanText(signal.title, 500),
    description: null,
    severity_label: cleanText(signal.severityLabel, 100) || 'Unrated (NASA EONET)',
    magnitude: null,
    latitude: signal.lat,
    longitude: signal.lng,
    location_label: cleanText(signal.locationName, 250),
    occurred_at: signal.publishedAtIso,
    observed_at: timestamp,
    source_url: safeHttpUrl(signal.url) || 'https://eonet.gsfc.nasa.gov/',
    status: 'active',
    properties: { provider: 'NASA EONET', geometry_is_event_location: true },
  })).filter((row) => row.external_id && row.title &&
    Number.isFinite(row.latitude) && Number.isFinite(row.longitude) &&
    Number.isFinite(Date.parse(row.occurred_at)));
}
