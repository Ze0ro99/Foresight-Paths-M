import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Pi Mainnet Activity reads verified D1 evidence as a read-only Cloudflare fallback', async () => {
  const route = await read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /getCloudflareContext\(\{ async: true \}\)/);
  assert.match(route, /createD1Client\(binding as never\)/);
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
  assert.match(route, /requestHost\.endsWith\('\.vercel\.app'\)/);
  assert.match(route, /const hasDirectD1Evidence = d1Read\.rows\.length > 0/);
  assert.match(route, /const shouldUseWorkerProxy =/);
  assert.match(route, /!hasDirectD1Evidence/);
  assert.match(route, /const d1Rows = hasDirectD1Evidence \? d1Read\.rows : workerProxyRows/);
  assert.match(route, /mainnet_worker_read_only_proxy/);
  assert.doesNotMatch(route, /process\.env\.VERCEL === '1'/);
});


test('Vercel starts the read-only Worker proxy alongside Supabase activity reads', async () => {
  const route = await read('../app/api/pi/mainnet-activity/route.ts');
  assert.ok(route.includes('const resultsPromise = Promise.allSettled'));
  assert.match(route, /const workerProxyRowsPromise = shouldUseWorkerProxy/);
  assert.ok(route.includes('Promise.all([resultsPromise, workerProxyRowsPromise])'));
});
