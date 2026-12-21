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


test('Vercel falls back to the fixed Mainnet Worker only when no direct D1 binding exists', async () => {
  const route = await read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /fetchD1WorkerProxyEvidence/);
  assert.match(route, /d1Read\.bindingAvailable/);
  assert.match(route, /process\.env\.VERCEL_ENV === 'production'/);
  assert.match(route, /process\.env\.VERCEL === '1'/);
  assert.match(route, /requestHost\.endsWith\('\.vercel\.app'\)/);
  assert.match(route, /d1Read\.rows/);
});
