import test from 'node:test';
import assert from 'node:assert/strict';
import { findNearbyEonetEvents, parseCsvRows, findNearbyFirmsDetections, classifyCrossSourceEvidence } from '../lib/geospatial-crosscheck.mjs';

test('EONET matching requires fresh, nearby geocoded observations', () => {
  const now = Date.parse('2026-12-03T00:00:00Z');
  const events = [
    { id: 'near', title: 'Wildfire near Amman', categories: [{ title: 'Wildfires' }], geometry: [{ date: '2026-12-02T22:00:00Z', coordinates: [35.91, 31.95] }], link: 'https://eonet.gsfc.nasa.gov/event/near' },
    { id: 'far', title: 'Wildfire far away', categories: [{ title: 'Wildfires' }], geometry: [{ date: '2026-12-02T22:00:00Z', coordinates: [50, 40] }] },
    { id: 'old', title: 'Old wildfire', categories: [{ title: 'Wildfires' }], geometry: [{ date: '2026-10-01T00:00:00Z', coordinates: [35.91, 31.95] }] },
  ];
  const found = findNearbyEonetEvents(events, { lat: 31.95, lng: 35.91 }, { now, terms: ['wildfire'] });
  assert.equal(found.length, 1);
  assert.equal(found[0].id, 'eonet-near');
  assert.equal(found[0].distanceKm, 0);
});

test('CSV parser handles quoted commas and line endings', () => {
  assert.deepEqual(parseCsvRows('latitude,longitude,note\r\n31.9,35.9,"hot, bright"\n'), [
    ['latitude', 'longitude', 'note'], ['31.9', '35.9', 'hot, bright'],
  ]);
});

test('FIRMS detections are bounded by location and age', () => {
  const csv = 'latitude,longitude,acq_date,acq_time,confidence,frp\n31.95,35.91,2026-12-02,2300,high,12.4\n40,50,2026-12-02,2300,high,9\n';
  const found = findNearbyFirmsDetections(csv, { lat: 31.95, lng: 35.91 }, { now: Date.parse('2026-12-03T00:00:00Z') });
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'NASA FIRMS');
  assert.equal(found[0].magnitude, 12.4);
});

test('cross-source grading does not turn missing observations into proof of falsity', () => {
  assert.equal(classifyCrossSourceEvidence({ mediaDomains: 2 }).grade, 'Plausible');
  assert.equal(classifyCrossSourceEvidence({ mediaDomains: 0, sourcesAvailable: 2 }).grade, 'Speculative');
  assert.equal(classifyCrossSourceEvidence({ directGeoMatches: 1 }).grade, 'Documented');
});
