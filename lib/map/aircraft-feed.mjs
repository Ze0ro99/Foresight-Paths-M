const MAX_AIRCRAFT = 600;
// An ADS-B position is only "live" for minutes. A snapshot older than this
// (per-aircraft seen_pos, or the provider snapshot time when seen_pos is
// absent) is dropped rather than drawn as a current position — the failure
// mode behind a 24-31h-old snapshot being served with status "ok".
const MAX_POSITION_AGE_MS = 5 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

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

/**
 * Provider snapshot time in ms, or null when missing/invalid. Never falls
 * back to "now": an untimestamped snapshot must not be presented as fresh.
 */
function providerTimeMs(value) {
  const numeric = finiteNumber(value);
  if (numeric === null || numeric <= 0) return null;
  const timestampMs = numeric < 1_000_000_000_000 ? numeric * 1000 : numeric;
  return Number.isFinite(timestampMs) ? timestampMs : null;
}

/**
 * Deliberately returns location and motion only. Flight number, registration,
 * ICAO hex, squawk and raw provider flags never leave the server.
 *
 * Known military, PIA and LADD records are omitted using the provider's
 * military/privacy flags when supplied.
 *
 * Freshness is explicit: `freshness` is 'live' only when the provider
 * snapshot itself is within MAX_POSITION_AGE_MS; otherwise it is 'stale'
 * and every position is dropped (counted in `staleDropped`). Individual
 * aircraft whose position report (seen_pos seconds before the snapshot)
 * is older than the bound are dropped even inside a fresh snapshot.
 */
export function normalizeAircraftFeed(payload, nowMs = Date.now()) {
  // adsb.lol returns `ac`; the adsb.fi open-data fallback returns the same
  // readsb record shape under `aircraft` with `now` in epoch seconds
  // (providerTimeMs already handles both units).
  const records = isRecord(payload)
    ? (Array.isArray(payload.ac) ? payload.ac : payload.aircraft)
    : null;
  if (!Array.isArray(records)) {
    throw new TypeError('INVALID_ADSB_LOL_RESPONSE');
  }

  const snapshotMs = providerTimeMs(payload.now ?? payload.ctime);
  const snapshotAgeMs = snapshotMs === null ? null : nowMs - snapshotMs;
  const snapshotStale =
    snapshotMs === null ||
    snapshotAgeMs > MAX_POSITION_AGE_MS ||
    snapshotAgeMs < -MAX_FUTURE_SKEW_MS;
  const observedAt = snapshotMs === null ? null : new Date(snapshotMs).toISOString();

  const candidates = [];
  let staleDropped = 0;

  // No pre-sort input slice and no first-come cap: truncating in
  // provider order buried fresh aircraft beyond the boundary under
  // whatever the provider happened to list first. Every valid fresh
  // position competes, freshest first, for the bounded cap.
  for (let index = 0; index < records.length; index += 1) {
    const item = records[index];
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

    if (snapshotStale) {
      staleDropped += 1;
      continue;
    }

    // seen_pos is seconds since this aircraft's position was last received.
    const seenPosSeconds = finiteNumber(item.seen_pos);
    const positionMs = seenPosSeconds !== null && seenPosSeconds >= 0
      ? snapshotMs - seenPosSeconds * 1000
      : snapshotMs;
    if (nowMs - positionMs > MAX_POSITION_AGE_MS || positionMs > nowMs + MAX_FUTURE_SKEW_MS) {
      staleDropped += 1;
      continue;
    }

    const barometricAltitude = item.alt_baro === 'ground' ? null : finiteNumber(item.alt_baro);
    const geometricAltitude = finiteNumber(item.alt_geom);
    const groundSpeed = finiteNumber(item.gs);
    const altitudeFt = barometricAltitude ?? geometricAltitude;

    candidates.push({
      lat,
      lng,
      track: track === 360 ? 0 : track,
      altitudeFt: altitudeFt !== null && altitudeFt >= -1500 && altitudeFt <= 65000
        ? Math.round(altitudeFt / 100) * 100
        : null,
      speedKnots: groundSpeed !== null && groundSpeed >= 0 && groundSpeed <= 900
        ? Math.round(groundSpeed / 5) * 5
        : null,
      positionMs,
    });
  }

  candidates.sort((a, b) => b.positionMs - a.positionMs);
  const capped = candidates.length > MAX_AIRCRAFT;
  const aircraft = candidates.slice(0, MAX_AIRCRAFT).map((candidate, index) => ({
    id: 'aircraft-' + index,
    lat: candidate.lat,
    lng: candidate.lng,
    track: candidate.track,
    altitudeFt: candidate.altitudeFt,
    speedKnots: candidate.speedKnots,
    observedAt: new Date(candidate.positionMs).toISOString(),
  }));

  return {
    aircraft,
    count: aircraft.length,
    observedAt,
    freshness: snapshotStale ? 'stale' : 'live',
    ageSeconds: snapshotAgeMs === null ? null : Math.max(0, Math.round(snapshotAgeMs / 1000)),
    staleDropped,
    capped,
  };
}

export const AIRCRAFT_FEED_LIMITS = Object.freeze({
  maxAircraft: MAX_AIRCRAFT,
  maxRadiusNm: 250,
  maxPositionAgeMs: MAX_POSITION_AGE_MS,
  refreshIntervalMs: 5 * 60 * 1000,
});
