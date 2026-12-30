import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getPiSubscriptionSalesState, isPiSubscriptionsMaintenance } from '../lib/pi-subscription-maintenance.mjs';

test('Mainnet sales reopened by recorded owner approval 2026-12-30; kill switch still works', () => {
  assert.equal(isPiSubscriptionsMaintenance({ NODE_ENV: 'production', PI_NETWORK: 'Pi Network' }), false);
  assert.equal(isPiSubscriptionsMaintenance({ NODE_ENV: 'production', PI_NETWORK: 'Pi Network', PI_SUBSCRIPTIONS_MAINTENANCE: 'true' }), true);
  assert.equal(isPiSubscriptionsMaintenance({ NODE_ENV: 'production', PI_NETWORK: 'Pi Network', PI_SUBSCRIPTIONS_MAINTENANCE: 'false' }), false);
  assert.equal(isPiSubscriptionsMaintenance({ NODE_ENV: 'production', PI_NETWORK: 'Pi Network', PI_NEW_SALES_OWNER_APPROVED: 'false' }), true);
  assert.equal(isPiSubscriptionsMaintenance({ NODE_ENV: 'production', PI_NETWORK: 'Pi Network', PI_SUBSCRIPTIONS_MAINTENANCE: 'false', PI_NEW_SALES_OWNER_APPROVED: 'true' }), false);
});

test('Testnet and test environments are unaffected unless the maintenance flag is explicit', () => {
  assert.equal(isPiSubscriptionsMaintenance({ NODE_ENV: 'test', PI_NETWORK: 'Pi Testnet' }), false);
  assert.equal(isPiSubscriptionsMaintenance({ NODE_ENV: 'production', PI_NETWORK: 'Pi Testnet' }), false);
  assert.equal(isPiSubscriptionsMaintenance({ NODE_ENV: 'test', PI_NETWORK: 'Pi Testnet', PI_SUBSCRIPTIONS_MAINTENANCE: 'true' }), true);
});

test('sales state is independent from service payment flags', () => {
  const state = getPiSubscriptionSalesState({
    NODE_ENV: 'production',
    PI_NETWORK: 'Pi Network',
    PI_SUBSCRIPTIONS_MAINTENANCE: 'true',
    PI_LINK_INSPECTION_PAYMENTS_ENABLED: 'true',
  });
  assert.deepEqual(state, { maintenance: true, salesEnabled: false, state: 'maintenance' });
});

test('new subscription approvals are blocked while already approved payments can be completed', async () => {
  const approve = await readFile(new URL('../app/api/pi/subscriptions/approve/route.ts', import.meta.url), 'utf8');
  const complete = await readFile(new URL('../app/api/pi/subscriptions/complete/route.ts', import.meta.url), 'utf8');
  const status = await readFile(new URL('../app/api/pi/subscriptions/status/route.ts', import.meta.url), 'utf8');
  const panel = await readFile(new URL('../components/PiMonthlySubscriptionPanel.tsx', import.meta.url), 'utf8');

  assert.match(approve, /isPiSubscriptionsMaintenance/);
  assert.match(approve, /storedIntent\?\.status !== 'approved'/);
  assert.match(approve, /payment\.status\?\.developer_approved !== true/);
  assert.match(approve, /PI_SUBSCRIPTIONS_MAINTENANCE/);
  assert.doesNotMatch(complete, /isPiSubscriptionsMaintenance/);
  assert.match(status, /subscriptionsMaintenance/);
  assert.match(panel, /subscriptionsMaintenance/);
  assert.match(panel, /Existing subscriptions and remaining days are preserved/);
  assert.match(panel, /state\?\.subscriptionsMaintenance === true/);
  assert.match(status, /subscriptionsMaintenance:\s*sales\.maintenance/);
  assert.match(panel, /current\.subscriptionsMaintenance === true/);
});

test('Cloudflare Primary and Backup configs reopen only owner-approved Premium sales while keeping service payments disabled', async () => {
  const primary = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  const backup = JSON.parse(await readFile(new URL('../wrangler.mainnet-backup.jsonc', import.meta.url), 'utf8'));
  for (const config of [primary, backup]) {
    assert.equal(config.vars.PI_MAINNET_PAYMENTS_ENABLED, undefined);
    assert.equal(config.vars.PI_MAINNET_PAYMENTS_APPROVED, 'true');
    assert.equal(config.vars.PI_PAYMENT_INTENT_LEDGER_READY, 'true');
    assert.equal(config.vars.PI_ENTITLEMENT_LEDGER_ENABLED, 'true');
    assert.equal(config.vars.PI_SUBSCRIPTIONS_MAINTENANCE, 'false');
    assert.equal(config.vars.PI_NEW_SALES_OWNER_APPROVED, 'true');
    assert.equal(config.vars.PI_LINK_INSPECTION_PAYMENTS_ENABLED, 'false');
    assert.equal(config.vars.PI_D1_SERVICE_LEDGER_ENABLED, 'false');
    assert.equal(config.vars.PI_SERVICE_FIVE_USE_PROMOTION_ENABLED, 'false');
  }
  const runtimeSecretSync = await readFile(new URL('../scripts/sync-vercel-secrets-to-cloudflare.sh', import.meta.url), 'utf8');
  assert.match(runtimeSecretSync, /optional=\(PINETWORK_API_KEY PI_APP_WALLET_ADDRESS PI_MAINNET_PAYMENTS_ENABLED\)/);
  assert.equal(primary.vars.PI_PAYMENTS_ENABLED, 'false');
  assert.equal(primary.vars.PI_D1_PAYMENT_LEDGER_ENABLED, 'false');
  assert.equal(primary.vars.PI_D1_SUBSCRIPTION_LEGACY_IMPORT_VERIFIED, 'false');
});
