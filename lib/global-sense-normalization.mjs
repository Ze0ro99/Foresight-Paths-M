const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const DEFAULT_USGS_MAX_AGE_MS = 48 * 60 * 60 * 1000;
const SIGNIFICANT_SEISMIC_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SIGNIFICANT_MAGNITUDE = 5.0;
const PROMINENT_MAGNITUDE = 5.5;

/**
 * Disaster-sensing contract (free public feeds, no API key):
 * - USGS M4.5+ past week so a prominent quake is not evicted after 24h or by
 *   a handful of newer minor events.
 * - EMSC M4.0+ past 72h so regionally felt events below the USGS M4.5 feed
 *   threshold (e.g. BMKG M4.6 near Situbondo, 2026-12-30) are still sensed.
 * - GDACS current alerts ranked by provider alert level, then occurrence
 *   time, so old green forest-fire episodes cannot crowd out a fresh
 *   earthquake merely because their record was modified more recently.
 * - Regional official catalogues (all free, no API key, verified live
 *   2027-01-01): GeoNet (New Zealand, MMI>=3 feed, magnitude-filtered
 *   locally), INGV (Italy FDSN GeoJSON, M4.0+), BMKG (Indonesia M5+ list),
 *   JMA (Japan list, M4.0+), AFAD (Türkiye disaster authority, M4.0+,
 *   origin times verified UTC against EMSC 2027-01-01) and Geoscience
 *   Australia (WFS catalogue, M4.0+, Australia/Pacific; origin_time is
 *   UTC while epicentral_time is local and must not be used) and IMO
 *   (Icelandic Meteorological Office, M4.0+, CC BY 4.0; automatic
 *   evaluations are preliminary). They are
 *   auxiliary like EMSC: a record
 *   matching an already-sensed incident is suppressed, never counted as
 *   a second incident or as independent corroboration, and none of them
 *   is persisted to Supabase (live-only, so no duplicate storage).
 */
export const DISASTER_SENSING = Object.freeze({
  usgsFeed: '4.5_week',
  usgsMinMagnitude: 4.5,
  usgsWindowHours: 168,
  usgsMaxRecords: 24,
  emscMinMagnitude: 4.0,
  emscWindowHours: 72,
  emscMaxRecords: 30,
  gdacsMaxRecords: 20,
  eonetMaxRecords: 20,
  noaaMaxRecords: 20,
  geonetMinMagnitude: 4.0,
  geonetWindowHours: 72,
  geonetMaxRecords: 12,
  ingvMinMagnitude: 4.0,
  ingvWindowHours: 72,
  ingvMaxRecords: 15,
  bmkgMinMagnitude: 5.0,
  bmkgWindowHours: 168,
  bmkgMaxRecords: 12,
  jmaMinMagnitude: 4.0,
  jmaWindowHours: 72,
  jmaMaxRecords: 12,
  afadMinMagnitude: 4.0,
  afadWindowHours: 72,
  afadMaxRecords: 12,
  gaMinMagnitude: 4.0,
  gaWindowHours: 72,
  gaMaxRecords: 12,
  imoMinMagnitude: 4.0,
  imoWindowHours: 72,
  imoMaxRecords: 12,
  noaMinMagnitude: 4.0,
  noaWindowHours: 72,
  noaMaxRecords: 12,
  prominentMagnitude: PROMINENT_MAGNITUDE,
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
  'www.geonet.org.nz',
  'geonet.org.nz',
  'terremoti.ingv.it',
  'www.bmkg.go.id',
  'data.bmkg.go.id',
  'www.jma.go.jp',
  'deprem.afad.gov.tr',
  'earthquakes.ga.gov.au',
  'api.vedur.is',
  'www.vedur.is',
  'en.vedur.is',
  'eida.gein.noa.gr',
  'www.gein.noa.gr',
]);

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function safeHttpUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return undefined;
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      !APPROVED_SOURCE_LINK_HOSTS.has(url.hostname.toLowerCase())
    ) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function buildUsgsEventUrl(eventId) {
  const id = cleanIdentifier(eventId, 200);
  if (!id) return 'https://earthquake.usgs.gov/';
  return new URL(
    `/earthquakes/eventpage/${encodeURIComponent(id)}`,
    'https://earthquake.usgs.gov',
  ).toString();
}

function buildEmscEventUrl(eventId) {
  const id = cleanIdentifier(eventId, 200);
  if (!id) return 'https://www.seismicportal.eu/';
  const url = new URL('/fdsnws/event/1/query', 'https://www.seismicportal.eu');
  url.searchParams.set('eventid', id);
  url.searchParams.set('format', 'json');
  return url.toString();
}

function buildEonetEventUrl(eventId) {
  const id = cleanIdentifier(eventId, 200);
  if (!id) return 'https://eonet.gsfc.nasa.gov/';
  return new URL(
    `/api/v3/events/${encodeURIComponent(id)}`,
    'https://eonet.gsfc.nasa.gov',
  ).toString();
}

