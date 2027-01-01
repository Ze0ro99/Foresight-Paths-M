import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Opsaeden overview is Pi-authenticated, read-only and labels operational readiness correctly', async () => {
  const route = await readFile(new URL('../app/api/opsaeden/ops/overview/route.ts', import.meta.url), 'utf8');
  assert.match(route, /getPiRequestIdentity/);
  assert.match(route, /OPSAEDEN_ADMIN_PI_UIDS/);
  assert.match(route, /isAuthorizedOpsaedenAdmin\(identity, env\)/);
  assert.match(route, /Opsaeden administrator access is required/);
  assert.match(route, /}, 403\)/);
  assert.match(route, /method: 'GET'/);
  assert.match(route, /Cache-Control.*no-store/);
  const getStart = route.indexOf('export async function GET');
  const identityIndex = route.indexOf('getPiRequestIdentity(request)', getStart);
  const adminGateIndex = route.indexOf('isAuthorizedOpsaedenAdmin(identity, env)', getStart);
  const probeIndex = route.indexOf('const [horizon, supabase, d1, publicCache, sharedLimiterHealth]', getStart);
  assert.ok(identityIndex >= getStart && adminGateIndex > identityIndex && probeIndex > adminGateIndex,
    'non-admin callers must be rejected before infrastructure probes run');
  assert.doesNotMatch(route, /x-admin|request\.json\(\).*role|headers\.get\(['"]role/);
  assert.match(route, /read_only_operations_director/);
  assert.match(route, /operational_readiness_index/);
  assert.match(route, /not a probability of network or economic collapse/);
  assert.match(route, /calibratedProbabilityAvailable: false/);
  assert.doesNotMatch(route, /\.insert\(|\.update\(|\.delete\(|\.batch\(/);
  assert.doesNotMatch(route, /GenUI\.runAction|wallet\.send|payments\/approve/);
});

test('Opsaeden inspects Pi Horizon, Supabase, private D1, public cache, AI bindings and maintenance gates', async () => {
  const route = await readFile(new URL('../app/api/opsaeden/ops/overview/route.ts', import.meta.url), 'utf8');
  assert.match(route, /api\.mainnet\.minepi\.com\/ledgers/);
  assert.match(route, /probeSupabaseDataPlane/);
  assert.match(route, /createD1ServiceUsageLedger/);
  assert.match(route, /readPublicCache/);
  assert.match(route, /ABU_SAIDEN_RATE_LIMITER/);
  assert.match(route, /probeAbuSaidenAiBudgetHealth/);
  assert.match(route, /resolveAbuSaidenLimiterNamespace/);
  assert.match(route, /sharedLimiterHealth[.]available/);
  assert.match(route, /quotaTablePresent/);
  assert.doesNotMatch(route, /reserveAbuSaidenAiBudget/);
  assert.match(route, /PI_SUBSCRIPTIONS_MAINTENANCE/);
  assert.match(route, /env\.PINETWORK_API_KEY/);
  assert.match(route, /\^G\[A-Z2-7\]\{55\}\$/);
  assert.match(route, /PI_D1_SERVICE_LEDGER_ENABLED/);
  assert.match(route, /PI_SERVICE_FIVE_USE_PROMOTION_ENABLED/);
});

test('Opsaeden UI distinguishes live signals from disabled gates and uncalibrated economic risk', async () => {
  const component = await readFile(new URL('../components/OpsaedenControlRoom.tsx', import.meta.url), 'utf8');
  const page = await readFile(new URL('../app/portals/opsaeden/page.tsx', import.meta.url), 'utf8');
  assert.match(component, /OPSAEDEN/);
  assert.match(component, /readiness[.]index/);
  assert.match(component, /NOT CALIBRATED/);
  assert.match(component, /Read-only intelligence operations director/);
  assert.match(component, /fiveUsePromotion/);
  assert.match(component, /Shared limiter health/);
  assert.match(component, /No quota reserved in advance/);
  assert.match(component, /copyReport/);
  assert.match(page, /OpsaedenControlRoom/);
  assert.doesNotMatch(component, /Pi\.createPayment|onReadyForServerApproval|private_key|seed_phrase/i);
});
