import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const route = readFileSync(new URL('../app/api/map/aircraft/route.ts', import.meta.url), 'utf8');
const map = readFileSync(new URL('../components/MapLibreCanvas.tsx', import.meta.url), 'utf8');

test('aircraft endpoint is restricted to the public ADSB provider and fixed point-radius query', () => {
  assert.match(route, /https:\/\/api\.adsb\.lol\/v2\/point/);
  assert.match(route, /MAX_RADIUS_NM = 250/);
  assert.match(route, /validCoordinate\(params\.get\('lat'\)/);
  assert.match(route, /validCoordinate\(params\.get\('lon'\)/);
  assert.doesNotMatch(route, /new URL\(params|get\('url'\)|http:\/\//);
});

test('aircraft endpoint uses a bounded timeout, shared cache and no persistence', () => {
  assert.match(route, /AbortSignal\.timeout\(UPSTREAM_TIMEOUT_MS\)/);
  assert.match(route, /revalidate: SHARED_CACHE_SECONDS/);
  assert.match(route, /s-maxage=/);
  assert.match(route, /SHARED_CACHE_SECONDS = 300/);
  assert.doesNotMatch(route, /1800/);
  assert.doesNotMatch(route, /SUPABASE|service_role|\.insert\(|\.update\(|\.delete\(|\.rpc\(/);
});


test('map draws bounded ADS-B heading indicators only when the aircraft layer is selected', () => {
  assert.match(map, /buildAircraftHeadingVectorFeatures/);
  assert.match(map, /showAircraft \? buildAircraftHeadingVectorFeatures\(aircraft\)/);
  assert.match(map, /\[subseaCables, showInfrastructure, aircraft, showAircraft\]/);
  assert.match(map, /fp-aircraft-heading-core/);
  assert.match(map, /\['==', \['get', 'layer'\], 'aircraft-heading'\]/);
  assert.match(map, /fp-aircraft-heading-glow/);
  assert.match(map, /not filed airline routes/);
});
