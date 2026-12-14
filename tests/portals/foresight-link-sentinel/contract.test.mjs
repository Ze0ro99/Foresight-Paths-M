import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const portal = JSON.parse(readFileSync(new URL('../../../../portals/foresight-link-sentinel/portal.json', import.meta.url), 'utf8'));

test('Foresight Link Sentinel keeps its parent integration and deployment contract', () => {
  assert.equal(portal.id, "foresight-link-sentinel");
  assert.equal(portal.integration.branch, "portal/foresight-link-sentinel");
  assert.equal(portal.integration.modulePath, "portals/foresight-link-sentinel");
  assert.equal(portal.integration.testPath, "tests/portals/foresight-link-sentinel");
  assert.equal(portal.integration.targetBranch, 'main');
  assert.equal(portal.integration.exportMechanism, 'tracked-draft-pull-request');
  assert.equal(portal.integration.automaticMerge, false);
  assert.equal(portal.integration.productionDeployment, false);
});

test('Foresight Link Sentinel keeps Mainnet and Testnet isolated and preserves the parent economy', () => {
  assert.equal(portal.environment.productionNetwork, 'Pi Mainnet');
  assert.equal(portal.environment.testNetwork, 'Pi Testnet');
  assert.equal(portal.environment.testnetIsolation, 'separate-app-credentials-backend-and-synthetic-data');
  assert.equal(portal.economy.checkoutOwner, 'parent-platform');
  assert.equal(portal.economy.pfoPfos, 'internal-non-transferable-points');
  assert.equal(portal.economy.existingPaymentRecordsMutable, false);
  assert.equal(portal.economy.pointTransfersEnabled, false);
  assert.equal(portal.economy.payoutsEnabled, false);
  assert.equal(portal.costPolicy.paidDependenciesAllowed, false);
  assert.equal(portal.costPolicy.paidApisAllowed, false);
});

test('Foresight Link Sentinel accurately declares whether current implementation exists', () => {
  assert.equal(portal.sourceStatus, "existing");
  assert.equal(portal.sourcePaths.length, 2);
  assert.equal(portal.lifecycle, 'scaffold');
});
