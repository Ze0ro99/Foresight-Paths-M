import test from 'node:test';
import assert from 'node:assert/strict';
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
    flowRecords: 3, uniqueSenders: 2, uniqueReceivers: 3, uniqueNodes: 4, scope: 'recent_flow_sample_only',
  });
  assert.equal(JSON.stringify(result.report).includes('GAAAA'), false);
});

test('keeps momentum unavailable when rolling-window data is missing', () => {
  const result = buildPiMainnetNetworkInsights({ windows: [{ window_key: '15m', operation_count: 20 }] });
  assert.equal(result.shortWindowMomentumPct, null);
});

test('does not claim a complete archive or enable draft recommendations', () => {
  const result = buildPiMainnetNetworkInsights({ recent: [{ operation_type: 'payment' }] });
  assert.equal(result.coverage.completeHistoricalArchive, false);
  assert.ok(result.recommendations.every((item) => item.status === 'draft_only'));
  assert.ok(result.recommendations.some((item) => item.kind === 'contract'));
});
