import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateMicroActionQuote, calculateRentalSettlement, fpoToPfos } from '../lib/economy/quote.mjs';

const migration = readFileSync(
  new URL('../supabase/migrations/20261205103000_pi_uid_micro_economy_ledger.sql', import.meta.url),
  'utf8',
);
const panel = readFileSync(
  new URL('../components/PiMicroEconomyPanel.tsx', import.meta.url),
  'utf8',
);
const quoteModule = readFileSync(
  new URL('../lib/economy/quote.mjs', import.meta.url),
  'utf8',
);

test('FPO and PFO are scaled only as internal accounting units', () => {
  assert.equal(fpoToPfos(1n), 10_000n);
});

test('micro action quote allocates internal PFOs without producing a Pi-equivalent amount', () => {
  const q = calculateMicroActionQuote('agent-build', 101n);
  assert.equal(q.costPfos, 101n);
  assert.equal(Object.hasOwn(q, 'piEquivalentStroops'), false);
  assert.equal(Object.values(q.treasury).reduce((a,b)=>a+b,0n), 101n);
  assert.equal(q.treasury.ops_subsidy_pool, 26n);
  assert.doesNotMatch(quoteModule, /piEquivalentStroops|PFOS_PER_PI|pfosToPiStroops/);
});

test('micro-economy UI labels internal units and never renders a Pi or exchange-rate equivalent', () => {
  assert.match(panel, /internal accounting units/i);
  assert.doesNotMatch(panel, /exactPi|Pi-equivalent display|formatIntegerUnits\(actionQuote\.costPfos,\s*8\).*Pi/i);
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

test('rental ledger binds Pi UID, listing version, and idempotency key atomically', () => {
  assert.match(migration, /listing_id uuid/i);
  assert.match(migration, /p_idempotency_key uuid/i);
  assert.match(migration, /unique \(pi_uid, idempotency_key\)/i);
  assert.match(migration, /agent_marketplace_rental_entitlements/i);
  assert.match(migration, /'idempotent', true/i);
  assert.match(migration, /IDEMPOTENCY_KEY_REUSED/i);
});

test('rejects invalid share and negative values', () => {
  assert.throws(() => calculateRentalSettlement(1n, 10_001n), RangeError);
  assert.throws(() => calculateMicroActionQuote('test', -1n), RangeError);
});
