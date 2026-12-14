import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const portal = JSON.parse(readFileSync(new URL('../../../portals/pfo-agent-economy/portal.json', import.meta.url), 'utf8'));

test('PFO Agent Economy keeps its parent integration and deployment contract', () => {
  assert.equal(portal.id, "pfo-agent-economy");
  assert.equal(portal.integration.branch, "portal/pfo-agent-economy");
  assert.equal(portal.integration.modulePath, "portals/pfo-agent-economy");
  assert.equal(portal.integration.testPath, "tests/portals/pfo-agent-economy");
  assert.equal(portal.integration.targetBranch, 'main');
  assert.equal(portal.integration.exportMechanism, 'tracked-draft-pull-request');
  assert.equal(portal.integration.automaticMerge, false);
  assert.equal(portal.integration.productionDeployment, false);
});

test('PFO Agent Economy preserves network isolation, internal points and free-only policy', () => {
  assert.equal(portal.environment.productionNetwork, 'Pi Mainnet');
  assert.equal(portal.environment.testNetwork, 'Pi Testnet');
  assert.equal(portal.economy.checkoutOwner, 'parent-platform');
  assert.equal(portal.economy.pfoPfos, 'internal-non-transferable-points');
  assert.equal(portal.economy.existingPaymentRecordsMutable, false);
  assert.equal(portal.economy.pointTransfersEnabled, false);
  assert.equal(portal.economy.payoutsEnabled, false);
  assert.equal(portal.costPolicy.paidDependenciesAllowed, false);
  assert.equal(portal.costPolicy.paidApisAllowed, false);
});

test('PFO Agent Economy has accurately classified current source ownership', () => {
  assert.equal(portal.sourceStatus, "existing");
  assert.equal(portal.sourcePaths.length, 4);
  assert.equal(portal.lifecycle, "scaffold");
});
