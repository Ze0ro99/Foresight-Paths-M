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

test('GitHub Release waits for Primary and Backup Workers on the exact deployed SHA', () => {
  const workflow = readFileSync(new URL('.github/workflows/publish-mainnet-release.yml', root), 'utf8');
  assert.match(workflow, /cloudflare-workers-primary-deploy\.yml/);
  assert.match(workflow, /cloudflare-workers-backup\.yml/);
  assert.match(workflow, /select\(\.head_sha == \$sha\)/);
  assert.match(workflow, /steps\.workers\.outputs\.ready == 'true'/);
  assert.match(workflow, /conclusion.*success/);
  assert.match(workflow, /timeout-minutes: 25/);
});

test('package.json and package-lock.json share the same stable release version', () => {
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const lock = JSON.parse(readFileSync(new URL('package-lock.json', root), 'utf8'));
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
});
