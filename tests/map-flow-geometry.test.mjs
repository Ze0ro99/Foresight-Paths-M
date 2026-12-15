import test from "node:test";
import assert from "node:assert/strict";
import { buildGreatCircleSegments } from "../lib/map-flow-geometry.mjs";

test("great-circle geometry preserves its source endpoints and samples a curved path", () => {
  const segments = buildGreatCircleSegments(
    { lat: 35.7, lng: 139.7 },
    { lat: 37.8, lng: -122.4 },
    32,
  );
  assert.equal(segments.length, 2);
  assert.equal(segments[0].length + segments[1].length, 34);
  assert.ok(Math.abs(segments[0][0][0] - 139.7) < 1e-6);
  assert.ok(Math.abs(segments[0][0][1] - 35.7) < 1e-6);
  assert.ok(Math.abs(segments[1].at(-1)[0] + 122.4) < 1e-6);
  assert.ok(Math.abs(segments[1].at(-1)[1] - 37.8) < 1e-6);
  assert.ok(segments.some(segment => segment.some(point => Math.abs(point[1] - 35.7) > 0.25)));
});

test("antimeridian crossings split into map-safe segments rather than drawing across the globe", () => {
  const segments = buildGreatCircleSegments(
    { lat: 10, lng: 170 },
    { lat: 10, lng: -170 },
    24,
  );
  assert.equal(segments.length, 2);
  assert.equal(segments[0].at(-1)[0], 180);
  assert.equal(segments[1][0][0], -180);
  for (const segment of segments) {
    assert.ok(segment.length >= 2);
    for (let index = 1; index < segment.length; index += 1) {
      assert.ok(Math.abs(segment[index][0] - segment[index - 1][0]) <= 180);
    }
  }
});

test("exact antipodal endpoints use a deterministic spherical great-circle path", () => {
  const segments = buildGreatCircleSegments(
    { lat: 0, lng: 0 },
    { lat: 0, lng: 180 },
    32,
  );
  assert.equal(segments.length, 1);
  assert.equal(segments[0].length, 33);
  assert.ok(Math.abs(segments[0][0][0]) < 1e-6);
  assert.ok(Math.abs(segments[0][0][1]) < 1e-6);
  assert.ok(Math.abs(Math.abs(segments[0].at(-1)[0]) - 180) < 1e-6);
  assert.ok(Math.abs(segments[0].at(-1)[1]) < 1e-6);
  assert.ok(segments[0].some(point => Math.abs(point[1]) > 80));
  assert.ok(segments[0].every(point => Number.isFinite(point[0]) && Number.isFinite(point[1])));
});

test("geometry rejects missing or out-of-range coordinates", () => {
  assert.deepEqual(buildGreatCircleSegments(null, { lat: 0, lng: 0 }), []);
  assert.deepEqual(buildGreatCircleSegments({ lat: 91, lng: 0 }, { lat: 0, lng: 0 }), []);
  assert.deepEqual(buildGreatCircleSegments({ lat: 0, lng: 181 }, { lat: 0, lng: 0 }), []);
});

test("sample count is bounded to keep dense map layers inexpensive", () => {
  const tooFew = buildGreatCircleSegments({ lat: 0, lng: 0 }, { lat: 0, lng: 90 }, 0);
  const tooMany = buildGreatCircleSegments({ lat: 0, lng: 0 }, { lat: 0, lng: 90 }, 1000);
  assert.equal(tooFew[0].length, 3);
  assert.equal(tooMany[0].length, 129);
});
