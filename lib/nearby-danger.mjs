/**
 * Nearby-danger signals: is a confirmed live event close to *this* user?
 *
 * Privacy contract: the user's coordinates are used only in memory, on
 * their own device, to compute distances. They are never stored, never
 * sent to a server, and never echoed back in the result — the output
 * carries the event and its distance, not the user's position. Location
 * is requested only when the user explicitly enables it in the UI.
 *
 * Honesty contract: this is proximity to an event that already happened
 * (or a provider alert area), not a prediction that the user will be hit.
 * Radii are conservative awareness bands scaled by magnitude/alert level,
 * labelled as such; official local warnings always take precedence.
 */

const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

export const NEARBY_DANGER = Object.freeze({
  // Awareness radius (km) by seismic magnitude; GDACS by alert level.
  seismicRadiiKm: Object.freeze([
    { minMagnitude: 6.0, radiusKm: 500 },
    { minMagnitude: 5.5, radiusKm: 300 },
    { minMagnitude: 5.0, radiusKm: 200 },
    { minMagnitude: 4.5, radiusKm: 100 },
    { minMagnitude: 0, radiusKm: 50 },
  ]),
  gdacsRadiiKm: Object.freeze({ red: 300, orange: 150, green: 75 }),
  // NOAA NWS alert-area centroid radii by provider severity. The pin is an
  // area centroid, so radii stay generous awareness bands, not impact zones.
  noaaRadiiKm: Object.freeze({ extreme: 200, severe: 150, moderate: 75 }),
  eonetRadiusKm: 100,
  // A minor event stops being "live danger" quickly; a prominent one stays
  // relevant while aftershocks/alerts continue.
  maxAgeHours: Object.freeze({ prominent: 168, standard: 72, minor: 24 }),
  watchRadiusFactor: 1.5,
});

function parseClock(now) {
  const value = now instanceof Date ? now.getTime() : typeof now === 'string' ? Date.parse(now) : Number(now);
  if (!Number.isFinite(value)) throw new TypeError('A valid danger clock is required');
  return value;
}

function validLatLng(lat, lng) {
  return typeof lat === 'number' && typeof lng === 'number'
    && Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  if (!validLatLng(lat1, lng1) || !validLatLng(lat2, lng2)) return null;
  const radians = (value) => value * Math.PI / 180;
  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function awarenessRadiusKm(record) {
  if (record.category === 'seismic' && typeof record.magnitude === 'number') {
    return NEARBY_DANGER.seismicRadiiKm.find((row) => record.magnitude >= row.minMagnitude).radiusKm;
  }
  const label = typeof record.severityLabel === 'string' ? record.severityLabel.toUpperCase() : '';
  if (label.includes('EXTREME')) return NEARBY_DANGER.noaaRadiiKm.extreme;
  if (label.includes('SEVERE')) return NEARBY_DANGER.noaaRadiiKm.severe;
  if (label.includes('MODERATE')) return NEARBY_DANGER.noaaRadiiKm.moderate;
  if (label.includes('RED')) return NEARBY_DANGER.gdacsRadiiKm.red;
  if (label.includes('ORANGE')) return NEARBY_DANGER.gdacsRadiiKm.orange;
  if (label.includes('GREEN')) return NEARBY_DANGER.gdacsRadiiKm.green;
  return NEARBY_DANGER.eonetRadiusKm;
}

function maxAgeHours(record) {
  if (record.category === 'seismic' && typeof record.magnitude === 'number') {
    if (record.magnitude >= 5.5) return NEARBY_DANGER.maxAgeHours.prominent;
    if (record.magnitude >= 4.5) return NEARBY_DANGER.maxAgeHours.standard;
    return NEARBY_DANGER.maxAgeHours.minor;
  }
  const label = typeof record.severityLabel === 'string' ? record.severityLabel.toUpperCase() : '';
  return label.includes('RED') || label.includes('ORANGE')
    || label.includes('EXTREME') || label.includes('SEVERE')
    ? NEARBY_DANGER.maxAgeHours.prominent
    : NEARBY_DANGER.maxAgeHours.standard;
}

/**
 * Assess archive/live records against a position held only in memory.
 * Returns alerts sorted by severity then distance:
 *   critical — well inside the awareness radius of a strong/fresh event
 *   warning  — inside the awareness radius
 *   watch    — within 1.5× the radius
 * Each alert: { key, id, title, sourceLabel, category, magnitude,
 * severityLabel, occurredAtIso, url, distanceKm, radiusKm, level }.
 * The user's coordinates are deliberately absent from the output.
 */
export function assessNearbyDanger(records, position, now = Date.now()) {
  if (!position || !validLatLng(position.lat, position.lng)) return [];
  const nowMs = parseClock(now);
  const alerts = [];
  for (const record of Array.isArray(records) ? records : []) {
    if (!record || typeof record !== 'object' || !validLatLng(record.lat, record.lng)) continue;
    const occurredMs = Date.parse(record.occurredAtIso || '');
    if (!Number.isFinite(occurredMs) || occurredMs > nowMs + MAX_FUTURE_SKEW_MS) continue;
    const ageHours = Math.max(0, (nowMs - occurredMs) / 3600000);
    if (ageHours > maxAgeHours(record)) continue;
    const distanceKm = haversineKm(position.lat, position.lng, record.lat, record.lng);
    if (distanceKm === null) continue;
    const radiusKm = awarenessRadiusKm(record);
    if (distanceKm > radiusKm * NEARBY_DANGER.watchRadiusFactor) continue;
    const strong = (record.category === 'seismic' && record.magnitude >= 5.5)
      || (typeof record.severityLabel === 'string'
        && (record.severityLabel.toUpperCase().includes('RED')
          || record.severityLabel.toUpperCase().includes('EXTREME')));
    const level = distanceKm <= radiusKm * 0.4 && strong && ageHours <= 24
      ? 'critical'
      : distanceKm <= radiusKm
        ? 'warning'
        : 'watch';
    alerts.push({
      key: record.key || `${record.source || 'unknown'}:${record.id || ''}`,
      id: record.id || '',
      title: record.title || '',
      sourceLabel: record.sourceLabel || record.source || '',
      category: record.category || 'natural_hazard',
      magnitude: typeof record.magnitude === 'number' ? record.magnitude : null,
      severityLabel: record.severityLabel || '',
      occurredAtIso: new Date(occurredMs).toISOString(),
      url: typeof record.url === 'string' ? record.url : null,
      distanceKm: Math.round(distanceKm),
      radiusKm,
      level,
    });
  }
  const rank = { critical: 0, warning: 1, watch: 2 };
  return alerts.sort((a, b) => rank[a.level] - rank[b.level] || a.distanceKm - b.distanceKm);
}
