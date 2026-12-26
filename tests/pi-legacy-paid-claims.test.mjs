import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('legacy-payer import is restricted to the configured exact Pi UID allowlist', async () => {
  const route = await read('../app/api/pi/legacy-paid-claims/route.ts');
  assert.match(route, /PI_LEGACY_PAID_ADMIN_UIDS/);
  assert.match(route, /getPiRequestIdentity\(request\)/);
  assert.match(route, /allowed\.includes\(uid\)/);
  assert.match(route, /records\.length !== 18/);
  assert.match(route, /readPiPayment\(cleanPaymentId/);
  assert.match(route, /const piUid = payment\?\.user_uid/);
  assert.doesNotMatch(route, /record\.piUid/);
  assert.match(route, /parsed\.value\.action === 'claim'/);
  assert.match(route, /request\.headers\.get\('origin'\) !== request\.nextUrl\.origin/);
  assert.match(route, /export async function POST\(request: NextRequest\)/);
});

test('each imported historic payer row is independently matched to an official completed Mainnet U2A receipt', async () => {
  const route = await read('../app/api/pi/legacy-paid-claims/route.ts');
  for (const check of [
    /payment\.user_uid === cleanUid/,
    /payment\.direction === 'user_to_app'/,
    /payment\.network === 'Pi Network'/,
    /payment\.from_address === cleanWallet/,
    /payment\.to_address === config\.walletAddress/,
    /payment\.status\?\.developer_completed === true/,
    /payment\.status\?\.transaction_verified === true/,
    /payment\.transaction\?\.verified === true/,
    /metadata\.planKey === PI_MONTHLY_PASS\.planKey/,
  ]) assert.match(route, check);
  assert.match(route, /amountStroops === PI_MONTHLY_PASS.amountStroops/);
  assert.match(route, /No claims were imported/);
});

test('legacy import accepts exactly 18 unique verified records and awards one 30-day entitlement per UID', async () => {
  const migration = await read('../supabase/migrations/20261223110000_pi_community_compensation_and_legacy_paid.sql');
  assert.match(migration, /jsonb_array_length\(p_records\) <> 18/);
  assert.match(migration, /wallet_address text not null unique/);
  assert.match(migration, /payment_id text not null unique/);
  assert.match(migration, /txid text not null unique/);
  assert.match(migration, /pi_uid text primary key/);
  assert.match(migration, /v_claim\.claimed_at is not null/);
  assert.match(migration, /expires_at = greatest\(public\.pi_subscription_entitlements\.expires_at, v_now\)[\s\S]*interval '30 days'/);
  assert.match(migration, /grant execute on function public\.claim_pi_legacy_paid_account\(text\) to service_role/i);
  assert.match(migration, /grant execute on function public\.import_pi_legacy_paid_accounts\(text, jsonb\) to service_role/i);
});

test('legacy payer import form requires wallet address and original Pi payment ID while deriving UID from the official receipt', async () => {
  const page = await read('../app/portals/legacy-paid-claims/page.tsx');
  assert.doesNotMatch(page, /row\.piUid/);
  assert.match(page, /G\.\.\. wallet address/);
  assert.match(page, /Original Pi payment ID/);
  assert.match(page, /18/);
  assert.match(page, /عنوان المحفظة وحده غير كافٍ/);
  assert.match(page, /معرّف عملية الدفع الأصلية/);
  const provider = await read('../components/auth/PiSessionProvider.tsx');
  assert.match(provider, /claimLegacyPaidEntitlementAfterSignIn\(\)/);
  assert.match(provider, /method: 'POST'[\s\S]*action: 'claim'/);
  assert.match(provider, /foresight:legacy-paid-claim-granted/);
  const toast = await read('../components/LegacyPaidClaimToast.tsx');
  assert.match(toast, /تم تسجيل استحقاق شهر مجاني لحسابك/);
});


test('legacy imports and automatic claims have independent default-off server feature flags', async () => {
  assert.match(route, /PI_LEGACY_PAID_CLAIMS_ENABLED === 'true'/);
  assert.match(route, /PI_LEGACY_PAID_IMPORT_ENABLED === 'true'/);
  const claimsGate = route.indexOf("if (!isLegacyPaidClaimsEnabled())");
  const claimRpc = route.indexOf('claimPiLegacyPaidAccount(identity.user.uid)');
  const importGate = route.indexOf("if (!isLegacyPaidImportEnabled())");
  const importRpc = route.indexOf('importPiLegacyPaidAccounts({');
  assert.ok(claimsGate >= 0 && claimRpc > claimsGate);
  assert.ok(importGate >= 0 && importRpc > importGate);
  assert.match(route, /status: 'disabled', reason: 'feature_disabled'/);
});