function buildGdacsReportUrl(eventId, eventType, episodeId) {
  const id = cleanIdentifier(eventId, 80);
  const type = cleanText(eventType, 8).toUpperCase();
  if (!id || !/^[A-Z]{2}$/.test(type)) return 'https://www.gdacs.org/feed_reference.aspx';
  const url = new URL('/report.aspx', 'https://www.gdacs.org');
  url.searchParams.set('eventid', id);
  if (episodeId !== null && episodeId !== undefined && String(episodeId).trim()) {
    url.searchParams.set('episodeid', cleanIdentifier(episodeId, 80));
  }
  url.searchParams.set('eventtype', type);
  return url.toString();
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

function dedupeById(records) {
  const unique = new Map();
  for (const record of records) {
    const previous = unique.get(record.id);
    if (!previous || Date.parse(record.observedAt) > Date.parse(previous.observedAt)) {
      unique.set(record.id, record);
    }
  }
  return [...unique.values()];
}

function dedupeLatest(records) {
  return dedupeById(records).sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
}

/**
 * Significance-aware seismic selection: prominent events (M>=5.5) are kept
 * ahead of newer minor events when the bounded list is sliced, so a major
 * quake cannot be evicted by eight newer M4.5s. Within each tier the newest
 * event wins.
 */
export function selectSeismicRecords(records, maxRecords, now = Date.now()) {
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : 8;
  const nowMs = parseClock(now);
  // Within a tier rank by magnitude-weighted significance plus recency, not
  // recency alone: a fresh M5.6 must not evict/outrank an M6.0 from hours
  // earlier merely for being newer (prominent-by-newest burial).
  const score = (record) => {
    const ageHours = Math.max(0, (nowMs - Date.parse(record.observedAt)) / 3600000);
    return record.magnitude * 30 + Math.max(0, 48 - ageHours);
  };
  return dedupeById(Array.isArray(records) ? records : [])
    .sort((a, b) => {
      const tier = (record) => (record.magnitude >= PROMINENT_MAGNITUDE ? 0 : 1);
      return tier(a) - tier(b)
        || score(b) - score(a)
        || Date.parse(b.observedAt) - Date.parse(a.observedAt);
    })
    .slice(0, safeLimit);
}

function signalOccurredMs(signal) {
  const value = Date.parse(signal?.occurredAtIso || signal?.publishedAtIso || '');
  return Number.isFinite(value) ? value : 0;
}

function disasterSignalScore(signal, nowMs) {
  const occurredMs = signalOccurredMs(signal);
  const ageHours = occurredMs > 0 ? Math.max(0, (nowMs - occurredMs) / 3600000) : 999;
  const recency = Math.max(0, 48 - ageHours);
  if (signal?.category === 'seismic' && Number.isFinite(signal.magnitudeOrSeverity)) {
    return (signal.magnitudeOrSeverity - 4) * 30 + recency;
  }
  const label = typeof signal?.severityLabel === 'string' ? signal.severityLabel.toUpperCase() : '';
  if (label.includes('EXTREME')) return 95 + recency;
  if (label.includes('SEVERE')) return 55 + recency;
  if (label.includes('RED')) return 90 + recency;
  if (label.includes('ORANGE')) return 62 + recency;
  if (label.includes('MODERATE')) return 35 + Math.min(recency, 24);
  if (label.includes('GREEN')) return 25 + Math.min(recency, 24);
  return 10 + Math.min(recency, 24);
}

/**
 * Rank map/news disaster signals by significance plus recency instead of
 * fetch/observation time (which is identical for every live record and let
 * a fresh M6.0 sink below minor events and stale hazard episodes).
 */
function disasterSignalGroupKey(signal) {
  const label = typeof signal?.severityLabel === 'string' ? signal.severityLabel : '';
  // Near-duplicate county alerts share one NOAA event name; GDACS episodes
  // share an alert label; EONET rows share a hazard class. Seismic records
  // are distinct incidents and are never grouped against each other.
  if (signal?.source === 'NOAA_NWS' || label.startsWith('NOAA')) {
    const event = label.split('·')[1]?.trim();
    return 'noaa:' + (event || label);
  }
  if (signal?.source === 'GDACS' || label.startsWith('GDACS')) return 'gdacs:' + label;
  if (signal?.source === 'NASA_EONET') return 'eonet:' + classifyEonetHazard(signal.title || '');
  return 'signal:' + String(signal?.id ?? '');
}

export function rankDisasterSignals(signals, now = Date.now()) {
  const nowMs = parseClock(now);
  const pool = (Array.isArray(signals) ? [...signals] : []).sort((a, b) =>
    disasterSignalScore(b, nowMs) - disasterSignalScore(a, nowMs)
    || signalOccurredMs(b) - signalOccurredMs(a));
  // Greedy diversification: each already-ranked near-duplicate of the same
  // group costs the next one 30 points, so eight county flood warnings from
  // one episode cannot occupy the whole top list above a fresh M6.0.
  const ranked = [];
  const groupCounts = new Map();
  while (pool.length > 0) {
    let bestIndex = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < pool.length; i += 1) {
      const penalty = 30 * (groupCounts.get(disasterSignalGroupKey(pool[i])) ?? 0);
      const effective = disasterSignalScore(pool[i], nowMs) - penalty;
      if (effective > bestScore) { bestScore = effective; bestIndex = i; }
    }
    const [picked] = pool.splice(bestIndex, 1);
    const key = disasterSignalGroupKey(picked);
    groupCounts.set(key, (groupCounts.get(key) ?? 0) + 1);
    ranked.push(picked);
  }
  return ranked;
}

export function normalizeUsgsFeatures(rawFeatures, now = Date.now(), maxRecords = DISASTER_SENSING.usgsMaxRecords) {
  if (!Array.isArray(rawFeatures)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : DISASTER_SENSING.usgsMaxRecords;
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
    if (typeof magnitude !== 'number' || !Number.isFinite(magnitude)) continue;
    // Significant quakes stay visible for a week; minor ones age out in 48h.
    const maxAgeMs = magnitude >= SIGNIFICANT_MAGNITUDE
      ? SIGNIFICANT_SEISMIC_MAX_AGE_MS
      : DEFAULT_USGS_MAX_AGE_MS;
    if (sourceTime <= 0 || sourceTime > nowMs + MAX_FUTURE_SKEW_MS || sourceTime < nowMs - maxAgeMs) continue;

    const observedAt = new Date(sourceTime).toISOString();
    // Provider revision time (properties.updated, epoch ms): the honest
    // observation stamp for news-layer freshness. Dropping it forced the
    // news merge to stamp fetch time, dressing a stale cache as fresh.
    const updatedMs = typeof properties.updated === 'number' && Number.isFinite(properties.updated)
      && properties.updated > 0 && properties.updated <= nowMs + MAX_FUTURE_SKEW_MS
      ? properties.updated
      : null;
    records.push({
      id,
      magnitude,
      place: cleanText(properties.place, 250) || 'Global Seismic Zone',
      title: cleanText(properties.title, 500) || `M ${Number(magnitude.toFixed(1))} Earthquake`,
      lat: coordinates.lat,
      lng: coordinates.lng,
      observedAt,
      updatedAt: updatedMs === null ? null : new Date(updatedMs).toISOString(),
      url: safeHttpUrl(properties.url) || buildUsgsEventUrl(id),
    });
  }

  return selectSeismicRecords(records, safeLimit, nowMs);
}

/**
 * Normalize the public EMSC SeismicPortal FDSN GeoJSON response. EMSC is an
 * auxiliary event catalogue: records are not assumed independent of USGS
 * merely because they are returned by a different endpoint.
 */
