import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

// Phase 24a: phone map / portal sweep at 390x844. Measured defects:
// HUD showed 5 of 12 sources and false 0/0/0 before the first snapshot;
// aircraft toggle showed "(0)" while loading/unavailable; a failed
// traffic refresh left old positions drawn as live; vessel 'stale'
// snapshots were treated as feed errors with points kept; several
// buttons were 26-40px wide/high on phones.

test('24a HUD lists all twelve disaster sources', () => {
  const hud = read('components/MapSignalHud.tsx');
  for (const key of ['usgs', 'emsc', 'nasaEonet', 'gdacs', 'noaa', 'geonet', 'ingv', 'bmkg', 'jma', 'afad', 'ga', 'imo']) {
    assert.match(hud, new RegExp(`key: '${key}'`), `HUD source row ${key}`);
  }
});

test('24a HUD shows no false zeros before the first sensing snapshot', () => {
  const hud = read('components/MapSignalHud.tsx');
  assert.match(hud, /hasSnapshot/);
  assert.match(hud, /metricValue\(total\)/);
  assert.match(hud, /metricValue\(metric\.value\)/);
  // Open panel must not cover most of the phone map (was 48% at 390x844).
  assert.match(hud, /max-h-\[26dvh\] w-\[min\(74vw,280px\)\]/);
});

test('24a traffic toggles count only live points, never a false zero', () => {
  const map = read('components/FullScreenMapCanvas.tsx');
  // Phase 29d: suffix distinguishes loading/unavailable/stale/live via
  // trafficCountSuffix (unit-tested in phase29d-black-map), so a zero is
  // only ever a genuine live zero, stated in words beside the layer.
  assert.match(map, /trafficCountSuffix\(aircraftStatus, aircraftPoints\.length, locale\)/);
  assert.match(map, /trafficCountSuffix\(vesselStatus, vesselPoints\.length, locale\)/);
  assert.match(map, /trafficZeroNote\('aircraft'/);
  assert.doesNotMatch(map, /aircraftLayerEnabled \? ` \(\$\{aircraftPoints\.length\}\)`/);
  assert.doesNotMatch(map, /vesselLayerEnabled \? ` \(\$\{vesselPoints\.length\}\)`/);
  // Global-sensors layer count is unknown until the first snapshot.
  assert.match(map, /lastSenseUtc \? filteredSignals\.length : '…'/);
});

test('24a failed or stale traffic refresh clears drawn positions', () => {
  const map = read('components/FullScreenMapCanvas.tsx');
  assert.match(map, /setAircraftPoints\(\[\]\);\s*\n\s*setAircraftStatus\('unavailable'\)/);
  assert.match(map, /setVesselPoints\(\[\]\);\s*\n\s*setVesselStatus\('unavailable'\)/);
  // Vessel route labels old snapshots 'stale'; the client must honour it
  // like aircraft instead of throwing it into the unavailable path.
  assert.match(map, /payload\.status !== 'ok' && payload\.status !== 'stale'/);
  assert.match(map, /setVesselPoints\(snapshotStale \? \[\] : payload\.vessels\)/);
  assert.match(map, /vesselStatus === 'stale'/);
});

test('24a phone buttons are at least 44px wide as well as tall', () => {
  const css = read('app/globals.css');
  const phone = css.slice(css.indexOf('Phone ergonomics'));
  assert.match(phone, /button,\s*\n\s*summary,\s*\n\s*select \{\s*\n\s*min-height: 44px;/);
  assert.match(phone, /button \{\s*\n\s*min-width: 44px;/);
});

test('24a remaining sub-44 controls fixed at the source', () => {
  const libre = read('components/MapLibreCanvas.tsx');
  assert.match(libre, /onUseClassic\} className="[^"]*min-h-11 min-w-11/);
  const guide = read('components/PortalGuideModal.tsx');
  assert.match(guide, /h-11 w-11 shrink-0/);
  assert.doesNotMatch(guide, /min-h-10/);
  const news = read('components/LiveNewsPanel.tsx');
  assert.match(news, /inline-flex min-h-11 items-center py-1 leading-relaxed/);
  const archive = read('components/DisasterArchivePanel.tsx');
  assert.match(archive, /inline-flex min-h-11 items-center gap-1 rounded-md/);
  const observatory = read('app/portals/pi-mainnet-observatory/page.tsx');
  assert.doesNotMatch(observatory, /min-h-10/);
  const map = read('components/FullScreenMapCanvas.tsx');
  // Pro-mode layer/stream/step/reset buttons carry the map touch class.
  assert.equal((map.match(/fp-map-touch/g) || []).length >= 24, true);
});
