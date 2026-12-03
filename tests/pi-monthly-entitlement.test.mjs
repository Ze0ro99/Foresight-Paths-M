import test from 'node:test';
import assert from 'node:assert/strict';
import { getPiMonthlyEntitlement, isActivePiMonthlyEntitlement, isSubscriptionEnforcementEnabled, PI_MONTHLY_PLAN_KEY } from '../lib/pi-monthly-entitlement.mjs';

const now = Date.parse('2026-12-04T00:00:00.000Z');

test('only a monthly-30d active row with a future expiry grants premium access', () => {
  assert.equal(isActivePiMonthlyEntitlement({
    plan_key: PI_MONTHLY_PLAN_KEY,
    status: 'active',
    expires_at: '2027-01-03T00:00:00.000Z',
  }, now), true);
});

test('expired, inactive, wrong-plan and malformed rows never grant premium access', () => {
  assert.equal(isActivePiMonthlyEntitlement({
    plan_key: PI_MONTHLY_PLAN_KEY,
    status: 'active',
    expires_at: '2026-12-03T23:59:59.000Z',
  }, now), false);
  assert.equal(isActivePiMonthlyEntitlement({
    plan_key: PI_MONTHLY_PLAN_KEY,
    status: 'expired',
    expires_at: '2027-01-03T00:00:00.000Z',
  }, now), false);
  assert.equal(isActivePiMonthlyEntitlement({
    plan_key: 'other-plan',
    status: 'active',
    expires_at: '2027-01-03T00:00:00.000Z',
  }, now), false);
  assert.equal(isActivePiMonthlyEntitlement({
    plan_key: PI_MONTHLY_PLAN_KEY,
    status: 'active',
    expires_at: 'not-a-date',
  }, now), false);
  assert.equal(isActivePiMonthlyEntitlement(null, now), false);
});

test('premium APIs use the server-side entitlement lookup instead of client flags', async () => {
  const { readFile } = await import('node:fs/promises');
  const routes = [
    '../app/api/analyze-event/route.ts',
    '../app/api/links/ideas/route.ts',
    '../app/api/agents/workbench/route.ts',
  ];
  for (const route of routes) {
    const source = await readFile(new URL(route, import.meta.url), 'utf8');
    assert.match(source, /getPiMonthlyEntitlement/);
    assert.match(source, /SUBSCRIPTION_REQUIRED/);
  }
});

test('subscription gates preserve existing access while Mainnet checkout rollout is disabled', async () => {
  const env = { PI_MAINNET_PAYMENTS_ENABLED: 'false' };
  assert.equal(isSubscriptionEnforcementEnabled(env), false);
  const result = await getPiMonthlyEntitlement(
    'pi-user-123',
    async () => { throw new Error('Supabase should not be called before rollout is enabled.'); },
    now,
    env,
  );
  assert.deepEqual(result, { status: 'rollout_disabled', active: true, entitlement: null });
});

test('subscription enforcement activates only behind the explicit Mainnet payment flag', () => {
  assert.equal(isSubscriptionEnforcementEnabled({ PI_MAINNET_PAYMENTS_ENABLED: 'true' }), true);
  assert.equal(isSubscriptionEnforcementEnabled({}), false);
  assert.equal(isSubscriptionEnforcementEnabled({ PI_MAINNET_PAYMENTS_ENABLED: '1' }), false);
});
