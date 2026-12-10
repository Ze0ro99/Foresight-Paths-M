import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {classifyRequestTimeout} from '../supabase/functions/pi-mainnet-indexer/timeout-diagnostics.mjs';

const indexerSource = await readFile(
  new URL('../supabase/functions/pi-mainnet-indexer/index.ts', import.meta.url),
  'utf8',
);

test('labels Supabase and Pi Horizon abort timeouts with safe resource identifiers', () => {
  assert.match(indexerSource, /SUPABASE_REQUEST_TIMEOUT:/);
  assert.match(indexerSource, /HORIZON_REQUEST_TIMEOUT:/);
  assert.match(indexerSource, /requestUrl\.pathname/);
  assert.match(indexerSource, /parsed\.pathname\.slice\(1\)/);
  assert.match(indexerSource, /AbortSignal\.timeout\(8000\)/);
  assert.match(indexerSource, /AbortSignal\.timeout\(7000\)/);
});

test('records safe authorization and lease failure stages without exposing credentials', () => {
  assert.match(indexerSource, /SCHEDULER_AUTHORIZATION_FAILED/);
  assert.match(indexerSource, /INDEXER_LEASE_ACQUIRE_FAILED/);
  assert.match(indexerSource, /console\.error\("pi-mainnet-indexer stage failed:", reason\)/);
  assert.doesNotMatch(
    indexerSource,
    /console\.(?:error|warn)\([^\n]*(?:suppliedSecret|providedKey|credential\.key)/,
  );
});

test('does not alter indexing page limits, lease duration, or resource concurrency', () => {
  assert.match(indexerSource, /const PAGE_LIMIT = 100;/);
  assert.match(indexerSource, /const MAX_PAGES_PER_RESOURCE = 2;/);
  assert.match(indexerSource, /const LEASE_SECONDS = 55;/);
  assert.match(indexerSource, /Promise\.all\(\[/);
  assert.match(indexerSource, /syncResource\(base, credential, "transactions"\)/);
  assert.match(indexerSource, /syncResource\(base, credential, "operations"\)/);
});

test('classifies timeouts while consuming response bodies, not only while awaiting headers', () => {
  const adminRequest = indexerSource.slice(
    indexerSource.indexOf('async function adminRequest'),
    indexerSource.indexOf('async function adminRpc'),
  );
  const horizonRequest = indexerSource.slice(
    indexerSource.indexOf('async function fetchHorizon'),
    indexerSource.indexOf('async function upsertRows'),
  );
  assert.match(adminRequest, /try \{[\s\S]*await fetch\([\s\S]*await response\.text\(\)[\s\S]*\} catch \(error\)/);
  assert.match(horizonRequest, /try \{[\s\S]*await fetch\([\s\S]*await response\.json\(\)[\s\S]*\} catch \(error\)/);
});
