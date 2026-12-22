import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Pi Mainnet Activity reads verified D1 evidence as a read-only Cloudflare fallback', async () => {
  const route = await read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /getCloudflareContext\(\{ async: true \}\)/);
  assert.match(route, /createD1Client\(binding as never\)/);
  assert.match(route, /resolveWithin\(/);
  assert.match(route, /D1_DIRECT_READ_TIMEOUT_MS/);
  assert.ok(route.includes('const d1RowsPromise = resolveWithin('));
  assert.ok(route.includes('readD1VerifiedChainRows(),'));
  assert.match(route, /listVerifiedChainRecords\(100\)/);
  assert.match(route, /normalizeD1VerifiedChainActivity/);
  assert.match(route, /chainEvidence: d1EvidenceRows/);
  assert.match(route, /pioneerUidMapped: false/);
  assert.match(route, /subscriptionEntitlementVerified: false/);
  assert.match(route, /chainEvidenceProvesSubscription: false/);
});

test('D1 evidence fallback does not replace the private subscription readiness gate', async () => {
  const readiness = await read('../app/api/pi/feature-readiness/route.ts');
  assert.match(readiness, /getMainnetReleaseReadinessSnapshot/);
  assert.match(readiness, /const checkoutEnabled = pi\.paymentsEnabled && subscriptionLedgerReady/);
  assert.doesNotMatch(readiness, /listVerifiedChainRecords/);
  assert.doesNotMatch(readiness, /chainEvidence/);
});


test('Vercel falls back to the fixed Mainnet Worker when its direct D1 binding returns no evidence', async () => {
  const route = await read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /fetchD1WorkerProxyEvidence/);
  assert.match(route, /process\.env\.VERCEL_ENV === 'production'/);
  assert.doesNotMatch(route, /requestHost\\.endsWith/);
  assert.match(route, /const shouldUseWorkerProxy = isVercelProduction && !hasDirectD1Evidence/);
  assert.match(route, /proxyDiagnostics:/);
  assert.match(route, /const hasDirectD1Evidence = d1Read\.rows\.length > 0/);
  assert.match(route, /const shouldUseWorkerProxy =/);
  assert.match(route, /!hasDirectD1Evidence/);
  assert.ok(route.includes('const d1Rows: unknown[] = hasDirectD1Evidence ? d1Read.rows : workerProxyRows;'));
  assert.match(route, /mainnet_worker_read_only_proxy/);
  assert.doesNotMatch(route, /process\.env\.VERCEL === '1'/);
});


test('Vercel starts the read-only Worker proxy alongside Supabase activity reads', async () => {
  const route = await read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /const resultsPromise = Promise\.allSettled\(names\.map/);
  assert.match(route, /const workerProxyRowsPromise = shouldUseWorkerProxy/);
  assert.match(route, /timeoutMs: D1_WORKER_ACTIVITY_PROXY_TIMEOUT_MS/);
  assert.match(route, /Promise\.all\(\[resultsPromise, workerProxyRowsPromise\]\)/);
});


test('Vercel can read D1 evidence through a minimal D1-only Worker route', async () => {
  const route = await read('../app/api/pi/verified-chain-evidence/route.ts');
  assert.match(route, /getCloudflareContext\(\{ async: true \}\)/);
  assert.match(route, /createD1Client\(binding as never\)/);
  assert.match(route, /listVerifiedChainRecords\(100\)/);
  assert.match(route, /normalizeD1VerifiedChainActivity/);
  assert.match(route, /subscriptionEntitlementVerified: false/);
  assert.match(route, /pioneerUidMapped: false/);
  assert.match(route, /max-age=15, stale-while-revalidate=45/);
  assert.doesNotMatch(route, /rest\/v1|adminRpc|fetch\s*\(/i);
});

test('subscription status avoids duplicate readiness RPCs and skips database reads for signed-out visitors', async () => {
  const route = await read('../app/api/pi/subscriptions/status/route.ts');
  const identityCheck = route.indexOf('const identity = await getPiRequestIdentity(request);');
  const signedOut = route.indexOf("status: 'signed_out'");
  const entitlementRead = route.indexOf('await getStoredPremiumEntitlement(identity.user.uid);');
  assert.ok(identityCheck >= 0 && signedOut > identityCheck);
  assert.match(route.slice(signedOut, entitlementRead), /paymentsReady: paymentsConfigured/);
  assert.ok(route.indexOf('const paymentsConfigured =') < identityCheck, 'configuration-only readiness remains available without a ledger call');
  assert.ok(entitlementRead > signedOut, 'private ledger reads occur only after Pi identity exists');
  assert.doesNotMatch(route, /isPiSubscriptionLedgerReady/);
  assert.match(route, /\['active', 'expired', 'not_subscribed'\]\.includes\(resolved\.status\)/);
});

test('subscription panel loads the fee quote once on mount, not on every status refresh', async () => {
  const panel = await read('../components/PiMonthlySubscriptionPanel.tsx');
  const refreshStart = panel.indexOf('const refresh = useCallback');
  const refreshEnd = panel.indexOf('  }, [copy.connectionUnavailable', refreshStart);
  assert.ok(refreshStart >= 0 && refreshEnd > refreshStart);
  const refreshBody = panel.slice(refreshStart, refreshEnd);
  assert.doesNotMatch(refreshBody, /loadNetworkFeeQuote/);
  assert.match(panel, /void loadNetworkFeeQuote\(\)\.then\(\(quote\) =>/);
});

test('public health readiness is briefly shared-cached to prevent duplicate recovery probes', async () => {
  const route = await read('../app/api/health/route.ts');
  assert.match(route, /s-maxage=30, stale-while-revalidate=60/);
  assert.match(route, /Vercel-CDN-Cache-Control/);
  assert.match(route, /getMainnetReleaseReadinessSnapshot/);
});
