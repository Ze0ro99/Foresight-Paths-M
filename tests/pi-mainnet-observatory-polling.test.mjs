import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../app/portals/pi-mainnet-observatory/page.tsx', import.meta.url), 'utf8');

test('Pi Mainnet observatory polling is single-flight and pauses while the tab is hidden', () => {
  assert.match(page, /const inFlightRef = useRef\(false\)/);
  assert.match(page, /if \(document\.visibilityState !== 'visible' \|\| inFlightRef\.current\) return/);
  assert.match(page, /inFlightRef\.current = true/);
  assert.match(page, /inFlightRef\.current = false/);
  assert.match(page, /document\.addEventListener\('visibilitychange', onVisibilityChange\)/);
  assert.match(page, /window\.clearInterval\(timer\)/);
  assert.match(page, /window\.setInterval\(\(\) => \{ void refresh\(\); \}, 300_000\)/);
  assert.doesNotMatch(page, /const kickoff = window\.setTimeout/);
});

test('a failed refresh preserves the last successful Mainnet snapshot and reports its stale state', () => {
  assert.match(page, /hasPayloadRef\.current = Boolean\(value\.data\)/);
  assert.match(page, /setError\(hasPayloadRef\.current \? c\.refreshDelayed : c\.unavailable\)/);
  assert.doesNotMatch(page, /catch\s*\{[^}]*setPayload\(null\)/);
  assert.match(page, /refreshDelayed: 'The latest refresh failed; showing the last successful snapshot.'/);
  assert.match(page, /refreshDelayed: 'تعذر تحديث البيانات الآن؛ ما زالت آخر لقطة ناجحة معروضة\.'/);
});
