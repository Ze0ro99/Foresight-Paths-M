import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAdaptiveFeeQuote, ADAPTIVE_FEE_POLICY } from '../lib/pi-adaptive-fee-quote.mjs';

test('adaptive service fee applies a one-stroop floor and exact 0.1% plus effort formula', () => {
  const minimum = calculateAdaptiveFeeQuote('0.0000001', 0);
  assert.equal(minimum.adaptiveFeeStroops, '1');
  assert.equal(minimum.adaptiveFeePi, '0.0000001');
  assert.equal(minimum.totalPayablePi, '0.0000002');
  const ordinary = calculateAdaptiveFeeQuote('1', 1);
  assert.equal(ordinary.adaptiveFeeStroops, '10005');
  assert.equal(ordinary.adaptiveFeePi, '0.0010005');
  assert.equal(ordinary.totalPayablePi, '1.0010005');
});

test('fee arithmetic uses exact integer stroops and rounds the value component up', () => {
  const quote = calculateAdaptiveFeeQuote('0.0000001', 1);
  assert.equal(quote.adaptiveFeeStroops, '6');
  assert.equal(quote.totalPayableStroops, '7');
  assert.equal(calculateAdaptiveFeeQuote('0.00000001', 1), null);
  assert.equal(calculateAdaptiveFeeQuote('0.1 Pi', 1), null);
});

test('invalid, fractional, negative and excessive effort input fails closed', () => {
  for (const value of [-1, 1.5, '1.2', '1e3', 10001, 'NaN', {}]) {
    assert.equal(calculateAdaptiveFeeQuote('1', value), null);
  }
});

test('advisory quotes cannot charge or include network fees', () => {
  const quote = calculateAdaptiveFeeQuote('0.5', 3);
  assert.equal(quote.quoteOnly, true);
  assert.equal(quote.payable, false);
  assert.equal(quote.chargeable, false);
  assert.equal(quote.networkFeeIncluded, false);
  assert.equal(quote.effortSource, 'client_estimate_untrusted');
  assert.equal(ADAPTIVE_FEE_POLICY.chargeable, false);
});


test('adaptive micro-fee floor starts at exactly one stroop when effort is zero', () => {
  const minimum = calculateAdaptiveFeeQuote('0.0000001', 0);
  assert.equal(minimum.minimumFeeStroops, '1');
  assert.equal(minimum.adaptiveFeeStroops, '1');
  assert.equal(minimum.adaptiveFeePi, '0.0000001');
});

test('the default effort premium is additive and remains a draft, not an enabled tariff', () => {
  const quote = calculateAdaptiveFeeQuote('0.0000001', 1);
  assert.equal(quote.adaptiveFeeStroops, '6');
  assert.equal(quote.effortFeeStroops, '5');
  assert.equal(quote.chargeable, false);
  assert.equal(quote.payable, false);
});