export function normalizeEmscFeatures(rawFeatures, now = Date.now(), maxRecords = DISASTER_SENSING.emscMaxRecords) {
  if (!Array.isArray(rawFeatures)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : DISASTER_SENSING.emscMaxRecords;
  const records = [];

  for (const feature of rawFeatures) {
    if (!feature || typeof feature !== 'object' || Array.isArray(feature)) continue;
    const properties = feature.properties;
    if (!properties || typeof properties !== 'object' || Array.isArray(properties)) continue;
    const eventId = cleanIdentifier(firstDefined(properties, ['unid']) ?? firstDefined(feature, ['id']) ?? firstDefined(properties, ['source_id']), 200);
    const id = cleanIdentifier(firstDefined(feature, ['id']) ?? eventId, 200);
    const coordinates = validCoordinates(feature.geometry?.coordinates)
      ?? (Number.isFinite(properties.lon) && Number.isFinite(properties.lat)
        ? validCoordinates([properties.lon, properties.lat])
        : null);
    const timeValue = firstDefined(properties, ['time', 'Time', 'origin_time']);
    const timeMs = typeof timeValue === 'string' ? Date.parse(timeValue)
      : typeof timeValue === 'number' && Number.isFinite(timeValue) ? timeValue : NaN;
    const magnitudeValue = firstDefined(properties, ['mag', 'magnitude', 'Mag']);
    const magnitude = typeof magnitudeValue === 'number' ? magnitudeValue
      : typeof magnitudeValue === 'string' && magnitudeValue.trim() ? Number(magnitudeValue) : Number.NaN;
    if (!id || !coordinates || !Number.isFinite(timeMs) || timeMs <= 0
      || timeMs > nowMs + MAX_FUTURE_SKEW_MS
      || !Number.isFinite(magnitude) || magnitude < -2 || magnitude > 10) continue;
    const emscMaxAgeMs = magnitude >= SIGNIFICANT_MAGNITUDE
      ? SIGNIFICANT_SEISMIC_MAX_AGE_MS
      : DISASTER_SENSING.emscWindowHours * 60 * 60 * 1000;
    if (timeMs < nowMs - emscMaxAgeMs) continue;

    const region = cleanText(firstDefined(properties, ['flynn_region', 'region', 'place']), 250);
    const sourceTime = new Date(timeMs).toISOString();
    records.push({
      id,
      magnitude,
      place: region || 'Regional seismic event',
      title: `M ${magnitude.toFixed(1)} earthquake · ${region || 'EMSC event'}`,
      observedAt: sourceTime,
      lastUpdatedAt: cleanText(properties.lastupdate, 48),
      catalog: cleanText(properties.source_catalog, 40),
      author: cleanText(properties.auth, 80),
      magnitudeType: cleanText(properties.magtype, 20),
      url: buildEmscEventUrl(eventId || id),
      lat: coordinates.lat,
      lng: coordinates.lng,
    });
  }

  return selectSeismicRecords(records, safeLimit, nowMs);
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
      url: safeHttpUrl(event.link) || buildEonetEventUrl(id),
    });
  }

  // Round-robin by provider category (newest first inside each) so a burst
  // of one hazard type (e.g. dozens of wildfires) cannot crowd every other
  // open event type out of the bounded list.
  const byCategory = new Map();
  for (const record of dedupeLatest(records)) {
    const bucket = byCategory.get(record.categoryTitle) ?? [];
    bucket.push(record);
    byCategory.set(record.categoryTitle, bucket);
  }
  // Life-safety hazard classes lead each round; a wildfire burst (the most
  // numerous EONET category) no longer takes the first slot of every round.
  const categoryPriority = (title) => {
    const value = title.toLowerCase();
    if (/tsunami/.test(value)) return 0;
    if (/volcano/.test(value)) return 1;
    if (/severe storm|storm/.test(value)) return 2;
    if (/flood/.test(value)) return 3;
    if (/earthquake/.test(value)) return 4;
    if (/wildfire/.test(value)) return 6;
    return 5;
  };
  const buckets = [...byCategory.entries()]
    .sort((a, b) => categoryPriority(a[0]) - categoryPriority(b[0])
      || Date.parse(b[1][0].observedAt) - Date.parse(a[1][0].observedAt))
    .map(([, bucket]) => bucket);
  const diversified = [];
  for (let round = 0; diversified.length < safeLimit; round += 1) {
    let added = false;
    for (const bucket of buckets) {
      if (round < bucket.length && diversified.length < safeLimit) {
        diversified.push(bucket[round]);
        added = true;
      }
    }
    if (!added) break;
  }
  return diversified;
}

const NOAA_SEVERITY_RANK = Object.freeze({ Extreme: 3, Severe: 2, Moderate: 1 });
const NOAA_URGENCY_RANK = Object.freeze({ Immediate: 3, Expected: 2, Future: 1, Past: 0, Unknown: 0 });

function polygonCentroid(geometry) {
  if (!geometry || typeof geometry !== 'object') return null;
  const rings = geometry.type === 'Polygon' && Array.isArray(geometry.coordinates)
    ? [geometry.coordinates[0]]
    : geometry.type === 'MultiPolygon' && Array.isArray(geometry.coordinates)
      ? geometry.coordinates.map((polygon) => Array.isArray(polygon) ? polygon[0] : null)
      : [];
  let best = null;
  for (const ring of rings) {
    if (!Array.isArray(ring) || ring.length < 3) continue;
    let lngSum = 0; let latSum = 0; let count = 0;
    for (const point of ring) {
      const valid = validCoordinates(point);
      if (!valid) continue;
      lngSum += valid.lng; latSum += valid.lat; count += 1;
    }
    if (count >= 3 && (!best || count > best.count)) {
      best = { lat: latSum / count, lng: lngSum / count, count };
    }
  }
  return best ? { lat: best.lat, lng: best.lng } : null;
}

/**
 * Normalize NOAA National Weather Service active alerts (api.weather.gov,
 * free, no key; identifying User-Agent required upstream). Only actual,
 * unexpired Moderate-or-higher alerts with provider geometry are pinned:
 * the pin is the alert-area centroid, never a guessed exact location, and
 * zone-only alerts without geometry are counted by the caller as unpinned
 * rather than placed. Provider severity/urgency/certainty are preserved
 * verbatim in the label — they are the provider's assessment, not ours,
 * and certainty is never upgraded into a certain prediction.
 */
export function normalizeNoaaAlerts(rawFeatures, now = Date.now(), maxRecords = DISASTER_SENSING.noaaMaxRecords) {
  if (!Array.isArray(rawFeatures)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : DISASTER_SENSING.noaaMaxRecords;
  const records = [];
  for (const feature of rawFeatures) {
    if (!feature || typeof feature !== 'object' || Array.isArray(feature)) continue;
    const properties = feature.properties;
    if (!properties || typeof properties !== 'object' || Array.isArray(properties)) continue;
    if (cleanText(properties.status, 20) !== 'Actual') continue;
    const messageType = cleanText(properties.messageType, 20);
    if (messageType !== 'Alert' && messageType !== 'Update') continue;
    const severity = cleanText(properties.severity, 20);
    if (!Object.hasOwn(NOAA_SEVERITY_RANK, severity)) continue;
    const id = cleanText(properties.id, 300) || cleanText(feature.id, 300);
    const event = cleanText(properties.event, 120);
    if (!id || !event) continue;
    const onsetMs = Date.parse(properties.onset || properties.effective || properties.sent || '');
    const expiresMs = Date.parse(properties.expires || properties.ends || '');
    if (!Number.isFinite(onsetMs) || onsetMs <= 0 || onsetMs > nowMs + MAX_FUTURE_SKEW_MS) continue;
    if (Number.isFinite(expiresMs) && expiresMs <= nowMs) continue;
    const centroid = polygonCentroid(feature.geometry);
    if (!centroid) continue;
    const urgency = cleanText(properties.urgency, 20) || 'Unknown';
    const certainty = cleanText(properties.certainty, 20) || 'Unknown';
    const areaDesc = cleanText(properties.areaDesc, 250);
    const senderName = cleanText(properties.senderName, 120);
    records.push({
      id,
      event,
      title: cleanText(properties.headline, 500) || event,
      areaDesc: areaDesc || 'Alert area (NOAA NWS)',
      senderName: senderName || 'National Weather Service',
      severity,
      urgency,
      certainty,
      severityLabel: `NOAA NWS ${severity} · ${event} · certainty ${certainty}`,
      lat: centroid.lat,
      lng: centroid.lng,
      occurredAt: new Date(onsetMs).toISOString(),
      expiresAt: Number.isFinite(expiresMs) ? new Date(expiresMs).toISOString() : null,
      url: safeHttpUrl(properties['@id']) || 'https://www.weather.gov/',
    });
  }
  const ranked = dedupeById(records.map((record) => ({ ...record, observedAt: record.occurredAt })))
    .sort((a, b) => NOAA_SEVERITY_RANK[b.severity] - NOAA_SEVERITY_RANK[a.severity]
      || (NOAA_URGENCY_RANK[b.urgency] ?? 0) - (NOAA_URGENCY_RANK[a.urgency] ?? 0)
      || Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  // NWS issues one alert per county/zone, so a single flood episode can
  // return dozens of near-identical rows. Collapse each near-identical
  // group (same event + severity + issuing office) to at most three pins
  // and disclose the grouped count, then round-robin by event name (at
  // most four county rows per event type) so other hazards stay visible.
  const groupSizes = new Map();
  for (const record of ranked) {
    const key = record.event + '|' + record.severity + '|' + record.senderName;
    groupSizes.set(key, (groupSizes.get(key) ?? 0) + 1);
  }
  const groupKept = new Map();
  const grouped = [];
  for (const record of ranked) {
    const key = record.event + '|' + record.severity + '|' + record.senderName;
    const kept = groupKept.get(key) ?? 0;
    if (kept >= 3) continue;
    groupKept.set(key, kept + 1);
    grouped.push({ ...record, groupedCount: groupSizes.get(key) });
  }
  const byEvent = new Map();
  for (const record of grouped) {
    const bucket = byEvent.get(record.event) ?? [];
    bucket.push(record);
    byEvent.set(record.event, bucket);
  }
  const buckets = [...byEvent.values()];
  const diversified = [];
  for (let round = 0; round < 4 && diversified.length < safeLimit; round += 1) {
    let added = false;
    for (const bucket of buckets) {
      if (round < bucket.length && diversified.length < safeLimit) {
        diversified.push(bucket[round]);
        added = true;
      }
    }
    if (!added) break;
  }
  return diversified.map(({ observedAt, ...record }) => record);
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
    source_url: safeHttpUrl(signal.url) || buildUsgsEventUrl(cleanText(signal.id, 220).replace(/^usgs-/, '')),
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
    source_url: safeHttpUrl(signal.url) || buildEonetEventUrl(cleanText(signal.id, 220).replace(/^eonet-/, '')),
    status: 'active',
    properties: { provider: 'NASA EONET', geometry_is_event_location: true },
  })).filter((row) => row.external_id && row.title &&
    Number.isFinite(row.latitude) && Number.isFinite(row.longitude) &&
    Number.isFinite(Date.parse(row.occurred_at)));
}


