import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFeeAndRoutingQuote,
  FEE_AND_ROUTING_POLICY,
} from '../lib/pi-fee-routing-engine.mjs';

const liveStats = {
  last_ledger: '987654',
  last_ledger_base_fee: '100000',
  fee_charged: { p50: '100000', p95: '100000' },
};

test('one-stroop minimum and exact adaptive fee formula remain integer-only', () => {
  const quote = createFeeAndRoutingQuote({
    amountPi: '0.0000001',
    effortUnits: 0,
    feeStats: liveStats,
    now: new Date('2026-12-28T20:00:00.000Z'),
  });
  assert.equal(quote.serviceQuote.baseAmountStroops, '1');
  assert.equal(quote.serviceQuote.adaptiveFeeStroops, '1');
  assert.equal(quote.serviceQuote.adaptiveFeePi, '0.0000001');
  assert.equal(quote.serviceQuote.totalPayableStroops, '2');
  assert.equal(quote.serviceQuote.quoteOnly, true);
  assert.equal(quote.serviceQuote.chargeable, false);
  assert.equal(quote.policy.alphaBps, 10);
  assert.equal(quote.policy.betaStroopsPerEffortUnit, '5');
});

test('effort fee is added in integer stroops and the value component rounds upward', () => {
  const quote = createFeeAndRoutingQuote({
    amountPi: '0.0000001',
    effortUnits: 1,
    feeStats: liveStats,
  });
  assert.equal(quote.serviceQuote.effortFeeStroops, '5');
  assert.equal(quote.serviceQuote.adaptiveFeeStroops, '6');
  assert.equal(quote.serviceQuote.totalPayableStroops, '7');
});

test('five-percent boundary recommends an individual user-confirmed U2A payment', () => {
  const quote = createFeeAndRoutingQuote({
    amountPi: '0.2',
    effortUnits: 0,
    feeStats: liveStats,
  });
  assert.equal(quote.networkFee.estimatedFeePi, '0.01');
  assert.equal(quote.networkFee.ratioBps, '500');
  assert.equal(quote.routing.mode, 'direct_u2a_candidate');
  assert.equal(quote.routing.recommendation, 'individual_u2a_with_pioneer_confirmation');
  assert.equal(quote.routing.automaticExecution, false);
});

test('micro-payment above the five-percent network-cost threshold prefers existing utility credits or deferral, never a batch', () => {
  const quote = createFeeAndRoutingQuote({
    amountPi: '0.001',
    effortUnits: 1,
    feeStats: liveStats,
  });
  assert.equal(quote.networkFee.ratioBps, '100000');
  assert.equal(quote.routing.mode, 'existing_internal_utility_or_defer');
  assert.equal(quote.routing.recommendation, 'reuse_existing_pfo_utility_credit_or_defer');
  assert.equal(quote.routing.batchSettlementSupported, false);
  assert.equal(quote.batchSettlementEnabled, false);
});

test('unavailable Horizon uses the explicit fallback but cannot produce an automatic route recommendation', () => {
  const quote = createFeeAndRoutingQuote({
    amountPi: '0.001',
    effortUnits: 1,
    feeStats: null,
  });
  assert.equal(quote.networkFee.status, 'fallback');
  assert.equal(quote.networkFee.estimatedFeeStroops, '100000');
  assert.equal(quote.networkFee.estimatedFeePi, '0.01');
  assert.equal(quote.routing.status, 'unavailable');
  assert.equal(quote.routing.recommendation, null);
  assert.equal(quote.networkFee.walletFinalQuoteRequired, true);
});

test('invalid amount and effort fail closed; engine always remains preview-only', () => {
  assert.equal(createFeeAndRoutingQuote({ amountPi: '0.00000001', feeStats: liveStats }), null);
  assert.equal(createFeeAndRoutingQuote({ amountPi: '1', effortUnits: 10001, feeStats: liveStats }), null);
  assert.equal(FEE_AND_ROUTING_POLICY.quoteOnly, true);
  assert.equal(FEE_AND_ROUTING_POLICY.executionEnabled, false);
  assert.equal(FEE_AND_ROUTING_POLICY.batchSettlementEnabled, false);
});
