import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../app/portals/pi-mainnet-observatory/page.tsx', import.meta.url), 'utf8');

test('Pi Mainnet observatory renders D1 Horizon heartbeat separately from Supabase source sync', () => {
  assert.match(page, /type D1IndexerHeartbeat =/);
  assert.match(page, /chainEvidence\?: \{ indexerStatus\?: D1IndexerHeartbeat \| null \}/);
  assert.match(page, /payload\?\.chainEvidence\?\.indexerStatus/);
  assert.match(page, /Cloudflare D1 · Horizon indexer heartbeat/);
  assert.match(page, /نبض مفهرس Horizon في Cloudflare D1/);
  assert.match(page, /Supabase source last synced/);
  assert.match(page, /آخر مزامنة لمصدر Supabase/);
  assert.match(page, /d1LastAttempt/);
  assert.match(page, /d1LastSuccess/);
  assert.match(page, /d1Scanned/);
  assert.match(page, /d1Verified/);
  assert.match(page, /d1LedgerSequence/);
});

test('missing D1 heartbeat renders as unavailable instead of implying zero activity or success', () => {
  assert.match(page, /d1Unavailable: 'D1 heartbeat unavailable'/);
  assert.match(page, /d1Unavailable: 'نبض D1 غير متاح'/);
  assert.match(page, /!d1Heartbeat\s*\? c\.d1Unavailable/);
  assert.match(page, /d1Heartbeat\?\.lastErrorCode/);
});
