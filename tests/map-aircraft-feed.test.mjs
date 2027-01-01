import assert from 'node:assert/strict';
import test from 'node:test';
import { AIRCRAFT_FEED_LIMITS, normalizeAircraftFeed } from '../lib/map/aircraft-feed.mjs';
import { AIRCRAFT_HEADING_VECTOR_LIMITS, buildAircraftHeadingVector, buildAircraftHeadingVectorFeatures } from '../lib/map/aircraft-heading-vectors.mjs';

test('aircraft normalizer keeps bounded public position data and removes known military/privacy-flagged records', () => {
  const feed = normalizeAircraftFeed({
    now: 1_798_483_200_000,
    ac: [
      { hex: 'abcdef', lat: 31.95, lon: 35.91, track: 90, alt_baro: 32000, gs: 430, dbFlags: 0, flight: 'CALL123', r: 'N12345' },
      { hex: 'military1', lat: 32, lon: 36, track: 180, dbFlags: 1 },
      { hex: 'pia00001', lat: 33, lon: 36, track: 180, dbFlags: 4 },
      { hex: 'ladd0001', lat: 34, lon: 36, track: 180, dbFlags: 8 },
      { hex: 'invalid', lat: 95, lon: 181, track: 720 },
    ],
  }, 1_798_483_200_000);

  assert.equal(feed.count, 1);
  assert.equal(feed.aircraft[0].lat, 31.95);
  assert.equal(feed.aircraft[0].lng, 35.91);
  assert.equal(feed.aircraft[0].track, 90);
  assert.equal(feed.aircraft[0].altitudeFt, 32000);
  assert.equal(feed.aircraft[0].speedKnots, 430);
  assert.equal('flight' in feed.aircraft[0], false);
  assert.equal('registration' in feed.aircraft[0], false);
  assert.equal('hex' in feed.aircraft[0], false);
});

test('aircraft normalizer rejects unknown payloads and exposes fixed resource limits', () => {
  assert.throws(() => normalizeAircraftFeed({}), /INVALID_ADSB_LOL_RESPONSE/);
  assert.equal(AIRCRAFT_FEED_LIMITS.maxAircraft, 600);
  assert.equal(AIRCRAFT_FEED_LIMITS.maxRadiusNm, 250);
  assert.equal(AIRCRAFT_FEED_LIMITS.refreshIntervalMs, 300_000);
  assert.equal(AIRCRAFT_FEED_LIMITS.maxPositionAgeMs, 300_000);
});

test('aircraft normalizer caps output and keeps only bounded motion measurements', () => {
  const ac = Array.from({ length: 800 }, (_, index) => ({
    lat: 30 + (index % 20) / 100,
    lon: 35 + (index % 20) / 100,
    track: 360,
    alt_baro: 'ground',
    alt_geom: 100,
    gs: 10000,
  }));
  const feed = normalizeAircraftFeed({ now: 1_798_483_200_000, ac }, 1_798_483_200_000);
  assert.equal(feed.count, 600);
  assert.equal(feed.capped, true);
  assert.equal(feed.aircraft[0].track, 0);
  assert.equal(feed.aircraft[0].altitudeFt, 100);
  assert.equal(feed.aircraft[0].speedKnots, null);
});


function haversineKm(a, b) {
  const radians = (value) => (value * Math.PI) / 180;
  const dLat = radians(b[1] - a[1]);
  const dLng = radians(b[0] - a[0]);
  const lat1 = radians(a[1]);
  const lat2 = radians(b[1]);
  const q = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(q), Math.sqrt(1 - q));
}

test('ADS-B heading vector is a short two-minute projection, not a filed airline route', () => {
  const vector = buildAircraftHeadingVector({
    id: 'civil-1', lat: 31.95, lng: 35.91, track: 90, speedKnots: 240,
  });
  assert.ok(vector);
  assert.equal(vector.geometry.type, 'LineString');
  assert.equal(vector.properties.layer, 'aircraft-heading');
  assert.equal(vector.properties.horizonMinutes, 2);
  assert.equal(vector.properties.speedEstimated, false);
  assert.match(vector.properties.name, /not a filed route/i);
  const distance = haversineKm(
    vector.geometry.coordinates[0],
    vector.geometry.coordinates[1],
  );
  assert.ok(distance > 14.7 && distance < 14.9, `unexpected two-minute distance: ${distance}`);
});

test('heading vectors cap the projected distance and reject implausible or stationary speed', () => {
  const high = buildAircraftHeadingVector({
    id: 'fast', lat: 31.95, lng: 35.91, track: 0, speedKnots: 900,
  });
  assert.ok(high);
  const maxDistance = haversineKm(high.geometry.coordinates[0], high.geometry.coordinates[1]);
  assert.ok(maxDistance <= AIRCRAFT_HEADING_VECTOR_LIMITS.maximumDistanceKm + 0.001);
  assert.equal(buildAircraftHeadingVector({
    id: 'ground', lat: 31.95, lng: 35.91, track: 90, speedKnots: 0,
  }), null);
  assert.equal(buildAircraftHeadingVector({
    id: 'too-fast', lat: 31.95, lng: 35.91, track: 90, speedKnots: 901,
  }), null);
});

test('heading vectors reject invalid coordinates and headings', () => {
  for (const point of [
    { id: 'bad-lat', lat: 91, lng: 0, track: 90, speedKnots: 200 },
    { id: 'bad-lng', lat: 0, lng: 181, track: 90, speedKnots: 200 },
    { id: 'bad-track-low', lat: 0, lng: 0, track: -1, speedKnots: 200 },
    { id: 'bad-track-high', lat: 0, lng: 0, track: 361, speedKnots: 200 },
  ]) assert.equal(buildAircraftHeadingVector(point), null);
});

test('heading vectors split at the antimeridian rather than drawing across the globe', () => {
  const vector = buildAircraftHeadingVector({
    id: 'dateline', lat: 0, lng: 179.99, track: 90, speedKnots: 240,
  });
  assert.ok(vector);
  assert.equal(vector.geometry.type, 'MultiLineString');
  for (const segment of vector.geometry.coordinates) {
    assert.ok(Math.abs(segment[1][0] - segment[0][0]) <= 180);
  }
});

test('missing speed is visibly marked as estimated and the vector list is bounded', () => {
  const estimated = buildAircraftHeadingVector({
    id: 'unknown-speed', lat: 31.95, lng: 35.91, track: 90, speedKnots: null,
  });
  assert.ok(estimated);
  assert.equal(estimated.properties.speedEstimated, true);
  assert.match(estimated.properties.name, /estimated speed/i);

  const points = Array.from({ length: 450 }, (_, index) => ({
    id: String(index), lat: 30, lng: 35, track: 0, speedKnots: 240,
  }));
  const before = points[0];
  const features = buildAircraftHeadingVectorFeatures(points);
  assert.equal(features.length, AIRCRAFT_HEADING_VECTOR_LIMITS.maxVectors);
  assert.equal(points[0], before);
});
