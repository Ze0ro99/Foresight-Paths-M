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
  assert.match(route, /pi_horizon_indexer_state/);
  assert.match(route, /normalizeD1WorkerIndexerStatus/);
  assert.match(route, /const d1IndexerStatus = d1Read\.indexerStatus/);
  assert.match(route, /const d1EvidenceRows = d1Rows/);
  assert.match(route, /const d1FallbackRows = filterD1FallbackRowsForRecentWindow\(\s*d1EvidenceRows\.filter/);
  assert.match(route, /const recentRows = \[\.\.\.supabaseRecentRows, \.\.\.d1FallbackRows\]/);
  assert.match(route, /const d1FlowRows = d1FallbackRows\.filter/);
  const response = route.slice(route.lastIndexOf('return NextResponse.json({'));
  assert.doesNotMatch(response, /chainEvidence|indexerStatus|indexer_last_synced_at|pioneerUidMapped|subscriptionEntitlementVerified|chainEvidenceProvesSubscription/);
});

test('verified chain evidence remains separate from the explicitly selected private subscription ledger', async () => {
  const readiness = await read('../app/api/pi/feature-readiness/route.ts');
  assert.match(readiness, /getMainnetReleaseReadinessSnapshot/);
  assert.match(readiness, /resolveD1SubscriptionLedger/);
  assert.match(readiness, /const checkoutEnabled = paymentConfigured && subscriptionLedgerReady && sales\.salesEnabled/);
  assert.match(readiness, /maintenance_new_sales_paused/);
  assert.match(readiness, /ledgerBackend: d1\.enabled \? 'cloudflare_d1' : 'supabase'/);
  assert.match(readiness, /ledgerReadyOverride: d1\.enabled \? d1\.ready : null/);
  assert.doesNotMatch(readiness, /listVerifiedChainRecords/);
  assert.doesNotMatch(readiness, /chainEvidence/);
});


test('Vercel falls back to the fixed Mainnet Worker when its direct D1 binding returns no evidence', async () => {
  const route = await read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /fetchD1WorkerProxyEvidence/);
  assert.match(route, /process\.env\.VERCEL_ENV === 'production'/);
  assert.doesNotMatch(route, /requestHost\\.endsWith/);
  assert.match(route, /const shouldUseWorkerProxy = isVercelProduction && !hasDirectD1Evidence/);
  assert.match(route, /let workerProxyDiagnostic:/);
  assert.match(route, /onDiagnostic:/);
  assert.match(route, /normalizeD1WorkerIndexerStatus\(diagnostic\.indexerStatus\)/);
  const response = route.slice(route.lastIndexOf('return NextResponse.json({'));
  assert.doesNotMatch(response, /proxyDiagnostics|workerProxyDiagnostic|errorName|candidateRows/);
  assert.match(route, /const hasDirectD1Evidence = d1Read\.rows\.length > 0/);
  assert.match(route, /const shouldUseWorkerProxy =/);
  assert.match(route, /!hasDirectD1Evidence/);
  assert.ok(route.includes('const d1Rows: unknown[] = hasDirectD1Evidence ? d1Read.rows : workerProxyRows;'));
  assert.doesNotMatch(response, /cloudflare_d1_horizon_verified_evidence|pi_horizon_mainnet/);
  assert.doesNotMatch(route, /process\.env\.VERCEL === '1'/);
});


test('Vercel starts the read-only Worker proxy alongside Supabase activity reads', async () => {
  const route = await read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /const resultsPromise = Promise\.allSettled\(names\.map/);
  assert.match(route, /const workerProxyRowsPromise = shouldUseWorkerProxy/);
  assert.match(route, /timeoutMs: D1_WORKER_ACTIVITY_PROXY_TIMEOUT_MS/);
  assert.match(route, /Promise\.all\(\[resultsPromise, workerProxyRowsPromise\]\)/);
});


test('Vercel has a bounded, read-only Cloudflare D1 evidence endpoint', async () => {
  const route = await read('../app/api/pi/verified-chain-evidence/route.ts');
  assert.match(route, /getCloudflareContext\(\{ async: true \}\)/);
  assert.match(route, /createD1Client\(binding as never\)/);
  assert.match(route, /listVerifiedChainRecords\(100\)/);
  assert.match(route, /normalizeD1VerifiedChainActivity/);
  assert.match(route, /subscriptionEntitlementVerified: false/);
  assert.match(route, /pioneerUidMapped: false/);
  assert.doesNotMatch(route, /rest\/v1|adminRpc/i);
});

