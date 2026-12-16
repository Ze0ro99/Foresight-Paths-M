import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('Link Sentinel checkout discloses the exact 0.00003 Pi per-use price', () => {
  const panel = read('components/LinkScannerPanel.tsx');
  assert.match(panel, /LINK_INSPECTION_AMOUNT_PI\s*=\s*0\.00003/);
  assert.match(panel, /amount:\s*LINK_INSPECTION_AMOUNT_PI/);
  assert.match(panel, /0\.00003 Pi/);
  assert.match(panel, /copy\.networkFeeEstimate/);
  assert.match(panel, /copy\.estimatedTotal/);
  assert.match(panel, /authenticate\(\['username', 'payments'\]/);
});

test('target validation happens before Pi checkout and makes no HTTP request to the target', () => {
  const panel = read('components/LinkScannerPanel.tsx');
  const preflight = panel.indexOf("fetch('/api/links/preflight'");
  const creditLookup = panel.indexOf("fetch('/api/pi/services/link-inspection/credits'");
  const paymentStart = panel.indexOf('await startPaidInspection(accessToken, requestId)');
  assert.ok(preflight >= 0 && creditLookup > preflight && paymentStart > creditLookup);
  assert.match(panel, /window\.Pi!\.createPayment/);
  const route = read('app/api/links/preflight/route.ts');
  assert.match(route, /validatePublicUrlTarget/);
  assert.doesNotMatch(route, /inspectPublicUrl\(/);
  const inspector = read('lib/safe-url-inspector.mjs');
  assert.match(inspector, /export async function validatePublicUrlTarget/);
  assert.match(inspector, /httpRequestMade: false/);
});

test('scan endpoint inspects successfully before consuming the paid credit', () => {
  const route = read('app/api/links/analyze/route.ts');
  const precheck = route.indexOf('await readPiServicePaymentIntent(');
  const inspect = route.indexOf('await inspectPublicUrl(body.url');
  const consume = route.indexOf('await consumePiServiceUsageCredit(');
  // Match the awaited call sites, not the import declaration at the top of the module.
  assert.ok(precheck >= 0 && inspect > precheck, 'a completed, owner-scoped credit must be checked before target inspection');
  assert.ok(inspect >= 0 && consume > inspect, 'successful inspection must precede paid-credit consumption');
  assert.match(route, /intent\.consumedRequestId!==requestId\|\|intent\.consumedTargetSha256!==targetHash/);
  assert.match(route, /paymentId/);
  assert.match(route, /requestId/);
  assert.match(route, /Failed\/unsafe\/timed-out scans must/);
  assert.doesNotMatch(route, /isLinkInspectionPaymentEnabled/);
});

test('server approval and completion independently validate exact Mainnet U2A payment details', () => {
  const approve = read('app/api/pi/services/link-inspection/approve/route.ts');
  const complete = read('app/api/pi/services/link-inspection/complete/route.ts');
  assert.match(approve, /validateLinkInspectionPayment/);
  assert.match(approve, /developer_approved/);
  assert.match(approve, /recordPiServicePaymentIntent/);
  assert.match(complete, /readPiServicePaymentIntent/);
  assert.match(complete, /developer_completed/);
  assert.match(complete, /transaction_verified/);
  assert.match(complete, /transaction\?\.verified/);
  assert.match(complete, /recordPiServicePaymentIntent/);
});

test('per-use ledger is separate from Premium and restricted to server-side functions', () => {
  const migration = read('supabase/migrations/20261215130000_pi_service_usage_payment_ledger.sql');
  assert.match(migration, /amount_stroops bigint not null check \(amount_stroops = 300\)/);
  assert.match(migration, /service_key text not null check \(service_key = 'link-inspection'\)/);
  assert.match(migration, /txid text unique/);
  assert.equal(migration.includes('references public.user_wallets'), false);
  assert.equal(migration.includes('insert into public.user_wallets'), false);
  assert.match(migration, /alter table public\.pi_service_payment_intents enable row level security/i);
  assert.match(migration, /revoke all on public\.pi_service_payment_intents from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant select on public\.pi_service_payment_intents to service_role/i);
  assert.match(migration, /grant execute on function public\.record_pi_service_payment_intent[\s\S]*to service_role/i);
  assert.match(migration, /grant execute on function public\.consume_pi_service_usage_credit[\s\S]*to service_role/i);
  assert.ok(migration.includes("pg_catalog.to_regprocedure('public.record_pi_service_payment_intent(text,text,text,text,text,jsonb,text)')"));
  assert.ok(migration.includes("pg_catalog.to_regprocedure('public.consume_pi_service_usage_credit(text,text,text,uuid,text)')"));
  assert.match(migration, /network in \\(\s*'Pi Network'\s*,\s*'Pi Testnet'\s*\\)/);
  assert.ok(migration.includes('consumed_target_sha256'));
  assert.ok(migration.includes('v_existing.consumed_request_id = p_request_id'));
  assert.ok(migration.includes('v_existing.consumed_target_sha256 = lower(p_target_sha256)'));
  assert.doesNotMatch(migration, /pg_get_function_identity_arguments/);
  assert.doesNotMatch(migration, /pi_subscription_entitlements\s+(?:insert|update|delete)/i);
  assert.ok(migration.includes("return jsonb_build_object('ok', false, 'status', 'already_consumed', 'idempotent', false)"));
});

test('the new service remains hard-disabled until an explicit deployment flag is enabled', () => {
  const envExample = read('.env.example');
  const preflight = read('app/api/links/preflight/route.ts');
  const approve = read('app/api/pi/services/link-inspection/approve/route.ts');
  assert.match(envExample, /PI_LINK_INSPECTION_PAYMENTS_ENABLED=false/);
  assert.doesNotMatch(preflight, /PI_LINK_INSPECTION_PAYMENTS_ENABLED/);
  assert.match(approve, /isLinkInspectionPaymentEnabled\(\)/);
  const credits = read('app/api/pi/services/link-inspection/credits/route.ts');
  assert.match(credits, /purchaseEnabled: isLinkInspectionPaymentEnabled\(\)/);
  assert.ok(credits.includes(String.raw`Bearer\s+(\S{20,8192})`));
  const complete = read('app/api/pi/services/link-inspection/complete/route.ts');
  assert.doesNotMatch(complete, /isLinkInspectionPaymentEnabled/);
});
