import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateMicroActionQuote, calculateRentalSettlement, fpoToPfos, pfosToPiStroops } from '../lib/economy/quote.mjs';

const migration = readFileSync(
  new URL('../supabase/migrations/202612050001_pi_micro_economy_ledger.sql', import.meta.url),
  'utf8',
);

test('exact integer scale constants convert 1 FPO to 10,000 PFOs', () => {
  assert.equal(fpoToPfos(1n), 10_000n);
  assert.equal(pfosToPiStroops(100_000_000n), 10_000_000n);
});

test('micro action quote distributes every PFO exactly into four treasury buckets', () => {
  const q = calculateMicroActionQuote('agent-build', 101n);
  assert.equal(q.piEquivalentStroops, 10n);
  assert.equal(Object.values(q.treasury).reduce((a,b)=>a+b,0n), 101n);
  assert.equal(q.treasury.ops_subsidy_pool, 26n);
});

test('rental settlement burns PFOs internally, grants only creator rental entitlement, and never burns FPO', () => {
  const q = calculateRentalSettlement(100n, 7_000n);
  assert.equal(q.totalPfosCharged, 1_000_000n);
  assert.equal(q.pfosBurned, 1_000_000n);
  assert.equal(q.creatorFpoEntitlement, 70n);
  assert.equal(q.platformFeeFpo, 30n);
  assert.equal(Object.values(q.treasury).reduce((a,b)=>a+b,0n), 300_000n);
  assert.equal(q.fpoBurned, 0n);
});

test('rental ledger keeps listing IDs separate from idempotency keys', () => {
  assert.match(migration, /listing_id text/i);
  assert.match(migration, /p_idempotency_key text/i);
  assert.match(migration, /on conflict \(reference_id\)/i);
  assert.match(migration, /'idempotent',true/i);
  assert.match(migration, /Idempotency key is already used for a different rental request/i);
});

test('rejects invalid share and negative values', () => {
  assert.throws(() => calculateRentalSettlement(1n, 10_001n), RangeError);
  assert.throws(() => calculateMicroActionQuote('test', -1n), RangeError);
});
