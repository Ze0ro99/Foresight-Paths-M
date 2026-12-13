import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPiMainnetNetworkInsights } from '../lib/pi-mainnet-network-insights.mjs';

test('computes per-minute rates and short-window pace against hourly rolling baseline', () => {
  const result = buildPiMainnetNetworkInsights({
    windows: [
      { window_key: '15m', operation_count: 1500, payment_count: 1200, native_payment_volume: 3000, unique_senders: 100, unique_receivers: 150 },
      { window_key: '1h', operation_count: 4800, payment_count: 3600, native_payment_volume: 12000, unique_senders: 400, unique_receivers: 500 },
    ],
  });
  assert.equal(result.velocity[0].operationsPerMinute, 100);
  assert.equal(result.velocity[1].operationsPerMinute, 80);
  assert.equal(result.shortWindowMomentumPct, 25);
});

test('classifies only observed recent operation families', () => {
  const result = buildPiMainnetNetworkInsights({
    recent: [
      { operation_type: 'payment' },
      { operation_type: 'claim_claimable_balance' },
      { operation_type: 'create_claimable_balance' },
      { operation_type: 'invoke_host_function' },
      { operation_type: 'unknown_operation' },
    ],
  });
  assert.deepEqual(result.recentOperationLayers.map((row) => row.id), ['claimable_balances', 'payments', 'smart_contracts', 'other']);
  assert.equal(result.recentOperationLayers.reduce((sum, row) => sum + row.count, 0), 5);
  assert.ok(result.recommendations.some((item) => item.title === 'Soroban Activity Auditor Agent'));
  assert.ok(result.recommendations.some((item) => item.title === 'Claimable Balance Lifecycle Monitor Agent'));
});

test('counts sampled sender and receiver nodes without returning account identifiers', () => {
  const result = buildPiMainnetNetworkInsights({
    flow: [
      { from_account: 'GAAAA', to_account: 'GBBBB' },
      { from_account: 'GAAAA', to_account: 'GCCCC' },
      { source_account: 'GDDDD', to_account: 'GBBBB' },
    ],
  });
  assert.deepEqual(result.nodeSample, {
    flowRecords: 3, uniqueSenders: 2, uniqueReceivers: 2, uniqueNodes: 4, scope: 'recent_flow_sample_only',
  });
  assert.equal(JSON.stringify(result.report).includes('GAAAA'), false);
});

test('keeps momentum unavailable when rolling-window data is missing', () => {
  const result = buildPiMainnetNetworkInsights({ windows: [{ window_key: '15m', operation_count: 20 }] });
  assert.equal(result.shortWindowMomentumPct, null);
});

test('does not infer network pace or cite live windows when aggregate data is absent', () => {
  const result = buildPiMainnetNetworkInsights({ windows: [], recent: [{ operation_type: 'payment' }] });
  const monitor = result.recommendations.find((item) => item.title === 'Pi Ledger Velocity Monitor Agent');
  assert.equal(result.velocity.length, 0);
  assert.equal(result.shortWindowMomentumPct, null);
  assert.match(monitor.evidence, /Design-only draft.*deferred/i);
  assert.match(result.coverage.note, /unavailable.*deferred/i);
});

test('does not claim a complete archive or enable draft recommendations', () => {
  const result = buildPiMainnetNetworkInsights({ recent: [{ operation_type: 'payment' }] });
  assert.equal(result.coverage.completeHistoricalArchive, false);
  assert.ok(result.recommendations.every((item) => item.status === 'draft_only'));
  assert.ok(result.recommendations.some((item) => item.kind === 'contract'));
});


test('network suggestions provide actionable, evidence-scoped agent and contract draft specifications', () => {
  const result = buildPiMainnetNetworkInsights({
    windows: [
      { window_key: '15m', operation_count: 30, payment_count: 12, native_payment_volume: 15 },
      { window_key: '1h', operation_count: 100, payment_count: 44, native_payment_volume: 55 },
    ],
    recent: [
      { operation_type: 'payment' },
      { operation_type: 'create_claimable_balance' },
      { operation_type: 'invoke_host_function' },
    ],
  });
  assert.ok(result.recommendations.length >= 4);
  for (const item of result.recommendations) {
    assert.ok(item.problem.length > 20);
    assert.ok(item.expectedOutput.length > 20);
    assert.ok(item.requiredInputs.length > 0);
    assert.ok(item.implementationSteps.length >= 3);
    assert.ok(item.acceptanceChecks.length >= 3);
    assert.ok(item.requiredAccess.length > 0);
    assert.ok(item.evidenceScope.length > 20);
    assert.equal(item.status, 'draft_only');
  }
  const contract = result.recommendations.find((item) => item.kind === 'contract');
  assert.ok(contract);
  assert.match(contract.implementationSteps.join(' '), /hash-only/i);
  assert.match(contract.acceptanceChecks.join(' '), /No contract is signed/i);
});

test('Pi Mainnet portal keeps engineering workplans out of public copy without enabling execution', () => {
  const page = readFileSync(new URL('../app/portals/pi-mainnet-observatory/page.tsx', import.meta.url), 'utf8');
  for (const key of ['problem','expectedOutput','requiredInputs','implementationSteps','acceptanceChecks','requiredAccess','evidenceScope']) {
    assert.doesNotMatch(page, new RegExp('item\\.' + key));
  }
  assert.match(page, /draft_only|DRAFT ONLY/);
  assert.match(page, /No smart-contract deployment|No autonomous agent execution/);
  assert.match(page, /Public Observatory shows concise analytical concepts only/);
  assert.doesNotMatch(page, /submitTransaction|sendTransaction|invokeContract|signTransaction/);
});;
