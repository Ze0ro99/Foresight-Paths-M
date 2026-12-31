import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DISASTER_ARCHIVE_MAX_RECORDS,
  DISASTER_ARCHIVE_STORAGE_KEY,
  loadDisasterArchive,
  mergeDisasterArchive,
  parseDisasterArchive,
  saveDisasterArchive,
  serializeDisasterArchive,
  toDisasterArchiveRecord,
} from '../lib/disaster-archive.mjs';
import {
  buildAftershockClock,
  buildAftershockClocks,
  SEISMIC_OUTLOOK_DISCLAIMER,
  SEISMIC_OUTLOOK_MODEL,
} from '../lib/seismic-outlook.mjs';
import { assessNearbyDanger, haversineKm } from '../lib/nearby-danger.mjs';

// Documented case: USGS us7000u9hv, M6.0, 144 km S of Boyolangu, Indonesia,
// 2026-12-31T02:17:00Z (the quake Ka reported missing in phase 13).
const NOW = Date.parse('2026-12-31T12:00:00.000Z');
const indonesiaSignal = {
  id: 'usgs-us7000u9hv',
  source: 'USGS_Seismic',
  category: 'seismic',
  title: 'M 6.0 - 144 km S of Boyolangu, Indonesia',
  locationName: '144 km S of Boyolangu, Indonesia',
  lat: -9.4194,
  lng: 111.8264,
  magnitudeOrSeverity: 6.0,
  severityLabel: 'M6',
  publishedAtIso: '2026-12-31T02:17:00.127Z',
  occurredAtIso: '2026-12-31T02:17:00.127Z',
  observedAtIso: '2026-12-31T11:15:00.000Z',
  url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000u9hv',
};
const gdacsSignal = {
  id: 'gdacs-1581001-1',
  source: 'GDACS',
  category: 'natural_hazard',
  title: 'Tropical cyclone example',
  locationName: 'Example coast',
  lat: 15,
  lng: 120,
  magnitudeOrSeverity: 0,
  severityLabel: 'GDACS ORANGE alert',
  publishedAtIso: '2026-12-30T00:00:00.000Z',
  occurredAtIso: '2026-12-30T00:00:00.000Z',
  observedAtIso: '2026-12-31T11:15:00.000Z',
  url: 'https://www.gdacs.org/report.aspx?eventid=1581001&eventtype=TC',
};

test('archive records keep source, time, magnitude/severity and provider link', () => {
  const [quake, cyclone] = mergeDisasterArchive([], [gdacsSignal, indonesiaSignal], NOW);
  assert.equal(quake.id, 'usgs-us7000u9hv');
  assert.equal(quake.sourceLabel, 'USGS Earthquake Hazards Program');
  assert.equal(quake.magnitude, 6.0);
  assert.equal(quake.occurredAtIso, '2026-12-31T02:17:00.127Z');
  assert.equal(quake.url, indonesiaSignal.url);
  assert.equal(cyclone.magnitude, null); // provider severity, never an invented magnitude
  assert.equal(cyclone.severityLabel, 'GDACS ORANGE alert');
});

test('disasters do not disappear when the live feed window moves on', () => {
  const witnessed = mergeDisasterArchive([], [indonesiaSignal], NOW);
  // A week later the feed no longer carries it; merging an empty/new feed
  // must keep the documented record, and it must survive a storage round-trip.
  const weekLater = NOW + 7 * 86400000;
  const kept = mergeDisasterArchive(witnessed, [], weekLater);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].firstArchivedAtIso, witnessed[0].firstArchivedAtIso);
  const restored = parseDisasterArchive(serializeDisasterArchive(kept, weekLater), weekLater);
  assert.deepEqual(restored.map((r) => r.key), kept.map((r) => r.key));
  const monthLater = mergeDisasterArchive(restored, [], NOW + 45 * 86400000);
  assert.equal(monthLater.length, 1); // no age expiry
});

test('archive dedupes by provider id and adopts provider revisions', () => {
  const first = mergeDisasterArchive([], [indonesiaSignal], NOW);
  const revised = { ...indonesiaSignal, magnitudeOrSeverity: 6.1, severityLabel: 'M6.1', observedAtIso: '2026-12-31T12:00:00.000Z' };
  const merged = mergeDisasterArchive(first, [revised, revised], NOW);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].magnitude, 6.1);
  assert.equal(merged[0].firstArchivedAtIso, first[0].firstArchivedAtIso);
});

