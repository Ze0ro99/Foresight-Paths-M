import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  formatNewsObservationAge,
  getNewsObservationState,
} from '../lib/news-observability.mjs';

const NOW = Date.parse('2026-12-16T00:00:00.000Z');

test('observation age is calculated from the latest observation timestamp', () => {
  const result = getNewsObservationState('2026-12-15T23:55:00.000Z', NOW);
  assert.deepEqual(result, { ageSeconds: 300, freshness: 'fresh' });
});

test('freshness boundaries remain aligned with the API contract', () => {
  assert.equal(getNewsObservationState(new Date(NOW - 15 * 60 * 1000).toISOString(), NOW).freshness, 'fresh');
  assert.equal(getNewsObservationState(new Date(NOW - 15 * 60 * 1000 - 1000).toISOString(), NOW).freshness, 'aging');
  assert.equal(getNewsObservationState(new Date(NOW - 60 * 60 * 1000).toISOString(), NOW).freshness, 'aging');
  assert.equal(getNewsObservationState(new Date(NOW - 60 * 60 * 1000 - 1000).toISOString(), NOW).freshness, 'stale');
});

test('missing, invalid, or implausibly future observations are unavailable', () => {
  assert.deepEqual(getNewsObservationState(null, NOW), { ageSeconds: null, freshness: 'unavailable' });
  assert.deepEqual(getNewsObservationState('not-a-date', NOW), { ageSeconds: null, freshness: 'unavailable' });
  assert.deepEqual(getNewsObservationState('2026-12-16T00:06:00.000Z', NOW), { ageSeconds: null, freshness: 'unavailable' });
});

test('small clock skew is clamped to a zero-second age', () => {
  assert.deepEqual(
    getNewsObservationState('2026-12-16T00:02:00.000Z', NOW),
    { ageSeconds: 0, freshness: 'fresh' },
  );
});

test('relative age is localized and rejects invalid values', () => {
  assert.equal(formatNewsObservationAge(120, 'en-US'), '2 minutes ago');
  assert.equal(formatNewsObservationAge(120, 'ar'), 'قبل دقيقتين');
  assert.equal(formatNewsObservationAge(Number.NaN, 'en-US'), null);
});

test('news panel renders live age and truthful source status with separate timestamps', async () => {
  const panel = await readFile(new URL('../components/LiveNewsPanel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /getNewsObservationState/);
  assert.match(panel, /formatNewsObservationAge/);
  assert.match(panel, /data\?\.status === 'ok'/);
  assert.match(panel, /data\?\.status === 'partial'/);
  assert.match(panel, /copy\.apiRead/);
  assert.match(panel, /copy\.latestAge/);
  assert.match(panel, /copy\.published/);
  assert.match(panel, /copy\.observed/);
  assert.match(panel, /data\.sourceError/);
  assert.doesNotMatch(panel, /\{copy\.partial\} ·/);
});