test('verified-chain evidence exposes a separate read-only D1 indexer heartbeat', async () => {
  const route = await read('../app/api/pi/verified-chain-evidence/route.ts');
  assert.match(route, /pi_horizon_indexer_state/);
  assert.match(route, /normalizeD1WorkerIndexerStatus/);
  assert.match(route, /indexerStatus,/);
  assert.match(route, /subscriptionEntitlementVerified: false/);
  assert.match(route, /pioneerUidMapped: false/);
  assert.doesNotMatch(route, /rest\/v1|adminRpc/i);
});

test('subscription status avoids a duplicate readiness RPC before per-user entitlement reads', async () => {
  const route = await read('../app/api/pi/subscriptions/status/route.ts');
  const identityCheck = route.indexOf('const identity = await getPiRequestIdentity(request);');
  const signedOut = route.indexOf("status: 'signed_out'");
  const ledgerRead = route.indexOf('const resolved = d1.enabled');
  assert.ok(identityCheck >= 0 && signedOut > identityCheck);
  assert.ok(ledgerRead > signedOut);
  assert.match(route, /paymentsReady: paymentsConfigured/);
  assert.doesNotMatch(route, /isPiSubscriptionLedgerReady/);
  assert.match(route, /\['active', 'expired', 'not_subscribed'\]\.includes\(resolved.status\)/);
});

test('subscription network-fee viability is checked only before opening Pi Wallet', async () => {
  const panel = await read('../components/PiMonthlySubscriptionPanel.tsx');
  const refreshStart = panel.indexOf('const refresh = useCallback');
  const refreshEnd = panel.indexOf('  }, [copy.connectionUnavailable', refreshStart);
  assert.ok(refreshStart >= 0 && refreshEnd > refreshStart);
  assert.doesNotMatch(panel.slice(refreshStart, refreshEnd), /loadNetworkFeeQuote/);
  const quoteIndex = panel.indexOf('const latestNetworkFeeQuote = await loadNetworkFeeQuote()');
  const paymentIndex = panel.indexOf('window.Pi!.createPayment', quoteIndex);
  assert.ok(quoteIndex >= 0 && paymentIndex > quoteIndex);
  assert.match(panel, /latestNetworkFeeQuote\.status !== 'available'/);
  assert.match(panel, /latestNetworkFeeQuote\.paymentViable !== true/);
  assert.doesNotMatch(panel, /NETWORK_FEE_REFRESH_INTERVAL_MS|setInterval\(.*refreshQuote/);
  assert.doesNotMatch(panel, /networkFeeQuote\.estimatePi|networkFeeQuote\.totalUserOutlayPi/);
});

test('public aggregate health response has a short shared cache during recovery', async () => {
  const route = await read('../app/api/health/route.ts');
  assert.match(route, /s-maxage=30, stale-while-revalidate=60/);
  assert.match(route, /Vercel-CDN-Cache-Control/);
});

test('verified-chain heartbeat is preserved when no chain records are available', async () => {
  const route = await read('../app/api/pi/verified-chain-evidence/route.ts');
  assert.ok(route.includes('function unavailable(indexerStatus: ReturnType<typeof normalizeD1WorkerIndexerStatus> = null)'));
  assert.ok(route.includes('if (chainEvidence.length === 0) return unavailable(indexerStatus);'));
  assert.ok(route.includes('subscriptionEntitlementVerified: false,\n        indexerStatus,'));
});




test('public activity API returns an allowlisted payload without exposing D1, indexer, or receipt fingerprints', async () => {
  const route = await read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /toPublicActivityRows\(recentRows\)/);
  assert.match(route, /toPublicActivityRows\(flowRows\)/);
  assert.match(route, /toPublicVerifiedReceipts\(data\.verifiedAppReceipts/);
  assert.match(route, /dataFreshness: \{ status: dataFreshness\.status \}/);
  const responseStart = route.lastIndexOf('return NextResponse.json({');
  const responseEnd = route.indexOf('}, { headers: {', responseStart);
  assert.ok(responseStart >= 0 && responseEnd > responseStart);
  const response = route.slice(responseStart, responseEnd);
  for (const field of ['proxyDiagnostics', 'indexerStatus', 'fallbackRecordsAdded', 'data_source', 'evidence_sha256', 'memo_sha256', 'signatures_sha256', 'pioneerUidMapped', 'subscriptionEntitlementVerified', 'healthy_resources', 'total_resources']) {
    assert.ok(!response.includes(field), 'public response leaks ' + field);
  }
});