function cleanIdentifier(value, maxLength) {
  if (typeof value === 'string') return cleanText(value, maxLength);
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value);
  return '';
}

function firstDefined(object, names) {
  if (!object || typeof object !== 'object' || Array.isArray(object)) return undefined;
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(object, name) && object[name] !== null && object[name] !== undefined) {
      return object[name];
    }
  }
  return undefined;
}

function boolValue(value) {
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['true', '1', 'yes'].includes(normalized)) return true;
    if (['false', '0', 'no'].includes(normalized)) return false;
  }
  return null;
}

function parseGdacsTimestamp(value) {
  if (typeof value !== 'string') return NaN;
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value)
    ? value + 'Z'
    : value;
  return Date.parse(normalized);
}

function gdacsHazardType(value) {
  const code = cleanText(value, 8).toUpperCase();
  if (code === 'EQ') return 'earthquake';
  if (code === 'TC') return 'storm';
  if (code === 'FL') return 'flood';
  if (code === 'VO') return 'volcano';
  if (code === 'WF' || code === 'FF') return 'wildfire';
  if (code === 'DR') return 'drought';
  if (code === 'TS') return 'tsunami';
  return 'other';
}

function gdacsEventTypeName(code) {
  const names = {
    EQ: 'Earthquake',
    TC: 'Tropical cyclone',
    FL: 'Flood',
    VO: 'Volcano',
    WF: 'Wildfire',
    FF: 'Forest fire',
    DR: 'Drought',
    TS: 'Tsunami',
  };
  return names[cleanText(code, 8).toUpperCase()] || 'Natural disaster';
}

/**
 * Normalize current GDACS GeoJSON event features.
 * GDACS alert levels are preserved as provider categories; the provider's
 * alert score and hazard-specific severity values are not converted into
 * a universal magnitude or probability.
 */
