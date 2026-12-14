import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const portal = JSON.parse(readFileSync(new URL('../../../portals/foresight-cyber-defense/portal.json', import.meta.url), 'utf8'));

test('Foresight Cyber Defense maintains its branch export contract', () => {
  assert.equal(portal.id, "foresight-cyber-defense");
  assert.equal(portal.integration.branch, "portal/foresight-cyber-defense");
  assert.equal(portal.integration.targetBranch, 'main');
  assert.equal(portal.integration.exportMechanism, 'tracked-draft-pull-request');
  assert.equal(portal.integration.automaticMerge, false);
  assert.equal(portal.integration.productionDeployment, false);
});

test('Foresight Cyber Defense respects network, economy and free-tier boundaries', () => {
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

test('Foresight Cyber Defense records its actual implementation state', () => {
  assert.equal(portal.sourceStatus, "existing");
  assert.equal(portal.sourcePaths.length, 2);
  assert.equal(portal.lifecycle, "scaffold");
});
