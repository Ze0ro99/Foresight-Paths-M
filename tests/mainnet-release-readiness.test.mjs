import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);

test('Mainnet Production promotion requires verified U2A checkout readiness', () => {
  const workflow = readFileSync(new URL('.github/workflows/vercel-prebuilt-deploy.yml', root), 'utf8');
  for (const requirement of [
    'u2a.integrationImplemented !== true',
    'u2a.checkoutEnabled !== true',
    'u2a.serverApiKeyConfigured !== true',
    'u2a.receivingWalletAddressConfigured !== true',
    'u2a.portalApprovalFlag !== true',
    'u2a.paymentIntentLedgerFlag !== true',
    'u2a.entitlementLedgerFlag !== true',
    'u2a.ledgerSchemaReachable !== true',
    'u2a.completedMainnetPaymentRecorded !== true',
    'u2a.livePiBrowserTransactionVerified !== true',
    'u2a.missingRequirements.length > 0',
  ]) assert.ok(workflow.includes(requirement), 'missing release gate: ' + requirement);
});

test('package.json and package-lock.json share the same stable release version', () => {
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const lock = JSON.parse(readFileSync(new URL('package-lock.json', root), 'utf8'));
  assert.match(pkg.version, /^2\.0\.\d+$/);
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
});


test('Pi Mainnet activity reads use a short bounded server-side cache', () => {
  const route = readFileSync(new URL('app/api/pi/mainnet-activity/route.ts', root), 'utf8');
  assert.ok(route.includes("next: { revalidate: 30 }"), 'cache reads for 30 seconds to reduce repeated Supabase load');
  assert.ok(route.includes("fetchedAtUtc: new Date().toISOString()"), 'expose response fetch timestamp');
  assert.ok(route.includes("Cache-Control': 'no-store") || route.includes("'Cache-Control': 'no-store'") || route.includes("'Cache-Control': 'no-store'"), 'keep client/CDN response private; server data cache is separate');
});