export function normalizeGdacsFeatures(rawFeatures, now = Date.now(), maxRecords = 100) {
  if (!Array.isArray(rawFeatures)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : 100;
  const records = [];

  for (const feature of rawFeatures) {
    if (!feature || typeof feature !== 'object' || Array.isArray(feature)) continue;
    const properties = feature.properties;
    if (!properties || typeof properties !== 'object' || Array.isArray(properties)) continue;
    const eventId = cleanIdentifier(firstDefined(properties, ['eventid', 'eventId', 'event_id', 'eventID']), 80);
    const eventType = cleanText(firstDefined(properties, ['eventtype', 'eventType', 'event_type']), 8).toUpperCase();
    const episodeId = cleanIdentifier(firstDefined(properties, ['episodeid', 'episodeId', 'episode_id']), 80);
    const current = boolValue(firstDefined(properties, ['iscurrent', 'isCurrent', 'is_current']));
    if (!eventId || !/^[A-Z]{2}$/.test(eventType) || current !== true) continue;

    let coordinates = null;
    if (feature.geometry?.type === 'Point') {
      coordinates = validCoordinates(feature.geometry.coordinates);
    } else if (!feature.geometry && Array.isArray(properties.coordinates)) {
      coordinates = validCoordinates(properties.coordinates);
    }
    if (!coordinates) continue;

    const fromRaw = firstDefined(properties, ['fromdate', 'fromDate', 'from_date']);
    const toRaw = firstDefined(properties, ['todate', 'toDate', 'to_date']);
    const fromMs = parseGdacsTimestamp(fromRaw);
    const toMs = parseGdacsTimestamp(toRaw);
    const modifiedRaw = firstDefined(properties, ['datemodified', 'dateModified', 'date_modified']);
    const modifiedMs = parseGdacsTimestamp(modifiedRaw);
    const eventMs = Number.isFinite(fromMs) ? fromMs : modifiedMs;
    if (!Number.isFinite(eventMs) || eventMs <= 0 || eventMs > nowMs + MAX_FUTURE_SKEW_MS) continue;
    // GDACS iscurrent identifies the latest active episode. Do not interpret
    // todate as an end time for instantaneous events such as earthquakes:
    // their todate commonly equals fromdate even while iscurrent remains true.
    // The upstream query is time-bounded and current-state is provider-owned.

    const rawAlert = cleanText(firstDefined(properties, ['alertlevel', 'alertLevel', 'alert_level']), 24);
    const alertLevel = ['green', 'orange', 'red'].includes(rawAlert.toLowerCase())
      ? rawAlert.toLowerCase()
      : 'unknown';
    const alertScoreRaw = firstDefined(properties, ['alertscore', 'alertScore', 'alert_score']);
    const alertScore = typeof alertScoreRaw === 'number' && Number.isFinite(alertScoreRaw)
      && alertScoreRaw >= 0 && alertScoreRaw <= 3 ? alertScoreRaw : null;
    const severity = firstDefined(properties, ['severitydata', 'severityData', 'severity_data']);
    const severityObject = severity && typeof severity === 'object' && !Array.isArray(severity) ? severity : {};
    const severityValueRaw = firstDefined(severityObject, ['severity', 'value']);
    const severityValue = typeof severityValueRaw === 'number' && Number.isFinite(severityValueRaw)
      ? severityValueRaw : null;
    const severityText = cleanText(firstDefined(severityObject, ['severitytext', 'severityText', 'text']), 120);
    const severityUnit = cleanText(firstDefined(severityObject, ['severityunit', 'severityUnit', 'unit']), 40);
    const eventName = cleanText(firstDefined(properties, ['name', 'title', 'eventname', 'eventName']), 400);
    const country = cleanText(firstDefined(properties, ['country', 'countries', 'location']), 180);
    const iso3 = cleanText(firstDefined(properties, ['iso3', 'iso_3']), 3).toUpperCase() || null;
    const description = cleanText(firstDefined(properties, ['description', 'summary', 'comment']), 1200) || null;
    const rawUrl = firstDefined(properties, ['reporturl', 'reportUrl', 'link', 'url', 'detailsUrl']);
    const nestedUrl = rawUrl && typeof rawUrl === 'object' && !Array.isArray(rawUrl)
      ? firstDefined(rawUrl, ['report', 'details', 'geometry'])
      : undefined;
    const url = safeHttpUrl(rawUrl) || safeHttpUrl(nestedUrl)
      || buildGdacsReportUrl(eventId, eventType, episodeId);
    const externalId = 'gdacs-' + eventId + (episodeId ? '-' + episodeId : '');
    const title = eventName || gdacsEventTypeName(eventType) + ' alert ' + eventId;
    const record = {
      id: externalId,
      eventId,
      episodeId: episodeId || null,
      eventType,
      hazardType: gdacsHazardType(eventType),
      eventTypeName: gdacsEventTypeName(eventType),
      title,
      description,
      alertLevel,
      alertScore,
      severityValue,
      severityText: severityText || null,
      severityUnit: severityUnit || null,
      country: country || null,
      iso3,
      lat: coordinates.lat,
      lng: coordinates.lng,
      occurredAt: new Date(eventMs).toISOString(),
      endAt: Number.isFinite(toMs) ? new Date(toMs).toISOString() : null,
      observedAt: Number.isFinite(modifiedMs) ? new Date(modifiedMs).toISOString() : new Date(nowMs).toISOString(),
      url,
    };
    records.push(record);
  }

  // Rank by provider alert level, then occurrence time. Sorting by
  // datemodified (observedAt) let long-running green forest-fire episodes
  // modified this morning crowd a fresh green earthquake out of the cap.
  const alertRank = (record) => ({ red: 3, orange: 2, green: 1 }[record.alertLevel] ?? 0);
  // One row per GDACS event: multiple episodes of the same event are the
  // same incident, not separate disasters competing for the bounded cap.
  const byEvent = new Map();
  for (const record of records) {
    const previous = byEvent.get(record.eventId);
    if (!previous || Date.parse(record.observedAt) > Date.parse(previous.observedAt)) {
      byEvent.set(record.eventId, record);
    }
  }
  const ranked = [...byEvent.values()]
    .sort((a, b) => alertRank(b) - alertRank(a)
      || Date.parse(b.occurredAt) - Date.parse(a.occurredAt)
      || Date.parse(b.observedAt) - Date.parse(a.observedAt));
  // Diversify by hazard type: no single type (e.g. 18 green earthquakes)
  // may take more than half the cap while distinct hazard types exist.
  // Leftover slots are then filled in ranked order, so nothing is wasted
  // when only one type is present.
  const perTypeCap = Math.max(2, Math.ceil(safeLimit / 2));
  const typeCounts = new Map();
  const selected = [];
  const deferred = [];
  for (const record of ranked) {
    if (selected.length >= safeLimit) break;
    const count = typeCounts.get(record.eventType) ?? 0;
    if (count >= perTypeCap) { deferred.push(record); continue; }
    typeCounts.set(record.eventType, count + 1);
    selected.push(record);
  }
  for (const record of deferred) {
    if (selected.length >= safeLimit) break;
    selected.push(record);
  }
  return selected;
}

export function toGdacsHazardPersistenceRows(events, observedAt) {
  if (!Array.isArray(events)) return [];
  const timestamp = new Date(parseClock(observedAt)).toISOString();
  return events.map((event) => ({
    external_id: cleanText(event.id, 220),
    hazard_type: gdacsHazardType(event.eventType),
    title: cleanText(event.title, 500),
    description: cleanText(event.description, 1200) || null,
    severity_label: event.alertLevel === 'unknown'
      ? 'GDACS alert level unavailable'
      : 'GDACS ' + event.alertLevel.toUpperCase() + ' alert',
    magnitude: null,
    latitude: event.lat,
    longitude: event.lng,
    location_label: cleanText(event.country, 180) || 'Global event area',
    occurred_at: event.occurredAt,
    observed_at: timestamp,
    source_url: safeHttpUrl(event.url) || buildGdacsReportUrl(event.eventId, event.eventType, event.episodeId),
    status: 'active',
    properties: {
      provider: 'GDACS',
      event_id: event.eventId,
      episode_id: event.episodeId,
      event_type: event.eventType,
      alert_level: event.alertLevel,
      alert_score: event.alertScore,
      provider_severity_value: event.severityValue,
      provider_severity_text: event.severityText,
      provider_severity_unit: event.severityUnit,
      country: event.country,
      iso3: event.iso3,
      event_end_at: event.endAt,
      is_current: true,
      interpretation_limit: 'GDACS alert categories are provider-defined and are not a universal probability, magnitude, or forecast.',
    },
  })).filter((row) => row.external_id && row.title &&
    Number.isFinite(row.latitude) && Number.isFinite(row.longitude) &&
    Number.isFinite(Date.parse(row.occurred_at)));
}


export function summarizeGdacsFeatures(features, normalizedCount) {
  const safeFeatures = Array.isArray(features) ? features : [];
  const allowed = [
    'eventid', 'event_id', 'eventId',
    'eventtype', 'event_type', 'eventType',
    'episodeid', 'episode_id', 'episodeId',
    'name', 'eventname', 'event_name', 'eventName',
    'iscurrent', 'is_current', 'isCurrent',
    'alertlevel', 'alert_level', 'alertLevel',
    'fromdate', 'from_date', 'fromDate',
    'todate', 'to_date', 'toDate',
    'datemodified', 'date_modified', 'dateModified',
    'country', 'iso3',
    'reportUrl', 'reporturl', 'detailsUrl',
  ];
  const samples = safeFeatures.slice(0, 3).map((feature) => {
    const properties = feature?.properties && typeof feature.properties === 'object'
      && !Array.isArray(feature.properties) ? feature.properties : {};
    const selected = {};
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(properties, key)) {
        const value = properties[key];
        selected[key] = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
          ? String(value).slice(0, 180)
          : value === null ? null : Array.isArray(value) ? '[array]' : '[object]';
      }
    }
    return {
      geometryType: typeof feature?.geometry?.type === 'string' ? feature.geometry.type : 'none',
      propertyKeys: Object.keys(properties).slice(0, 60),
      selectedProperties: selected,
      coordinateShape: Array.isArray(feature?.geometry?.coordinates)
        ? feature.geometry.coordinates.length === 0
          ? 'none'
          : Array.isArray(feature.geometry.coordinates[0])
            ? Array.isArray(feature.geometry.coordinates[0][0]) ? 'nested-3d' : 'nested-2d'
            : 'flat'
        : 'none',
    };
  });
  return {
    upstreamFeatureCount: safeFeatures.length,
    normalizedEventCount: Number.isSafeInteger(normalizedCount) && normalizedCount >= 0 ? normalizedCount : 0,
    rejectedFeatureCount: Math.max(0, safeFeatures.length - (Number.isSafeInteger(normalizedCount) && normalizedCount >= 0 ? normalizedCount : 0)),
    sampleFeatures: samples,
  };
}



function seismicAgeOk(magnitude, timeMs, nowMs, windowHours) {
  if (!Number.isFinite(timeMs) || timeMs <= 0 || timeMs > nowMs + MAX_FUTURE_SKEW_MS) return false;
  const maxAgeMs = magnitude >= SIGNIFICANT_MAGNITUDE
    ? SIGNIFICANT_SEISMIC_MAX_AGE_MS
    : windowHours * 60 * 60 * 1000;
  return timeMs >= nowMs - maxAgeMs;
}

