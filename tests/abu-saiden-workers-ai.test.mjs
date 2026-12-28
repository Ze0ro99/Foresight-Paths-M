import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  reserveAbuSaidenAiBudget,
  probeAbuSaidenAiBudgetHealth,
} from '../lib/abu-saiden-ai-budget.mjs';
import { ABU_SAIDEN_AI_BUDGET } from '../lib/abu-saiden-rate-limit-core.mjs';

function namespaceWith(handler, healthHandler = null) {
  let objectName = null;
  return {
    get objectName() { return objectName; },
    idFromName(name) {
      objectName = name;
      return { name };
    },
    get() {
      return {
        reserveAiBudget: handler,
        ...(healthHandler ? { health: healthHandler } : {}),
      };
    },
  };
}

test('Workers AI app budget is below the Cloudflare Free daily allocation', () => {
  assert.deepEqual(ABU_SAIDEN_AI_BUDGET, {
    dailyNeurons: 7000,
    reservePerRequest: 50,
  });
  assert.ok(ABU_SAIDEN_AI_BUDGET.dailyNeurons < 10000);
  assert.ok(ABU_SAIDEN_AI_BUDGET.dailyNeurons + 3000 === 10000);
});

test('reserves a deterministic network-wide object without sending user identity', async () => {
  const ns = namespaceWith(async () => ({
    allowed: true,
    reservedNeurons: 50,
    remainingNeurons: 6950,
  }));
  const result = await reserveAbuSaidenAiBudget(ns);
  assert.deepEqual(result, {
    allowed: true,
    reason: 'reserved',
    reservedNeurons: 50,
    remainingNeurons: 6950,
  });
  assert.match(ns.objectName, /^[a-f0-9]{64}$/);
  assert.equal(
    ns.objectName,
    createHash('sha256').update('foresight-paths:abu-saiden:workers-ai-budget:v1').digest('hex'),
  );
});

test('read-only health probe calls the shared budget object without reserving Neurons', async () => {
  let reserveCalls = 0;
  const ns = namespaceWith(
    async () => { reserveCalls += 1; throw new Error('must not reserve during health check'); },
    async () => ({
      ok: true,
      storage: 'sqlite',
      schemaVersion: 1,
      quotaTablePresent: true,
      aiBudgetTablePresent: false,
    }),
  );
  assert.deepEqual(await probeAbuSaidenAiBudgetHealth(ns), {
    available: true,
    storage: 'sqlite',
    schemaVersion: 1,
    quotaTablePresent: true,
    aiBudgetTablePresent: false,
    budgetTableState: 'lazy',
  });
  assert.equal(reserveCalls, 0);
  assert.equal(
    ns.objectName,
    createHash('sha256').update('foresight-paths:abu-saiden:workers-ai-budget:v1').digest('hex'),
  );
});

test('health probe fails closed for missing quota table, unavailable RPC and timeouts', async () => {
  const valid = { ok: true, storage: 'sqlite', schemaVersion: 1, quotaTablePresent: true, aiBudgetTablePresent: false };
  const malformed = namespaceWith(() => null, async () => ({ ...valid, quotaTablePresent: false, ok: false }));
  const throws = namespaceWith(() => null, async () => { throw new Error('storage failure'); });
  const slow = namespaceWith(() => null, () => new Promise(() => {}));
  const noHealth = namespaceWith(() => null);
  assert.equal((await probeAbuSaidenAiBudgetHealth(null)).available, false);
  assert.equal((await probeAbuSaidenAiBudgetHealth(noHealth)).available, false);
  assert.equal((await probeAbuSaidenAiBudgetHealth(malformed)).available, false);
  assert.equal((await probeAbuSaidenAiBudgetHealth(throws)).available, false);
  assert.deepEqual(await probeAbuSaidenAiBudgetHealth(slow, { timeoutMs: 100 }), {
    available: false,
    reason: 'shared_limiter_health_unavailable',
  });
});

test('stops additional inference when the shared daily neuron budget is exhausted', async () => {
  const ns = namespaceWith(async () => ({
    allowed: false,
    reason: 'daily_neuron_budget_exhausted',
    reservedNeurons: 0,
    remainingNeurons: 0,
  }));
  assert.deepEqual(await reserveAbuSaidenAiBudget(ns), {
    allowed: false,
    reason: 'daily_neuron_budget_exhausted',
    reservedNeurons: 0,
    remainingNeurons: 0,
  });
});

test('fails closed for missing, malformed, unavailable and timed-out budget RPCs', async () => {
  assert.equal((await reserveAbuSaidenAiBudget(null)).reason, 'shared_ai_budget_unavailable');
  const malformed = namespaceWith(async () => ({ allowed: true, reservedNeurons: 500, remainingNeurons: 6500 }));
  assert.equal((await reserveAbuSaidenAiBudget(malformed)).reason, 'shared_ai_budget_unavailable');
  const throws = namespaceWith(async () => { throw new Error('storage failure'); });
  assert.equal((await reserveAbuSaidenAiBudget(throws)).reason, 'shared_ai_budget_unavailable');
  const slow = namespaceWith(() => new Promise(() => {}));
  assert.deepEqual(await reserveAbuSaidenAiBudget(slow, { timeoutMs: 100 }), {
    allowed: false,
    reason: 'shared_ai_budget_unavailable',
    reservedNeurons: 0,
    remainingNeurons: 0,
  });
});
