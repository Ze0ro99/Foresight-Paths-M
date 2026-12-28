import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../app/portals/pi-mainnet-observatory/page.tsx', import.meta.url), 'utf8');

test('Pi Mainnet observatory presents public activity without backend implementation details', () => {
  assert.match(page, /Pi Mainnet Chain Observatory/);
  assert.match(page, /Latest ledger/);
  assert.match(page, /Pi Mainnet/);
  assert.match(page, /Network data available/);
  assert.match(page, /Recent on-chain operations/);
  assert.doesNotMatch(page, /Cloudflare D1/);
  assert.doesNotMatch(page, /Supabase/);
  assert.doesNotMatch(page, /indexerStatus|lastErrorCode|recordsScanned|recordsVerified/);
  assert.doesNotMatch(page, /draftSuggestions|draftTranslations|implementationSteps|requiredAccess/);
  assert.doesNotMatch(page, /Unavailable datasets|health heartbeat|internal diagnostics/i);
});

test('public Observatory status and freshness are generic and do not expose internal dataset names', () => {
  assert.match(page, /dataFreshness\?\.status === 'stale'/);
  assert.match(page, /awaiting_data/);
  assert.doesNotMatch(page, /sourceLastSyncedAtUtc|sourceAgeSeconds|healthy_resources|total_resources/);
  assert.doesNotMatch(page, /payload\?\.unavailable|payload\?\.deferred/);
});
