import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {classifyRequestTimeout} from '../supabase/functions/pi-mainnet-indexer/timeout-diagnostics.mjs';

const indexerSource = await readFile(
  new URL('../supabase/functions/pi-mainnet-indexer/index.ts', import.meta.url),
  'utf8',
);
const syncOutcomeSource = await readFile(
  new URL('../supabase/functions/pi-mainnet-indexer/sync-outcome.mjs', import.meta.url),
  'utf8',
);

test('classifies DOMException and Error-shaped timeout failures without requiring Error inheritance', () => {
  assert.equal(
    classifyRequestTimeout(new DOMException('signal timed out', 'TimeoutError'), 'supabase', 'pi_subscription_ledger_ready'),
    'SUPABASE_REQUEST_TIMEOUT:PI_SUBSCRIPTION_LEDGER_READY',
  );
  assert.equal(
    classifyRequestTimeout(new DOMException('aborted', 'AbortError'), 'horizon', 'operations'),
    'HORIZON_REQUEST_TIMEOUT:OPERATIONS',
  );
  assert.equal(
    classifyRequestTimeout({name: 'TimeoutError'}, 'supabase', 'pi_mainnet_release_readiness_snapshot'),
    'SUPABASE_REQUEST_TIMEOUT:PI_MAINNET_RELEASE_READINESS_SNAPSHOT',
  );
  assert.equal(
    classifyRequestTimeout({message: 'Signal timed out.'}, 'horizon', 'transactions'),
    'HORIZON_REQUEST_TIMEOUT:TRANSACTIONS',
  );
  assert.equal(classifyRequestTimeout(new Error('connection reset'), 'supabase', 'rpc'), null);
  assert.equal(classifyRequestTimeout(new Error('signal timed out'), 'unknown', 'rpc'), null);
  assert.equal(classifyRequestTimeout(new Error('signal timed out'), 'supabase', 'rpc?secret=value'), null);
});

test('uses the timeout classifier for fixed Supabase and Horizon resources', () => {
  assert.ok(indexerSource.includes('classifyRequestTimeout(error, "SUPABASE", operation)'));
  assert.ok(indexerSource.includes('const timeoutCode = classifyRequestTimeout(error, "HORIZON", parsed.pathname.slice(1));'));
  assert.ok(indexerSource.includes('requestUrl.pathname'));
  assert.ok(indexerSource.includes('AbortSignal.timeout(8000)'));
  assert.ok(indexerSource.includes('AbortSignal.timeout(7000)'));
});

test('records safe authorization and lease failure stages without exposing credentials', () => {
  assert.ok(indexerSource.includes('SCHEDULER_AUTHORIZATION_FAILED'));
  assert.ok(indexerSource.includes('INDEXER_LEASE_ACQUIRE_FAILED'));
  assert.ok(indexerSource.includes('console.error("pi-mainnet-indexer stage failed:", reason)'));
  const unsafeLog = indexerSource.split('\n').some((line) =>
    line.includes('console.') &&
    ['suppliedSecret', 'providedKey', 'credential.key'].some((value) => line.includes(value))
  );
  assert.equal(unsafeLog, false);
});

test('preserves indexer bounds and waits for concurrent resource streams to settle', () => {
  assert.ok(indexerSource.includes('const PAGE_LIMIT = 100;'));
  assert.ok(indexerSource.includes('const MAX_PAGES_PER_RESOURCE = 2;'));
  assert.ok(indexerSource.includes('const LEASE_SECONDS = 55;'));
  assert.ok(indexerSource.includes('runIndexerSync({'));
  assert.ok(indexerSource.includes('syncResource(base, credential, "transactions")'));
  assert.ok(indexerSource.includes('syncResource(base, credential, "operations")'));
  assert.ok(indexerSource.includes('ledgers: () => syncLedgers(base, credential)'));
  assert.ok(syncOutcomeSource.includes('Promise.allSettled(['));
  assert.equal(syncOutcomeSource.split('Promise.resolve().then').length - 1, 3);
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
  assert.ok(adminRequest.includes('await fetch('));
  assert.ok(adminRequest.includes('await response.text()'));
  assert.ok(adminRequest.includes('} catch (error)'));
  assert.ok(horizonRequest.includes('await fetch('));
  assert.ok(horizonRequest.includes('await response.json()'));
  assert.ok(horizonRequest.includes('} catch (error)'));
});
