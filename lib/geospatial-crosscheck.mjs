import { haversineKm, normalizeCoordinates } from './geospatial-evidence.mjs';

function safeHttpUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.toString() : null;
  } catch { return null; }
}

function clean(value, max = 240) {
  return typeof value === 'string' ? value.replace(/[\\u0000-\\u001f\\u007f]/g, ' ').replace(/\\s+/g, ' ').trim().slice(0, max) : '';
}

function withinWindow(dateValue, now, maxAgeMs) {
  const timestamp = Date.parse(dateValue);
  return Number.isFinite(timestamp) && timestamp <= now + 5 * 60_000 && now - timestamp <= maxAgeMs;
}

export function findNearbyEonetEvents(events, coordinates, options = {}) {
  const center = normalizeCoordinates(coordinates?.lat, coordinates?.lng);
  if (!center || !Array.isArray(events)) return [];
  const radiusKm = Number.isFinite(options.radiusKm) ? Math.max(1, Math.min(500, options.radiusKm)) : 100;
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const maxAgeMs = (Number.isFinite(options.maxAgeDays) ? Math.max(1, Math.min(90, options.maxAgeDays)) : 30) * 86_400_000;
  const terms = Array.isArray(options.terms) ? options.terms.map((term) => String(term).toLowerCase()) : [];
  return events.flatMap((event) => {
    if (!event || typeof event !== 'object') return [];
    const categories = Array.isArray(event.categories) ? event.categories.map((item) => clean(item?.title, 80).toLowerCase()) : [];
    const title = clean(event.title, 300);
    const categoryText = categories.join(' ');
    if (terms.length && !terms.some((term) => (title + ' ' + categoryText).includes(term))) return [];
    const geometries = Array.isArray(event.geometry) ? event.geometry : [];
    const geometry = [...geometries].reverse().find((item) => withinWindow(item?.date, now, maxAgeMs));
    const coords = geometry?.coordinates;
    const point = Array.isArray(coords) && coords.length >= 2 ? normalizeCoordinates(coords[1], coords[0]) : null;
    if (!point) return [];
    const distanceKm = haversineKm(center, point);
    if (distanceKm === null || distanceKm > radiusKm) return [];
    const source = Array.isArray(event.sources) ? event.sources.map((item) => safeHttpUrl(item?.url)).find(Boolean) : null;
    return [{
      id: 'eonet-' + clean(event.id, 100),
      kind: 'NASA EONET',
      title,
      place: categories.join(', ') || 'NASA EONET event',
      magnitude: null,
      occurredAt: new Date(Date.parse(geometry.date)).toISOString(),
      distanceKm: Math.round(distanceKm * 10) / 10,
      url: source || safeHttpUrl(event.link),
      coordinates: point,
    }];
  }).sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 30);
}

/** Parse RFC4180-style CSV rows without accepting unbounded fields. */
export function parseCsvRows(text, maxRows = 500) {
  if (typeof text !== 'string' || text.length > 2 * 1024 * 1024) return [];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted && ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; continue; }
    if (ch === '"') { quoted = !quoted; continue; }
    if (!quoted && ch === ',') { row.push(cell); cell = ''; continue; }
    if (!quoted && (ch === '\\n' || ch === '\\r')) {
      if (ch === '\\r' && text[i + 1] === '\\n') i += 1;
      row.push(cell); cell = '';
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      if (rows.length > maxRows + 1) break;
      continue;
    }
    cell += ch;
    if (cell.length > 512) return [];
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.slice(0, maxRows + 1);
}

export function findNearbyFirmsDetections(csv, coordinates, options = {}) {
  const center = normalizeCoordinates(coordinates?.lat, coordinates?.lng);
  if (!center) return [];
  const rows = parseCsvRows(csv, options.maxRows ?? 500);
  if (rows.length < 2) return [];
  const headers = rows[0].map((value) => value.trim().toLowerCase());
  const index = (name) => headers.indexOf(name);
  const latIndex = index('latitude'), lngIndex = index('longitude');
  if (latIndex < 0 || lngIndex < 0) return [];
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const maxAgeMs = (Number.isFinite(options.maxAgeHours) ? Math.max(1, Math.min(168, options.maxAgeHours)) : 48) * 3_600_000;
  const radiusKm = Number.isFinite(options.radiusKm) ? Math.max(1, Math.min(200, options.radiusKm)) : 35;
  return rows.slice(1).flatMap((row, rowIndex) => {
    const point = normalizeCoordinates(row[latIndex], row[lngIndex]);
    if (!point) return [];
    const distanceKm = haversineKm(center, point);
    if (distanceKm === null || distanceKm > radiusKm) return [];
    const date = row[index('acq_date')] || '';
    const time = (row[index('acq_time')] || '0000').padStart(4, '0');
    const iso = date && /^\\d{4}-\\d{2}-\\d{2}$/.test(date) && /^\\d{4}$/.test(time)
      ? date + 'T' + time.slice(0, 2) + ':' + time.slice(2) + ':00Z' : null;
    if (iso && !withinWindow(iso, now, maxAgeMs)) return [];
    const confidence = clean(row[index('confidence')] || '', 20);
    const frp = Number(row[index('frp')]);
    return [{
      id: 'firms-' + rowIndex + '-' + point.lat.toFixed(4) + '-' + point.lng.toFixed(4),
      kind: 'NASA FIRMS',
      title: 'Satellite thermal anomaly',
      place: confidence ? 'Confidence: ' + confidence : 'Thermal detection',
      magnitude: Number.isFinite(frp) ? frp : null,
      occurredAt: iso ? new Date(Date.parse(iso)).toISOString() : '',
      distanceKm: Math.round(distanceKm * 10) / 10,
      url: 'https://firms.modaps.eosdis.nasa.gov/map/',
      coordinates: point,
    }];
  }).slice(0, 100);
}

export function classifyCrossSourceEvidence({ mediaDomains = 0, directGeoMatches = 0, sourcesAvailable = 0, eventType = 'other' } = {}) {
  if (directGeoMatches > 0) {
    return {
      grade: 'Documented',
      explanation: 'An independent authoritative geospatial feed contains a time- and location-matched observation. This documents that observation only; it does not prove every detail, attribution, or causation in the submitted claim.',
    };
  }
  if (mediaDomains >= 2) {
    return {
      grade: 'Plausible',
      explanation: 'Multiple distinct publisher domains report related material, but no matching independent geospatial observation was found. Syndication and shared upstream reporting have not been ruled out.',
    };
  }
  return {
    grade: 'Speculative',
    explanation: sourcesAvailable > 0
      ? 'The queried independent sources did not provide a matching geospatial observation. This is not proof that the claim is false; the event may be outside feed coverage, time windows, or location precision.'
      : 'Independent geospatial sources are unavailable or not configured. The claim remains unverified.',
  };
}