test('archive rejects undocumented or malformed signals instead of inventing rows', () => {
  assert.equal(toDisasterArchiveRecord({ ...indonesiaSignal, source: 'OSINT_Relay' }, NOW), null);
  assert.equal(toDisasterArchiveRecord({ ...indonesiaSignal, occurredAtIso: 'not-a-date', publishedAtIso: '' }, NOW), null);
  assert.equal(toDisasterArchiveRecord({ ...indonesiaSignal, occurredAtIso: new Date(NOW + 3600000).toISOString() }, NOW), null);
  assert.equal(toDisasterArchiveRecord({ ...indonesiaSignal, lat: 999 }, NOW), null);
  assert.equal(toDisasterArchiveRecord({ ...indonesiaSignal, magnitudeOrSeverity: Number.NaN }, NOW), null);
  const untrustedLink = toDisasterArchiveRecord({ ...indonesiaSignal, url: 'https://example.com/fake' }, NOW);
  assert.equal(untrustedLink.url, null); // record kept, unapproved link dropped
  assert.deepEqual(parseDisasterArchive('{broken json', NOW), []);
  assert.deepEqual(parseDisasterArchive(null, NOW), []);
});

test('archive cap evicts oldest minor events before prominent ones', () => {
  const minor = Array.from({ length: DISASTER_ARCHIVE_MAX_RECORDS + 5 }, (_, i) => ({
    ...indonesiaSignal,
    id: `usgs-minor-${i}`,
    magnitudeOrSeverity: 4.5,
    severityLabel: 'M4.5',
    occurredAtIso: new Date(NOW - (i + 1) * 3600000).toISOString(),
    publishedAtIso: new Date(NOW - (i + 1) * 3600000).toISOString(),
  }));
  const archive = mergeDisasterArchive([], [...minor, indonesiaSignal], NOW);
  assert.equal(archive.length, DISASTER_ARCHIVE_MAX_RECORDS);
  assert.ok(archive.some((r) => r.id === 'usgs-us7000u9hv'));
});

test('archive storage helpers never throw on quota or corrupt data', () => {
  const store = new Map();
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  };
  const archive = mergeDisasterArchive([], [indonesiaSignal], NOW);
  assert.equal(saveDisasterArchive(storage, archive, NOW), true);
  assert.ok(store.has(DISASTER_ARCHIVE_STORAGE_KEY));
  assert.equal(loadDisasterArchive(storage, NOW).length, 1);
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); } };
  assert.deepEqual(loadDisasterArchive(broken, NOW), []);
  assert.equal(saveDisasterArchive(broken, archive, NOW), false);
});

test('aftershock clock: probability windows with uncertainty, never a certain date', () => {
  const [record] = mergeDisasterArchive([], [indonesiaSignal], NOW);
  const clock = buildAftershockClock(record, NOW);
  assert.equal(clock.mainshock.magnitude, 6.0);
  assert.equal(clock.model.name, SEISMIC_OUTLOOK_MODEL.name);
  const bath = clock.targets.find((t) => t.isBathThreshold);
  assert.equal(bath.minMagnitude, 4.8); // Båth: mainshock − 1.2
  for (const target of clock.targets) {
    const [day, week, month] = target.windows;
    for (const w of target.windows) {
      assert.ok(w.probability >= 0 && w.probability <= 1);
      assert.ok(w.probabilityLow <= w.probability && w.probability <= w.probabilityHigh);
      assert.ok(w.expectedCount >= 0);
    }
    assert.ok(day.probability < week.probability && week.probability < month.probability);
    const { chance25AtIso, chance50AtIso, chance75AtIso } = target.clockWindow;
    if (chance25AtIso && chance50AtIso) assert.ok(Date.parse(chance25AtIso) < Date.parse(chance50AtIso));
    if (chance50AtIso && chance75AtIso) assert.ok(Date.parse(chance50AtIso) < Date.parse(chance75AtIso));
  }
  // M6.0, ~10h old: a ≥M4.8 aftershock within a week is roughly a coin
  // flip under generic parameters — plausible, and honestly banded.
  const week = bath.windows.find((w) => w.horizonDays === 7);
  assert.ok(week.probability > 0.3 && week.probability < 0.75, `week probability ${week.probability}`);
  assert.match(clock.disclaimer.en, /not a prediction/);
  assert.match(clock.disclaimer.ar, /لا تنبؤ مؤكد/);
  assert.equal(SEISMIC_OUTLOOK_DISCLAIMER.en, clock.disclaimer.en);
});

