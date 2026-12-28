import assert from 'node:assert/strict';
import test from 'node:test';
import { AIRCRAFT_FEED_LIMITS, normalizeAircraftFeed } from '../lib/map/aircraft-feed.mjs';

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
  assert.equal(AIRCRAFT_FEED_LIMITS.refreshIntervalMs, 1_800_000);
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
