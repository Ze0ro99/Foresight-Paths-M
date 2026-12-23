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

test('verified chain evidence remains separate from the explicitly selected private subscription ledger', async () => {
  const readiness = await read('../app/api/pi/feature-readiness/route.ts');
  assert.match(readiness, /getMainnetReleaseReadinessSnapshot/);
  assert.match(readiness, /resolveD1SubscriptionLedger/);
  assert.match(readiness, /const checkoutEnabled = paymentConfigured && subscriptionLedgerReady/);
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
