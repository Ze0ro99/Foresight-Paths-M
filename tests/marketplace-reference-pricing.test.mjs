import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMarketplaceReferencePrice,
  STORED_MARKETPLACE_POLICY,
} from '../lib/marketplace-reference-pricing.mjs';

test('marketplace reference uses the stored base cost per effort unit', () => {
  const quote = calculateMarketplaceReferencePrice({ effortUnits: 10, uniqueRenters: 0 });
  assert.equal(quote.baseReferencePfos, 1000);
  assert.equal(quote.referencePricePfos, 1000);
  assert.equal(quote.payable, false);
});

test('demand premium adds 25 bps per unique renter and caps at 1000 bps', () => {
  const quote = calculateMarketplaceReferencePrice({
    effortUnits: 10,
    uniqueRenters: 100,
    sellerMarkupBps: 0,
  });
  assert.equal(quote.demandPremiumBps, 1000);
  assert.equal(quote.referencePricePfos, 1100);
});

test('total adjustment caps at +15% over cost, demand first', () => {
  const quote = calculateMarketplaceReferencePrice({
    effortUnits: 2,
    uniqueRenters: 40,
    sellerMarkupBps: 5000,
  });
  assert.equal(quote.demandPremiumBps, 1000);
  assert.equal(quote.sellerMarkupBps, 500);
  assert.equal(quote.totalAdjustmentBps, 1500);
  assert.equal(quote.referencePricePfos, 230);
});

test('marketplace reference never creates a payable quote', () => {
  const quote = calculateMarketplaceReferencePrice({
    effortUnits: 34,
    uniqueRenters: 200,
    sellerMarkupBps: STORED_MARKETPLACE_POLICY.sellerMarkupCapBps,
  });
  assert.equal(quote.referencePricePfos, 3910);
  assert.equal(quote.payable, false);
  assert.equal(quote.reason, 'indicative_policy_only');
});

test('invalid inputs and invalid policy values are rejected', () => {
  assert.throws(() => calculateMarketplaceReferencePrice({ effortUnits: 0, uniqueRenters: 0 }), RangeError);
  assert.throws(() => calculateMarketplaceReferencePrice({ effortUnits: 2, uniqueRenters: -1 }), RangeError);
  assert.throws(() => calculateMarketplaceReferencePrice({ effortUnits: 2, uniqueRenters: 0, sellerMarkupBps: -1 }), RangeError);
  assert.throws(() => calculateMarketplaceReferencePrice({
    effortUnits: 2,
    uniqueRenters: 0,
    policy: { ...STORED_MARKETPLACE_POLICY, basePfosPerEffortUnit: 1.5 },
  }), RangeError);
});
