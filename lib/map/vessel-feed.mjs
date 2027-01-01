const MAX_VESSELS = 800;
const LIVE_OBSERVATION_AGE_MS = 30 * 60 * 1000;
// Anchored/moored vessels report AIS far less often than underway ones, so a
// report up to two hours old is still shown — but labelled "recent", never
// "live", with its real observation time. Older than that is dropped.
const MAX_OBSERVATION_AGE_MS = 2 * 60 * 60 * 1000;
// Tight future bound: snapshot age/freshness derive from the newest
// report, so one report stamped minutes in the future would mask an
// otherwise stale snapshot as age 0 / live. AIS shore timestamps are
// normally seconds old; 60s covers clock skew without the mask.
const MAX_FUTURE_SKEW_MS = 60 * 1000;

// Digitraffic shore stations hear Finnish waters and the northern Baltic.
// Anything outside this broad box is not part of the advertised coverage and
// is dropped instead of being presented as a wider (let alone global) feed.
const COVERAGE_BOUNDS = Object.freeze({
  minLat: 53.5,
  maxLat: 70,
  minLng: 9,
  maxLng: 33,
});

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

function observationTimeMs(value) {
  const numeric = finiteNumber(value);
  if (numeric !== null && numeric > 0) {
    return numeric < 1_000_000_000_000 ? numeric * 1000 : numeric;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Normalize the Digitraffic (Fintraffic) AIS GeoJSON snapshot.
 *
 * Deliberately returns position and motion only: MMSI and every other
 * vessel identifier stay on the server, mirroring the aircraft adapter.
 * AIS sentinel values are honoured (sog 102.3, cog 360 and heading 511 all
 * mean "not available") and stale reports are dropped, because the upstream
 * snapshot can contain last-known positions far older than "live". A report
 * without a trustworthy external timestamp is never presented as current.
 */
export function normalizeVesselFeed(payload, nowMs = Date.now()) {
  if (!isRecord(payload) || !Array.isArray(payload.features)) {
    throw new TypeError('INVALID_DIGITRAFFIC_AIS_RESPONSE');
  }

  const candidates = [];
  let staleDropped = 0;
  // No pre-sort input slice: truncating the provider array before the
  // freshest-first sort buried every fresh vessel beyond the slice
  // boundary under older rows that happened to come first.
  for (const feature of payload.features) {
    if (!isRecord(feature) || !isRecord(feature.geometry) || !isRecord(feature.properties)) continue;
    const coordinates = feature.geometry.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2) continue;

    const lng = finiteNumber(coordinates[0]);
    const lat = finiteNumber(coordinates[1]);
    if (
      lat === null || lng === null ||
      lat < COVERAGE_BOUNDS.minLat || lat > COVERAGE_BOUNDS.maxLat ||
      lng < COVERAGE_BOUNDS.minLng || lng > COVERAGE_BOUNDS.maxLng
    ) continue;

    const observedMs = observationTimeMs(feature.properties.timestampExternal);
    if (observedMs === null) continue;
    if (observedMs < nowMs - MAX_OBSERVATION_AGE_MS || observedMs > nowMs + MAX_FUTURE_SKEW_MS) {
      staleDropped += 1;
      continue;
    }

    const sog = finiteNumber(feature.properties.sog);
    const cog = finiteNumber(feature.properties.cog);
    const heading = finiteNumber(feature.properties.heading);
    const navStat = finiteNumber(feature.properties.navStat);

    candidates.push({
      lat,
      lng,
      courseDeg: cog !== null && cog >= 0 && cog < 360 ? Math.round(cog) : null,
      headingDeg: heading !== null && heading >= 0 && heading < 360 ? Math.round(heading) : null,
      speedKnots: sog !== null && sog >= 0 && sog <= 60 ? Math.round(sog * 10) / 10 : null,
      navStatus: navStat !== null && Number.isInteger(navStat) && navStat >= 0 && navStat <= 15
        ? navStat
        : null,
      observedMs,
      freshness: nowMs - observedMs <= LIVE_OBSERVATION_AGE_MS ? 'live' : 'recent',
      ageMinutes: Math.max(0, Math.round((nowMs - observedMs) / 60_000)),
    });
  }

  // Freshest first so the cap never keeps stale rows over current ones.
  candidates.sort((a, b) => b.observedMs - a.observedMs);
  const capped = candidates.length > MAX_VESSELS;
  const vessels = candidates.slice(0, MAX_VESSELS).map((vessel, index) => ({
    id: 'vessel-' + index,
    lat: vessel.lat,
    lng: vessel.lng,
    courseDeg: vessel.courseDeg,
    headingDeg: vessel.headingDeg,
    speedKnots: vessel.speedKnots,
    navStatus: vessel.navStatus,
    observedAt: new Date(vessel.observedMs).toISOString(),
    freshness: vessel.freshness,
    ageMinutes: vessel.ageMinutes,
  }));

  const newestObservedMs = vessels.length > 0 ? Date.parse(vessels[0].observedAt) : null;
  return {
    vessels,
    count: vessels.length,
    liveCount: vessels.filter((vessel) => vessel.freshness === 'live').length,
    recentCount: vessels.filter((vessel) => vessel.freshness === 'recent').length,
    capped,
    staleDropped,
    observedAt: vessels.length > 0 ? vessels[0].observedAt : null,
    oldestObservedAt: vessels.length > 0 ? vessels[vessels.length - 1].observedAt : null,
    // Snapshot-level freshness from the newest report itself, never from
    // fetch time: 'live' only inside the live window, 'recent' inside
    // the two-hour bound, 'empty' when nothing survived.
    freshness: newestObservedMs === null
      ? 'empty'
      : nowMs - newestObservedMs <= LIVE_OBSERVATION_AGE_MS ? 'live' : 'recent',
    ageSeconds: newestObservedMs === null
      ? null
      : Math.max(0, Math.round((nowMs - newestObservedMs) / 1000)),
  };
}

export const VESSEL_FEED_LIMITS = Object.freeze({
  maxVessels: MAX_VESSELS,
  liveObservationAgeMs: LIVE_OBSERVATION_AGE_MS,
  maxObservationAgeMs: MAX_OBSERVATION_AGE_MS,
  refreshIntervalMs: 5 * 60 * 1000,
  coverageBounds: COVERAGE_BOUNDS,
});