function parseProviderMagnitude(value) {
  const magnitude = typeof value === 'number' ? value
    : typeof value === 'string' && value.trim() ? Number(value) : Number.NaN;
  return Number.isFinite(magnitude) && magnitude >= -2 && magnitude <= 10 ? magnitude : null;
}

/**
 * GeoNet (GNS Science, New Zealand) public quake GeoJSON, no key. The
 * MMI>=3 feed returns the provider's most recent felt events (bounded by
 * the provider), so magnitude/window filtering happens locally and older
 * regional events can fall out of the feed — coverage is partial, never
 * presented as a complete catalogue. Deleted-quality rows are dropped.
 */
export function normalizeGeonetFeatures(rawFeatures, now = Date.now(), maxRecords = DISASTER_SENSING.geonetMaxRecords) {
  if (!Array.isArray(rawFeatures)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : DISASTER_SENSING.geonetMaxRecords;
  const records = [];
  for (const feature of rawFeatures) {
    if (!feature || typeof feature !== 'object' || Array.isArray(feature)) continue;
    const properties = feature.properties;
    if (!properties || typeof properties !== 'object' || Array.isArray(properties)) continue;
    if (cleanText(properties.quality, 20).toLowerCase() === 'deleted') continue;
    const id = cleanIdentifier(properties.publicID, 200);
    const coordinates = validCoordinates(feature.geometry?.coordinates);
    const magnitude = parseProviderMagnitude(properties.magnitude);
    const timeMs = typeof properties.time === 'string' ? Date.parse(properties.time) : NaN;
    if (!id || !coordinates || magnitude === null || magnitude < DISASTER_SENSING.geonetMinMagnitude) continue;
    if (!seismicAgeOk(magnitude, timeMs, nowMs, DISASTER_SENSING.geonetWindowHours)) continue;
    const locality = cleanText(properties.locality, 250) || 'New Zealand';
    records.push({
      id,
      magnitude,
      place: locality + ', New Zealand',
      title: `M ${magnitude.toFixed(1)} earthquake · ${locality}`,
      observedAt: new Date(timeMs).toISOString(),
      lat: coordinates.lat,
      lng: coordinates.lng,
      url: 'https://www.geonet.org.nz/earthquake/' + encodeURIComponent(id),
    });
  }
  return selectSeismicRecords(records, safeLimit, nowMs);
}

/**
 * INGV (Italy) FDSN event GeoJSON, no key. FDSN origin times are UTC;
 * the provider omits the zone suffix, so it is restored explicitly.
 * INGV also catalogues large global events, which the caller dedupes
 * against USGS/regional records instead of double-pinning.
 */
export function normalizeIngvFeatures(rawFeatures, now = Date.now(), maxRecords = DISASTER_SENSING.ingvMaxRecords) {
  if (!Array.isArray(rawFeatures)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : DISASTER_SENSING.ingvMaxRecords;
  const records = [];
  for (const feature of rawFeatures) {
    if (!feature || typeof feature !== 'object' || Array.isArray(feature)) continue;
    const properties = feature.properties;
    if (!properties || typeof properties !== 'object' || Array.isArray(properties)) continue;
    const type = cleanText(properties.type, 40).toLowerCase();
    if (type && type !== 'earthquake') continue;
    const id = cleanIdentifier(properties.eventId, 200);
    const coordinates = validCoordinates(feature.geometry?.coordinates);
    const magnitude = parseProviderMagnitude(properties.mag);
    const rawTime = cleanText(properties.time, 48);
    const timeMs = rawTime ? Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/.test(rawTime) ? rawTime : rawTime + 'Z') : NaN;
    if (!id || !coordinates || magnitude === null || magnitude < DISASTER_SENSING.ingvMinMagnitude) continue;
    if (!seismicAgeOk(magnitude, timeMs, nowMs, DISASTER_SENSING.ingvWindowHours)) continue;
    const place = cleanText(properties.place, 250) || 'Italy region';
    records.push({
      id,
      magnitude,
      place,
      title: `M ${magnitude.toFixed(1)} earthquake · ${place}`,
      observedAt: new Date(timeMs).toISOString(),
      lat: coordinates.lat,
      lng: coordinates.lng,
      url: 'https://terremoti.ingv.it/en/event/' + encodeURIComponent(id),
    });
  }
  return selectSeismicRecords(records, safeLimit, nowMs);
}

/**
 * BMKG (Indonesia) public M5+ list (gempaterkini), no key. Magnitudes are
 * BMKG's own estimates and can differ materially from USGS for the same
 * incident (observed M6.8 vs USGS M6.0, 2026-12-31), so the caller
 * matches on time + distance and keeps the USGS record when both exist.
 * The feed carries no provider event id; the id is derived deterministically
 * from origin time and coordinates.
 */
export function normalizeBmkgEvents(rawEvents, now = Date.now(), maxRecords = DISASTER_SENSING.bmkgMaxRecords) {
  if (!Array.isArray(rawEvents)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : DISASTER_SENSING.bmkgMaxRecords;
  const records = [];
  for (const event of rawEvents) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) continue;
    const magnitude = parseProviderMagnitude(event.Magnitude);
    const timeMs = typeof event.DateTime === 'string' ? Date.parse(event.DateTime) : NaN;
    const parts = typeof event.Coordinates === 'string' ? event.Coordinates.split(',').map((part) => Number(part.trim())) : [];
    const coordinates = parts.length === 2 ? validCoordinates([parts[1], parts[0]]) : null;
    if (!coordinates || magnitude === null || magnitude < DISASTER_SENSING.bmkgMinMagnitude) continue;
    if (!seismicAgeOk(magnitude, timeMs, nowMs, DISASTER_SENSING.bmkgWindowHours)) continue;
    const place = cleanText(event.Wilayah, 250) || 'Indonesia';
    const observedAt = new Date(timeMs).toISOString();
    records.push({
      id: 'bmkg-' + observedAt.replace(/[^0-9]/g, '') + '-' + coordinates.lat.toFixed(2) + '-' + coordinates.lng.toFixed(2),
      magnitude,
      place,
      title: `M ${magnitude.toFixed(1)} earthquake · ${place}`,
      observedAt,
      lat: coordinates.lat,
      lng: coordinates.lng,
      url: 'https://www.bmkg.go.id/publik/gempa/m5',
    });
  }
  return selectSeismicRecords(records, safeLimit, nowMs);
}

/**
 * JMA (Japan Meteorological Agency) public quake list, no key. Entries
 * repeat per report type for one event id, so they are deduped by id
 * keeping the strongest reported JMA intensity. Coordinates come from
 * the provider `cod` field (+lat+lng-depth/); the link is the JMA quake
 * map, not an event page, and is labelled as the provider source.
 */
