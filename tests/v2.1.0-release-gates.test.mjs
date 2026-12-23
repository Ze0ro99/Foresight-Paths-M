import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('v2.1.0 candidate keeps Mainnet payment and entitlement gates closed in both Workers', async () => {
  for (const path of ['../wrangler.jsonc', '../wrangler.mainnet-backup.jsonc']) {
    const config = await read(path);
    for (const flag of [
      'PI_PAYMENTS_ENABLED',
      'PI_PAYMENT_INTENT_LEDGER_READY',
      'PI_ENTITLEMENT_LEDGER_ENABLED',
      'PI_MAINNET_PAYMENTS_APPROVED',
    ]) {
      assert.match(config, new RegExp('"' + flag + '"\\s*:\\s*"false"'), path + ' must keep ' + flag + ' fail-closed');
    }
    assert.match(config, /"PI_MAINNET_APP_ENABLED"\s*:\s*"true"/);
    assert.match(config, /"PI_SANDBOX_MODE"\s*:\s*"false"/);
  }
});

test('referral enrollment remains server-identity-bound and service-role-only', async () => {
  const route = await read('../app/api/pi/referrals/route.ts');
  const library = await read('../lib/pi-referrals.mjs');
  const migration = await read('../supabase/migrations/20261207224000_pi_referral_rewards.sql');

  assert.match(route, /getPiRequestIdentity\(request\)/);
  assert.match(route, /identity\.user\.uid/);
  assert.doesNotMatch(route, /parsed\.value\.uid|parsed\.value\.referrer/);
  assert.match(library, /callReferralRpc\('register_pi_referral_user'/);
  assert.match(migration, /pi_referrals_no_self_referral/);
  assert.match(migration, /referred_pi_uid text primary key/);
  assert.match(migration, /v_qualified < v_milestone \* 5/);
  assert.match(migration, /interval '30 days'/);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /revoke all on table public\.pi_referrals from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.register_pi_referral_user\(text, text\) to service_role/i);
  assert.equal((migration.match(/security invoker/gi) ?? []).length, 3);
  assert.doesNotMatch(migration, /security definer/i);
});

test('U2A completion still requires the approved server intent and verified Pi read-back', async () => {
  const complete = await read('../app/api/pi/subscriptions/complete/route.ts');
  assert.match(complete, /getPiRequestIdentity\(request\)/);
  assert.match(complete, /readPiSubscriptionPaymentIntent/);
  assert.match(complete, /validateMonthlyPayment/);
  assert.match(complete, /developer_completed/);
  assert.match(complete, /transaction_verified/);
  assert.match(complete, /transaction\?\.txid/);
  assert.match(complete, /grantMonthlySubscription/);
});

test('D1 chain-evidence fallback cannot create payment intents or subscription entitlements', async () => {
  const fallback = await read('../lib/pi-mainnet-d1-fallback.mjs');
  assert.doesNotMatch(fallback, /grantMonthlySubscription|pi_subscription_entitlements|pi_subscription_payments|pi_payment_intents/i);
});

test('Mainnet recovery tooling refuses a foreign target and verifies completed pg_dump output', async () => {
  const recovery = await read('../scripts/supabase-recovery.mjs');
  assert.match(recovery, /assertMainnetDatabaseTarget/);
  assert.match(recovery, /pg_dump 17 or later is required/);
  assert.match(recovery, /completion footer is missing/);
  assert.match(recovery, /hashFileSha256/);
  assert.match(recovery, /Read-only diagnostics failed/);
});

test('v2.1.0 locks the patched postcss selector parser release', async () => {
  const packageJson = JSON.parse(await read('../package.json'));
  const lockfile = JSON.parse(await read('../package-lock.json'));
  const locked = lockfile.packages?.['node_modules/postcss-selector-parser'];
  assert.equal(packageJson.overrides?.['postcss-selector-parser'], '6.1.6');
  assert.equal(locked?.version, '6.1.6');
  assert.equal(
    locked?.integrity,
    'sha512-BK87/Qgti3DIcgS2PaCVoteFIkjIFvCJBizZDIVSjdlFNg4Jv+SRqbN2JONb/qQUH4ZFqfXYF+izg15W2HVRvA=='
  );
});
