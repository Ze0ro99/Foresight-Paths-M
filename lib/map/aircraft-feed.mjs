const MAX_AIRCRAFT = 600;

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function finiteNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizeProviderTime(value, fallbackMs) {
  const numeric = finiteNumber(value);
  if (numeric === null || numeric <= 0) return new Date(fallbackMs).toISOString();
  const timestampMs = numeric < 1_000_000_000_000 ? numeric * 1000 : numeric;
  return Number.isFinite(timestampMs) ? new Date(timestampMs).toISOString() : new Date(fallbackMs).toISOString();
}

/**
 * Deliberately returns location and motion only. Flight number, registration,
 * ICAO hex, squawk and raw provider flags never leave the server.
 *
 * Known military, PIA and LADD records are omitted using the provider's
 * military/privacy flags when supplied.
 */
export function normalizeAircraftFeed(payload, nowMs = Date.now()) {
  if (!isRecord(payload) || !Array.isArray(payload.ac)) {
    throw new TypeError('INVALID_ADSB_LOL_RESPONSE');
  }

  const observedAt = normalizeProviderTime(payload.now ?? payload.ctime, nowMs);
  const aircraft = [];
  const input = payload.ac.slice(0, 4000);

  for (let index = 0; index < input.length && aircraft.length < MAX_AIRCRAFT; index += 1) {
    const item = input[index];
    if (!isRecord(item)) continue;

    const flags = finiteNumber(item.dbFlags ?? item.dbflags);
    const knownMilitary = item.mil === true || item.military === true || (flags !== null && (flags & 1) !== 0);
    const privacyRestricted = item.pia === true || item.ladd === true || (flags !== null && (flags & 12) !== 0);
    if (knownMilitary || privacyRestricted) continue;

    const lat = finiteNumber(item.lat);
    const lng = finiteNumber(item.lon ?? item.lng);
    const track = finiteNumber(item.track);
    if (
      lat === null || lng === null || track === null ||
      lat < -90 || lat > 90 || lng < -180 || lng > 180 ||
      track < 0 || track > 360
    ) continue;

    const barometricAltitude = item.alt_baro === 'ground' ? null : finiteNumber(item.alt_baro);
    const geometricAltitude = finiteNumber(item.alt_geom);
    const groundSpeed = finiteNumber(item.gs);
    const altitudeFt = barometricAltitude ?? geometricAltitude;

    aircraft.push({
      id: 'aircraft-' + aircraft.length,
      lat,
      lng,
      track: track === 360 ? 0 : track,
      altitudeFt: altitudeFt !== null && altitudeFt >= -1500 && altitudeFt <= 65000
        ? Math.round(altitudeFt / 100) * 100
        : null,
      speedKnots: groundSpeed !== null && groundSpeed >= 0 && groundSpeed <= 900
        ? Math.round(groundSpeed / 5) * 5
        : null,
      observedAt,
    });
  }

  return {
    aircraft,
    count: aircraft.length,
    observedAt,
    capped: input.length > MAX_AIRCRAFT,
  };
}

export const AIRCRAFT_FEED_LIMITS = Object.freeze({
  maxAircraft: MAX_AIRCRAFT,
  maxRadiusNm: 250,
  refreshIntervalMs: 30 * 60 * 1000,
});
