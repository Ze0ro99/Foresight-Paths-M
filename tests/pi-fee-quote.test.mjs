import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePlatformFeeQuote, normalizePlatformFeeBps } from '../lib/pi-fee-quote.mjs';

test('platform fee is calculated in integer stroops from the entered amount', () => {
  const quote = calculatePlatformFeeQuote('1', 100);
  assert.equal(quote.amountPi, '1');
  assert.equal(quote.feeBps, 100);
  assert.equal(quote.platformFeePi, '0.01');
  assert.equal(quote.netAmountPi, '0.99');
  assert.equal(quote.feeNeverExceedsAmount, true);
  assert.equal(quote.quoteOnly, true);
});

test('platform fee is capped at the payment amount, including tiny amounts', () => {
  const quote = calculatePlatformFeeQuote('0.0000001', 10000);
  assert.equal(quote.platformFeeStroops, quote.amountStroops);
  assert.equal(quote.netAmountStroops, '0');
  assert.equal(quote.feeNeverExceedsAmount, true);
});

test('invalid or absent fee configuration safely defaults to zero', () => {
  assert.deepEqual(normalizePlatformFeeBps('not-a-rate'), { feeBps: 0, configured: false, rateWasCapped: false });
  const quote = calculatePlatformFeeQuote('0.25');
  assert.equal(quote.platformFeePi, '0');
  assert.equal(quote.netAmountPi, '0.25');
});

test('fee rates above 100 percent are clamped to the payment amount', () => {
  const normalized = normalizePlatformFeeBps('15000');
  assert.equal(normalized.feeBps, 10000);
  assert.equal(normalized.rateWasCapped, true);
  const quote = calculatePlatformFeeQuote('0.5', '15000');
  assert.equal(quote.platformFeePi, '0.5');
  assert.equal(quote.netAmountPi, '0');
});
