import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { VESSEL_FEED_LIMITS, normalizeVesselFeed } from '../lib/map/vessel-feed.mjs';

const NOW = 1_798_483_200_000;

function feature({ lng = 24.94, lat = 60.16, properties = {} } = {}) {
  return {
    type: 'Feature',
    mmsi: 230044550,
    geometry: { type: 'Point', coordinates: [lng, lat] },
    properties: {
      mmsi: 230044550,
      sog: 10.7,
      cog: 326.6,
      heading: 325,
      navStat: 0,
      timestamp: 49,
      timestampExternal: NOW - 60_000,
      ...properties,
    },
  };
}

test('vessel normalizer keeps bounded public motion data and strips identifiers', () => {
  const feed = normalizeVesselFeed({ type: 'FeatureCollection', features: [feature()] }, NOW);
  assert.equal(feed.count, 1);
  assert.equal(feed.vessels[0].lat, 60.16);
  assert.equal(feed.vessels[0].lng, 24.94);
  assert.equal(feed.vessels[0].courseDeg, 327);
  assert.equal(feed.vessels[0].headingDeg, 325);
  assert.equal(feed.vessels[0].speedKnots, 10.7);
  assert.equal(feed.vessels[0].navStatus, 0);
  assert.equal(feed.observedAt, new Date(NOW - 60_000).toISOString());
  assert.equal('mmsi' in feed.vessels[0], false);
});

test('vessel normalizer honours AIS sentinel values instead of inventing motion', () => {
  const feed = normalizeVesselFeed({
    features: [feature({ properties: { sog: 102.3, cog: 360, heading: 511, navStat: 99 } })],
  }, NOW);
  assert.equal(feed.count, 1);
  assert.equal(feed.vessels[0].speedKnots, null);
  assert.equal(feed.vessels[0].courseDeg, null);
  assert.equal(feed.vessels[0].headingDeg, null);
  assert.equal(feed.vessels[0].navStatus, null);
});

test('vessel normalizer drops stale, future, out-of-coverage and untimestamped reports', () => {
  const feed = normalizeVesselFeed({
    features: [
      feature(),
      feature({ properties: { timestampExternal: NOW - 31 * 60_000 } }),
      feature({ properties: { timestampExternal: NOW - 121 * 60_000 } }),
      feature({ properties: { timestampExternal: NOW + 10 * 60_000 } }),
      feature({ lat: 31.95, lng: 35.91 }),
      feature({ properties: { timestampExternal: undefined } }),
    ],
  }, NOW);
  // 31-minute-old anchored report is kept but labelled recent, never live;
  // only >2h and future reports count as stale-dropped.
  assert.equal(feed.count, 2);
  assert.equal(feed.liveCount, 1);
  assert.equal(feed.recentCount, 1);
  assert.equal(feed.vessels[1].freshness, 'recent');
  assert.equal(feed.vessels[1].ageMinutes, 31);
  assert.equal(feed.staleDropped, 2);
});

test('vessel normalizer accepts ISO external timestamps and caps freshest first', () => {
  const features = Array.from({ length: 900 }, (_, index) => feature({
    properties: { timestampExternal: new Date(NOW - index * 1000).toISOString() },
  }));
  const feed = normalizeVesselFeed({ features }, NOW);
  assert.equal(feed.count, VESSEL_FEED_LIMITS.maxVessels);
  assert.equal(feed.capped, true);
  assert.equal(feed.vessels[0].observedAt, new Date(NOW).toISOString());
  assert.equal(VESSEL_FEED_LIMITS.refreshIntervalMs, 300_000);
  assert.throws(() => normalizeVesselFeed({}), /INVALID_DIGITRAFFIC_AIS_RESPONSE/);
});

test('vessel endpoint is a fixed Digitraffic query with attribution, cache and no persistence', () => {
  const route = readFileSync(new URL('../app/api/map/vessels/route.ts', import.meta.url), 'utf8');
  assert.match(route, /https:\/\/meri\.digitraffic\.fi\/api\/ais\/v1\/locations/);
  assert.match(route, /'Digitraffic-User': 'ForesightPaths\/2\.1\.6'/);
  assert.match(route, /'Accept-Encoding': 'gzip'/);
  assert.match(route, /CC-BY-4\.0/);
  assert.match(route, /Finnish waters and northern Baltic Sea/);
  assert.match(route, /global: false/);
  assert.match(route, /AbortSignal\.timeout\(UPSTREAM_TIMEOUT_MS\)/);
  assert.match(route, /s-maxage=/);
  assert.match(route, /feed\.count > 0/);
  assert.match(route, /'no-store'/);
  assert.doesNotMatch(route, /searchParams|get\('url'\)|http:\/\//);
  assert.doesNotMatch(route, /SUPABASE|service_role|\.insert\(|\.update\(|\.delete\(|\.rpc\(/);
});

test('map exposes opt-in Baltic AIS vessels without claiming global coverage', () => {
  const mapCanvas = readFileSync(new URL('../components/FullScreenMapCanvas.tsx', import.meta.url), 'utf8');
  const mapLibre = readFileSync(new URL('../components/MapLibreCanvas.tsx', import.meta.url), 'utf8');
  assert.match(mapCanvas, /vesselLayerEnabled/);
  assert.match(mapCanvas, /5 \* 60_000/);
  assert.match(mapCanvas, /\/api\/map\/vessels/);
  assert.match(mapCanvas, /Ships · Baltic AIS/);
  assert.match(mapCanvas, /Finnish\/Baltic waters only/);
  assert.match(mapCanvas, /Digitraffic · CC BY 4\.0/);
  assert.doesNotMatch(mapCanvas, /Ships · AIS offline/);
  assert.match(mapLibre, /fp-vessel-symbols/);
  assert.match(mapLibre, /Digitraffic · CC BY 4\.0/);
  assert.match(mapLibre, /AIS vessel \(Finnish\/Baltic waters only\)/);
});