export function normalizeJmaEntries(rawEntries, now = Date.now(), maxRecords = DISASTER_SENSING.jmaMaxRecords) {
  if (!Array.isArray(rawEntries)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : DISASTER_SENSING.jmaMaxRecords;
  const byId = new Map();
  for (const entry of rawEntries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const id = cleanIdentifier(entry.eid, 200);
    const magnitude = parseProviderMagnitude(entry.mag);
    const timeMs = typeof entry.at === 'string' ? Date.parse(entry.at) : NaN;
    const cod = typeof entry.cod === 'string'
      ? entry.cod.match(/^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)/)
      : null;
    const coordinates = cod ? validCoordinates([Number(cod[2]), Number(cod[1])]) : null;
    if (!id || !coordinates || magnitude === null || magnitude < DISASTER_SENSING.jmaMinMagnitude) continue;
    if (!seismicAgeOk(magnitude, timeMs, nowMs, DISASTER_SENSING.jmaWindowHours)) continue;
    const place = cleanText(entry.en_anm, 250) || cleanText(entry.anm, 250) || 'Japan';
    const intensity = cleanText(entry.maxi, 8);
    const record = {
      id,
      magnitude,
      place: place + ', Japan',
      title: `M ${magnitude.toFixed(1)} earthquake · ${place}` + (intensity ? ` · JMA intensity ${intensity}` : ''),
      observedAt: new Date(timeMs).toISOString(),
      lat: coordinates.lat,
      lng: coordinates.lng,
      url: 'https://www.jma.go.jp/bosai/map.html',
      intensityRank: intensity ? Number.parseInt(intensity, 10) || 0 : 0,
    };
    const previous = byId.get(id);
    if (!previous || record.intensityRank > previous.intensityRank) byId.set(id, record);
  }
  return selectSeismicRecords([...byId.values()], safeLimit, nowMs)
    .map(({ intensityRank, ...record }) => record);
}

/**

 * AFAD (Türkiye Disaster and Emergency Management Presidency) public
 * event filter, no key. Origin `date` values carry no zone suffix and
 * are UTC (verified live 2027-01-01 against the EMSC record of the same
 * Aegean event, 3s apart). Magnitude type (MW/ML) is the provider's own;
 * the caller dedupes against USGS/EMSC/INGV instead of double-pinning.
 */
export function normalizeAfadEvents(rawEvents, now = Date.now(), maxRecords = DISASTER_SENSING.afadMaxRecords) {
  if (!Array.isArray(rawEvents)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : DISASTER_SENSING.afadMaxRecords;
  const records = [];
  for (const event of rawEvents) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) continue;
    const id = cleanIdentifier(event.eventID, 200);
    const magnitude = parseProviderMagnitude(event.magnitude);
    const coordinates = validCoordinates([Number(event.longitude), Number(event.latitude)]);
    const rawTime = cleanText(event.date, 48);
    const timeMs = rawTime ? Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/.test(rawTime) ? rawTime : rawTime + 'Z') : NaN;
    if (!id || !coordinates || magnitude === null || magnitude < DISASTER_SENSING.afadMinMagnitude) continue;
    if (!seismicAgeOk(magnitude, timeMs, nowMs, DISASTER_SENSING.afadWindowHours)) continue;
    const place = cleanText(event.location, 250)
      || [cleanText(event.district, 120), cleanText(event.province, 120)].filter(Boolean).join(', ')
      || 'Türkiye region';
    records.push({
      id,
      magnitude,
      place,
      title: `M ${magnitude.toFixed(1)} earthquake · ${place}`,
      observedAt: new Date(timeMs).toISOString(),
      lat: coordinates.lat,
      lng: coordinates.lng,
      url: 'https://deprem.afad.gov.tr/',
    });
  }
  return selectSeismicRecords(records, safeLimit, nowMs);
}

/**
 * Geoscience Australia earthquake catalogue (WFS GeoJSON), no key,
 * verified live 2027-01-01. `origin_time` is UTC; `epicentral_time`
 * is local time wearing a Z suffix (12h ahead of origin for a Loyalty
 * Islands event) and is deliberately ignored. GA catalogues Australia
 * and the wider Pacific/global events its network locates; the caller
 * dedupes against USGS/EMSC/regional records instead of double-pinning.
 * Only display_flag 'Y' rows are public catalogue entries.
 */
