import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { GLOBAL_SENSE_POLL_INTERVAL_MS } from '../lib/global-sense-polling.mjs';

const workspace = readFileSync(new URL('../components/ResearchWorkspace.tsx', import.meta.url), 'utf8');

test('global-sense auto-refresh uses a five-minute recovery-safe refresh interval', () => {
  assert.equal(GLOBAL_SENSE_POLL_INTERVAL_MS, 300_000);
  assert.match(workspace, /}, GLOBAL_SENSE_POLL_INTERVAL_MS\);/);
});

test('global-sense polling is skipped while the browser tab is hidden', () => {
  assert.match(workspace, /document\.visibilityState !== 'visible'/);
  assert.match(workspace, /refreshInFlight/);
});


test('global-sense requests are bounded and use shared-cache-friendly fetches', () => {
  assert.equal((workspace.match(/signal: AbortSignal\.timeout\(8000\)/g) || []).length, 3);
  assert.equal((workspace.match(/cache: 'default'/g) || []).length >= 3, true);
});
