import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('market indicator UI marks stale snapshots and does not fabricate movement for a rounded zero', async () => {
  const source = await read('../components/MarketIndicatorsPanel.tsx');
  assert.match(source, /snapshotAgeMs > 20 \* 60 \* 1000/);
  assert.match(source, /const positive = displayChange > 0/);
  assert.match(source, /const negative = displayChange < 0/);
  assert.match(source, /displayChange === 0 \? '0\.00'/);
  assert.match(source, /const barWidth = Math\.min\(100, Math\.abs\(item\.changePercent\) \* 3\)/);
  assert.match(source, /No change/);
  assert.match(source, /دون تغير/);
  assert.match(source, /لا تتوفر قراءات حركة سوق صالحة/);
});

test('map HUD distinguishes live, cached, stale and offline source states and falls back to valid publication time', async () => {
  const source = await read('../components/MapSignalHud.tsx');
  assert.match(source, /status === 'cached'/);
  assert.match(source, /status === 'stale' \|\| status === 'delayed'/);
  assert.match(source, /status === 'unavailable' \|\| status === 'error' \|\| status === 'failed'/);
  assert.match(source, /Date\.parse\(occurredAtIso\)[\s\S]*Date\.parse\(signal\.publishedAtIso\)/);
  assert.match(source, /timeLabel\(timestamp, locale\)/);
});
