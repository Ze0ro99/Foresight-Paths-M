import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { D1_LINK_INSPECTION_SERVICE } from '../lib/db/d1-service-usage-ledger.mjs';

test('Link Sentinel service tariff remains an exact 300-stroop Mainnet U2A product in this source revision', () => {
  assert.equal(D1_LINK_INSPECTION_SERVICE.network, 'Pi Network');
  assert.equal(D1_LINK_INSPECTION_SERVICE.direction, 'user_to_app');
  assert.equal(D1_LINK_INSPECTION_SERVICE.amountStroops, 300);
  assert.equal(D1_LINK_INSPECTION_SERVICE.memo, 'Foresight Paths — Link inspection');
  assert.equal(D1_LINK_INSPECTION_SERVICE.serviceKey, 'link-inspection');
});

test('service payment module prefers isolated D1 only when explicitly enabled and fails closed if not ready', async () => {
  const source = await readFile(new URL('../lib/pi-service-payments.mjs', import.meta.url), 'utf8');
  assert.match(source, /resolveD1ServiceLedger\(\)/);
  assert.match(source, /PI_D1_SERVICE_LEDGER_ENABLED/);
  assert.match(source, /isolated D1 service ledger is enabled but not ready/);
  assert.match(source, /recordApprovedIntent\(input\)/);
  assert.match(source, /recordCompletedPayment\(input\)/);
  assert.match(source, /reserveUsageCredit\(/);
  assert.match(source, /consumeUsageCredit\(/);
  assert.match(source, /releaseUsageReservation\(/);
  assert.match(source, /listAvailableCredits\(/);
  assert.match(source, /consumeInspectionSlot\(/);
});

test('service approvals require recorded Pi Platform approval while completion captures all verified fields', async () => {
  const approve = await readFile(new URL('../app/api/pi/services/link-inspection/approve/route.ts', import.meta.url), 'utf8');
  const complete = await readFile(new URL('../app/api/pi/services/link-inspection/complete/route.ts', import.meta.url), 'utf8');
  assert.match(approve, /developerApproved: payment\.status\?\.developer_approved === true/);
  assert.match(approve, /senderWalletAddress: payment\.from_address/);
  assert.match(approve, /direction: payment\.direction/);
  assert.match(complete, /developerCompleted: payment\.status\?\.developer_completed === true/);
  assert.match(complete, /transactionVerified: payment\.status\?\.transaction_verified === true/);
  assert.match(complete, /transactionObjectVerified: payment\.transaction\?\.verified === true/);
  assert.match(complete, /senderWalletAddress: payment\.from_address/);
});

test('Link Sentinel scan rate limiting can be served from the same D1 service ledger', async () => {
  const route = await readFile(new URL('../app/api/links/analyze/route.ts', import.meta.url), 'utf8');
  assert.match(route, /consumePiServiceInspectionSlot/);
  assert.doesNotMatch(route, /consume_url_inspection_slot/);
});

test('Premium sales are owner-approved independently while Link Sentinel and D1 service billing remain disabled', async () => {
  const primary = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  const backup = JSON.parse(await readFile(new URL('../wrangler.mainnet-backup.jsonc', import.meta.url), 'utf8'));
  for (const config of [primary, backup]) {
    assert.equal(config.vars.PI_SUBSCRIPTIONS_MAINTENANCE, 'false');
    assert.equal(config.vars.PI_NEW_SALES_OWNER_APPROVED, 'true');
    assert.equal(config.vars.PI_D1_SERVICE_LEDGER_ENABLED, 'false');
    assert.equal(config.vars.PI_LINK_INSPECTION_PAYMENTS_ENABLED, 'false');
    assert.equal(config.vars.PI_SERVICE_FIVE_USE_PROMOTION_ENABLED, 'false');
  }
});

test('service promotion is gated independently and uses a 5-use seven-day, fourteen-day reward', async () => {
  const migration = await readFile(new URL('../d1/migrations/0005_link_inspection_service_and_five_use_promo.sql', import.meta.url), 'utf8');
  const runtime = await readFile(new URL('../lib/db/d1-service-usage-ledger.mjs', import.meta.url), 'utf8');
  assert.match(migration, /required_uses INTEGER NOT NULL CHECK\(required_uses=5\)/);
  assert.match(migration, /reward_days INTEGER NOT NULL CHECK\(reward_days=14\)/);
  assert.match(migration, /five-paid-service-uses-7d-v1/);
  assert.match(runtime, /CAMPAIGN_WINDOW_SECONDS = 7 \* 24 \* 60 \* 60/);
  assert.match(runtime, /CAMPAIGN_REWARD_DAYS = 14/);
  assert.match(runtime, /promotionEnabled/);
  assert.match(runtime, /activateIfPending/);
  assert.match(runtime, /COUNT\(DISTINCT payment_id\)/);
});