test('aftershock rate decays with mainshock age and grows with magnitude', () => {
  const base = { id: 'x', title: 'x', locationName: 'x', sourceLabel: 'USGS', category: 'seismic', lat: 0, lng: 0 };
  const fresh = buildAftershockClock({ ...base, magnitude: 6.0, occurredAtIso: new Date(NOW - 3600000).toISOString() }, NOW);
  const aged = buildAftershockClock({ ...base, magnitude: 6.0, occurredAtIso: new Date(NOW - 10 * 86400000).toISOString() }, NOW);
  const stronger = buildAftershockClock({ ...base, magnitude: 7.0, occurredAtIso: new Date(NOW - 3600000).toISOString() }, NOW);
  const weekP = (clock) => clock.targets.find((t) => t.minMagnitude === 4.5).windows[1].probability;
  assert.ok(weekP(aged) < weekP(fresh));
  assert.ok(weekP(stronger) > weekP(fresh));
});

test('no clock without a real recent mainshock anchor', () => {
  const base = { id: 'x', category: 'seismic', lat: 0, lng: 0 };
  assert.equal(buildAftershockClock({ ...base, magnitude: 5.4, occurredAtIso: new Date(NOW).toISOString() }, NOW), null);
  assert.equal(buildAftershockClock({ ...base, magnitude: 6.5, occurredAtIso: new Date(NOW - 31 * 86400000).toISOString() }, NOW), null);
  assert.equal(buildAftershockClock({ ...base, magnitude: 6.5, occurredAtIso: new Date(NOW + 3600000).toISOString() }, NOW), null);
  assert.deepEqual(buildAftershockClocks([], NOW), []);
});

test('duplicate catalogue reports collapse to one clock', () => {
  const archive = mergeDisasterArchive([], [
    indonesiaSignal,
    { ...indonesiaSignal, id: 'emsc-20261231_0000001', source: 'EMSC_Seismic', magnitudeOrSeverity: 5.9, lat: -9.5, lng: 111.9, url: 'https://www.seismicportal.eu/fdsnws/event/1/query?eventid=20261231_0000001&format=json' },
  ], NOW);
  const clocks = buildAftershockClocks(archive, NOW);
  assert.equal(clocks.length, 1);
  assert.equal(clocks[0].mainshock.magnitude, 6.0);
});

test('nearby danger: distance bands, freshness, and no user position in output', () => {
  const archive = mergeDisasterArchive([], [indonesiaSignal], NOW);
  // ~55 km from the epicentre, 10h after an M6.0: critical.
  const near = assessNearbyDanger(archive, { lat: -9.0, lng: 111.5 }, NOW);
  assert.equal(near.length, 1);
  assert.equal(near[0].level, 'critical');
  assert.ok(near[0].distanceKm < 100);
  assert.equal(near[0].radiusKm, 500);
  assert.ok(!('lat' in near[0]) && !('lng' in near[0]) && !('position' in near[0]));
  // Amman is far outside every band.
  assert.deepEqual(assessNearbyDanger(archive, { lat: 31.95, lng: 35.93 }, NOW), []);
  // Invalid/absent position never alerts.
  assert.deepEqual(assessNearbyDanger(archive, null, NOW), []);
  assert.deepEqual(assessNearbyDanger(archive, { lat: 999, lng: 0 }, NOW), []);
  // A week-old M6.0 is no longer live danger even at the epicentre.
  assert.deepEqual(assessNearbyDanger(archive, { lat: -9.4194, lng: 111.8264 }, NOW + 8 * 86400000), []);
  assert.ok(Math.abs(haversineKm(0, 0, 0, 1) - 111.19) < 0.5);
  assert.equal(haversineKm(999, 0, 0, 0), null);
});

test('UI wiring: archive, clock honesty text, opt-in memory-only location', async () => {
  const [panel, panels, canvas] = await Promise.all([
    readFile(new URL('../components/DisasterArchivePanel.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/MapCommandPanels.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/FullScreenMapCanvas.tsx', import.meta.url), 'utf8'),
  ]);
  assert.match(panel, /loadDisasterArchive\(window\.localStorage\)/);
  assert.match(panel, /mergeDisasterArchive\(current, signals\)/);
  assert.match(panel, /useSyncExternalStore/);
  assert.match(panel, /buildAftershockClocks\(archive, nowMs, 2\)/);
  assert.match(panel, /SEISMIC_OUTLOOK_DISCLAIMER/);
  assert.match(panel, /navigator\.geolocation\.getCurrentPosition/);
  assert.match(panel, /role="alert"/);
  // Location must never be persisted or transmitted by this panel.
  assert.doesNotMatch(panel, /localStorage\.setItem\([^)]*(position|coords|latitude)/);
  assert.doesNotMatch(panel, /fetch\(/);
  assert.match(panels, /<DisasterArchivePanel locale=\{locale\} signals=\{signals\} \/>/);
  assert.match(canvas, /<DisasterArchivePanel locale=\{locale\} signals=\{globalSignals\} \/>/);
});
