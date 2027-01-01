import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  PI_CONTRACT_FLAGS,
  PI_NODE_INTERNAL_PORT_WARNINGS,
  PI_NODE_MINIMUMS,
  PI_NODE_PORTS,
  PFO_BOUNDARY,
  REPOSITORY_DECISIONS,
  TESTNET_READINESS_CHECKLIST,
  nodeSuitability,
} from '../lib/pi-contract-readiness.mjs';

test('phase25e: every contract/signing flag is closed and frozen', () => {
  assert.equal(PI_CONTRACT_FLAGS.mainnetContractEnabled, false);
  assert.equal(PI_CONTRACT_FLAGS.signingEnabled, false);
  assert.equal(PI_CONTRACT_FLAGS.subscriptionV1MainnetAllowed, false);
  for (const [name, value] of Object.entries(PI_CONTRACT_FLAGS)) {
    assert.equal(value, false, `${name} must stay false`);
  }
  assert.equal(Object.isFrozen(PI_CONTRACT_FLAGS), true);
});

test('phase25e: PFO stays internal points only, never Pi or a token', () => {
  assert.equal(PFO_BOUNDARY.internalPointsOnly, true);
  assert.equal(PFO_BOUNDARY.isPi, false);
  assert.equal(PFO_BOUNDARY.isBlockchainToken, false);
  assert.equal(PFO_BOUNDARY.onChainSettlementEnabled, false);
});

test('phase25e: testnet readiness checklist starts fully unsatisfied', () => {
  assert.ok(TESTNET_READINESS_CHECKLIST.length >= 5);
  for (const item of TESTNET_READINESS_CHECKLIST) {
    assert.equal(item.satisfied, false, `${item.id} must start unsatisfied`);
    assert.ok(item.label.length > 0);
  }
});

test('phase25e: 4 GB device is unsuitable for a node; node never required', () => {
  assert.equal(PI_NODE_MINIMUMS.dedicatedRamGb, 4);
  assert.equal(nodeSuitability(4).verdict, 'unsuitable');
  assert.equal(nodeSuitability(2).verdict, 'unsuitable');
  assert.equal(nodeSuitability(6).verdict, 'marginal');
  assert.equal(nodeSuitability(16).verdict, 'possible-but-unnecessary');
  for (const ram of [2, 4, 6, 16, 64]) {
    assert.equal(nodeSuitability(ram).requiredForApp, false);
  }
  assert.throws(() => nodeSuitability(0), TypeError);
  assert.throws(() => nodeSuitability(Number.NaN), TypeError);
  assert.throws(() => nodeSuitability('4'), TypeError);
});

test('phase25e: internal node ports carry never-expose warnings', () => {
  const warned = PI_NODE_INTERNAL_PORT_WARNINGS.map((entry) => entry.port).sort((a, b) => a - b);
  assert.deepEqual(warned, [5432, 6060, 11626]);
  for (const entry of PI_NODE_INTERNAL_PORT_WARNINGS) {
    assert.equal(entry.exposePublicly, false);
    assert.match(entry.warning, /Never expose/);
  }
  for (const port of PI_NODE_PORTS.filter((p) => p.exposure === 'internal-only')) {
    assert.equal(port.hostPort, null, `${port.service} must not publish a host port`);
  }
  const hostPorts = PI_NODE_PORTS.filter((p) => p.exposure === 'host').map((p) => p.hostPort);
  assert.deepEqual(hostPorts.sort((a, b) => a - b), [31401, 31402, 31403]);
});

test('phase25e: repository decisions defer official, reject forks for app use', () => {
  const byRepo = new Map(REPOSITORY_DECISIONS.map((entry) => [entry.repo, entry.decision]));
  assert.equal(byRepo.get('PiCoreTeam/pi-node-docker'), 'defer-reference-only');
  assert.equal(byRepo.get('Ze0ro99/pi-node-docker'), 'reject-for-app-use');
  assert.equal(byRepo.get('PiNetwork/SmartContracts'), 'defer-behind-closed-flag');
  assert.equal(byRepo.get('Ze0ro99/SmartContracts'), 'reject-for-app-use');
});

test('phase25e: module and audit doc contain no enablement or signing path', async () => {
  const [moduleSource, doc] = await Promise.all([
    readFile(new URL('../lib/pi-contract-readiness.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../docs/PI_NODE_AND_SMARTCONTRACTS_AUDIT_2027-01-01.md', import.meta.url), 'utf8'),
  ]);
  for (const flag of ['mainnetContractEnabled', 'signingEnabled', 'subscriptionV1MainnetAllowed']) {
    assert.doesNotMatch(moduleSource, new RegExp(`${flag}:\\s*true`));
    assert.match(doc, new RegExp(flag));
  }
  assert.doesNotMatch(moduleSource, /fetch\(|signTransaction|deployContract/);
  assert.match(doc, /Testnet-only v1/);
  assert.match(doc, /internal in-app points only/);
});