export function normalizeGaFeatures(rawFeatures, now = Date.now(), maxRecords = DISASTER_SENSING.gaMaxRecords) {
  if (!Array.isArray(rawFeatures)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : DISASTER_SENSING.gaMaxRecords;
  const records = [];
  for (const feature of rawFeatures) {
    if (!feature || typeof feature !== 'object' || Array.isArray(feature)) continue;
    const properties = feature.properties;
    if (!properties || typeof properties !== 'object' || Array.isArray(properties)) continue;
    if (cleanText(properties.display_flag, 4).toUpperCase() !== 'Y') continue;
    const id = cleanIdentifier(properties.event_id, 200);
    const coordinates = validCoordinates(feature.geometry?.coordinates);
    const magnitude = parseProviderMagnitude(properties.preferred_magnitude);
    const timeMs = typeof properties.origin_time === 'string' ? Date.parse(properties.origin_time) : NaN;
    if (!id || !coordinates || magnitude === null || magnitude < DISASTER_SENSING.gaMinMagnitude) continue;
    if (!seismicAgeOk(magnitude, timeMs, nowMs, DISASTER_SENSING.gaWindowHours)) continue;
    const place = cleanText(properties.description, 250) || 'Australia / Pacific region';
    records.push({
      id,
      magnitude,
      place,
      title: `M ${magnitude.toFixed(1)} earthquake · ${place}`,
      observedAt: new Date(timeMs).toISOString(),
      lat: coordinates.lat,
      lng: coordinates.lng,
      url: 'https://earthquakes.ga.gov.au/',
    });
  }
  return selectSeismicRecords(records, safeLimit, nowMs);
}

/**
 * IMO (Icelandic Meteorological Office / Veðurstofa Íslands) quake events
 * GeoJSON, no key, CC BY 4.0 (attribution: IMO, downloaded at fetch time).
 * Origin `time` is UTC with Z suffix. Rows whose type is present and not
 * 'earthquake' (e.g. 'not locatable') are dropped; automatic evaluations
 * are labelled preliminary. M4+ in Iceland is infrequent, so zero records
 * most cycles is truthful, like GeoNet.
 */
export function normalizeImoFeatures(rawFeatures, now = Date.now(), maxRecords = DISASTER_SENSING.imoMaxRecords) {
  if (!Array.isArray(rawFeatures)) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : DISASTER_SENSING.imoMaxRecords;
  const records = [];
  for (const feature of rawFeatures) {
    if (!feature || typeof feature !== 'object' || Array.isArray(feature)) continue;
    const properties = feature.properties;
    if (!properties || typeof properties !== 'object' || Array.isArray(properties)) continue;
    const type = cleanText(properties.type, 40).toLowerCase();
    if (type && type !== 'earthquake') continue;
    const id = cleanIdentifier(properties.event_id, 200);
    const coordinates = validCoordinates(feature.geometry?.coordinates);
    const magnitude = parseProviderMagnitude(properties.magnitude);
    const timeMs = typeof properties.time === 'string' ? Date.parse(properties.time) : NaN;
    if (!id || !coordinates || magnitude === null || magnitude < DISASTER_SENSING.imoMinMagnitude) continue;
    if (!seismicAgeOk(magnitude, timeMs, nowMs, DISASTER_SENSING.imoWindowHours)) continue;
    const place = cleanText(properties.region, 250) || 'Iceland region';
    const preliminary = cleanText(properties.evaluation_mode, 40).toLowerCase() === 'automatic';
    records.push({
      id,
      magnitude,
      place: place + ', Iceland',
      title: `M ${magnitude.toFixed(1)} earthquake · ${place}` + (preliminary ? ' · preliminary (automatic evaluation)' : ''),
      observedAt: new Date(timeMs).toISOString(),
      lat: coordinates.lat,
      lng: coordinates.lng,
      url: 'https://en.vedur.is/earthquakes-and-volcanism/earthquakes/',
    });
  }
  return selectSeismicRecords(records, safeLimit, nowMs);
}

/**
 * NOA (National Observatory of Athens, Institute of Geodynamics) FDSN
 * event service, format=text, no key — verified live 2027-01-01
 * (M4.27 Southern Greece same morning). The service rejects
 * format=geojson (HTTP 400), so the pipe-delimited FDSN text rows are
 * parsed strictly by the header column names; origin Time has no zone
 * suffix and is UTC per FDSN convention (cross-checked against EMSC
 * timing for the same Aegean events). Greece/Aegean coverage; auxiliary
 * and deduped like the other regional catalogues, live-only.
 */
export function normalizeNoaText(rawText, now = Date.now(), maxRecords = DISASTER_SENSING.noaMaxRecords) {
  if (typeof rawText !== 'string' || rawText.length > 1_000_000) return [];
  const nowMs = parseClock(now);
  const safeLimit = Number.isInteger(maxRecords) ? Math.max(0, Math.min(maxRecords, 100)) : DISASTER_SENSING.noaMaxRecords;
  const lines = rawText.split(/\r?\n/).filter((line) => line.trim());
  const headerLine = lines.find((line) => line.startsWith('#'));
  if (!headerLine) return [];
  const columns = headerLine.replace(/^#/, '').split('|').map((name) => name.trim());
  const indexOf = (name) => columns.indexOf(name);
  const required = ['EventID', 'Time', 'Latitude', 'Longitude', 'Magnitude', 'EventLocationName', 'EventType'];
  if (required.some((name) => indexOf(name) < 0)) return [];
  const records = [];
  for (const line of lines) {
    if (line.startsWith('#')) continue;
    const fields = line.split('|');
    if (fields.length < columns.length) continue;
    const field = (name) => (fields[indexOf(name)] ?? '').trim();
    if (field('EventType').toLowerCase() !== 'earthquake') continue;
    const id = cleanIdentifier(field('EventID'), 200);
    const coordinates = validCoordinates([Number(field('Longitude')), Number(field('Latitude'))]);
    const magnitude = parseProviderMagnitude(field('Magnitude'));
    const rawTime = field('Time');
    const timeMs = rawTime ? Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/.test(rawTime) ? rawTime : rawTime + 'Z') : NaN;
    if (!id || !coordinates || magnitude === null || magnitude < DISASTER_SENSING.noaMinMagnitude) continue;
    if (!seismicAgeOk(magnitude, timeMs, nowMs, DISASTER_SENSING.noaWindowHours)) continue;
    const place = cleanText(field('EventLocationName'), 250) || 'Greece / Aegean region';
    records.push({
      id,
      magnitude,
      place: place + ', Greece',
      title: `M ${magnitude.toFixed(1)} earthquake · ${place}`,
      observedAt: new Date(timeMs).toISOString(),
      lat: coordinates.lat,
      lng: coordinates.lng,
      url: 'https://www.gein.noa.gr/en/',
    });
  }
  return selectSeismicRecords(records, safeLimit, nowMs);
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const radians = (value) => value * Math.PI / 180;
  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Is this auxiliary-catalogue record the same incident as an already
 * accepted seismic signal? Regional magnitude estimates can differ by
 * ~1 unit from USGS (BMKG), so a very close time+distance match counts
 * even when magnitudes disagree; otherwise magnitude must be within 1.0.
 * This suppresses duplicate pins; it never upgrades an auxiliary record
 * into independent corroboration of the primary one.
 */
export function matchSeismicIncident(candidate, acceptedSignals) {
  const candidateMs = Date.parse(candidate?.observedAt || '');
  if (!Number.isFinite(candidateMs) || !Array.isArray(acceptedSignals)) return false;
  return acceptedSignals.some((signal) => {
    if (signal?.category !== 'seismic') return false;
    const signalMs = Date.parse(signal.occurredAtIso || signal.publishedAtIso || '');
    if (!Number.isFinite(signalMs)) return false;
    const deltaMs = Math.abs(signalMs - candidateMs);
    if (deltaMs > 15 * 60 * 1000) return false;
    const distanceKm = haversineKm(signal.lat, signal.lng, candidate.lat, candidate.lng);
    if (deltaMs <= 2 * 60 * 1000 && distanceKm <= 75) return true;
    return distanceKm <= 150
      && Math.abs(signal.magnitudeOrSeverity - candidate.magnitude) <= 1.0;
  });
}

/**
 * Convert prominent sensed disasters into attributed news-layer articles so
 * a major quake appears under Disasters even when publisher RSS/GDELT miss
 * it. Only provider records are used; no headline is invented beyond the
 * provider title, magnitude, place and occurrence time.
 */
export function toDisasterNewsArticles(records, now = Date.now()) {
  const nowMs = parseClock(now);
  const articles = [];
  for (const record of Array.isArray(records) ? records : []) {
    if (!record || typeof record !== 'object') continue;
    const occurredMs = Date.parse(record.observedAt || record.occurredAt || '');
    if (!Number.isFinite(occurredMs) || occurredMs > nowMs + MAX_FUTURE_SKEW_MS) continue;
    const ageHours = (nowMs - occurredMs) / 3600000;
    const magnitude = typeof record.magnitude === 'number' ? record.magnitude : null;
    const prominent = magnitude !== null && (
      (magnitude >= PROMINENT_MAGNITUDE && ageHours <= 168)
      || (magnitude >= SIGNIFICANT_MAGNITUDE && ageHours <= 48)
      || (magnitude >= 4.5 && ageHours <= 24));
    const gdacsProminent = record.alertLevel === 'red' || record.alertLevel === 'orange'
      ? ageHours <= 168
      : false;
    if (!prominent && !gdacsProminent) continue;
    const isGdacs = typeof record.alertLevel === 'string';
    articles.push({
      id: record.url,
      category: 'disasters',
      title: cleanText(record.title, 500),
      summary: isGdacs
        ? `GDACS ${record.alertLevel.toUpperCase()} alert · ${cleanText(record.country, 180) || 'Global event area'} · occurred ${new Date(occurredMs).toISOString()} UTC. Source-attributed disaster sensing; open the provider record to verify.`
        : `Magnitude ${magnitude.toFixed(1)} earthquake · ${cleanText(record.place, 250)} · occurred ${new Date(occurredMs).toISOString()} UTC. Source-attributed USGS sensing; open the provider record to verify.`,
      url: record.url,
      publishedAt: new Date(occurredMs).toISOString(),
      // Provider revision/occurrence time, never fetch time: stamping
      // "now" made latestObservedAtUtc == fetchedAtUtc (age 0, "fresh")
      // even when the underlying news cache was hours old (live
      // 2027-01-01), contradicting the payload's own freshness note.
      observedAt: (() => {
        const updatedMs = Date.parse(record.updatedAt || '');
        return Number.isFinite(updatedMs) && updatedMs >= occurredMs
          && updatedMs <= nowMs + MAX_FUTURE_SKEW_MS
          ? new Date(Math.min(updatedMs, nowMs)).toISOString()
          : new Date(occurredMs).toISOString();
      })(),
      language: 'en',
      sourceCountry: null,
      source: isGdacs ? 'GDACS' : 'USGS Earthquake Hazards Program',
    });
  }
  return articles.filter((article) => article.title && article.url);
}
