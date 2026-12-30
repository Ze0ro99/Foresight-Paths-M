/**
 * @typedef {Object} MarketplacePricingPolicy
 * @property {number} basePfosPerEffortUnit
 * @property {number} demandPremiumBpsPerUniqueRenter
 * @property {number} maxDemandPremiumBps
 * @property {number} sellerMarkupCapBps
 */

/**
 * @typedef {Object} MarketplaceReferenceQuote
 * @property {number} effortUnits
 * @property {number} uniqueRenters
 * @property {number} baseReferencePfos
 * @property {number} demandPremiumBps
 * @property {number} sellerMarkupBps
 * @property {number} totalAdjustmentBps
 * @property {number} referencePricePfos
 * @property {false} payable
 * @property {'indicative_policy_only'} reason
 */

/** @type {MarketplacePricingPolicy} */
export const STORED_MARKETPLACE_POLICY = {
  basePfosPerEffortUnit: 100,
  demandPremiumBpsPerUniqueRenter: 25,
  maxDemandPremiumBps: 1000,
  sellerMarkupCapBps: 1500,
};

/**
 * Calculates an advisory marketplace reference only. It never creates a
 * payable offer, wallet mutation, entitlement, or payment intent.
 *
 * @param {Object} input
 * @param {number} input.effortUnits
 * @param {number} input.uniqueRenters
 * @param {number} [input.sellerMarkupBps=0]
 * @param {MarketplacePricingPolicy} [input.policy=STORED_MARKETPLACE_POLICY]
 * @returns {MarketplaceReferenceQuote}
 */
export function calculateMarketplaceReferencePrice({
  effortUnits,
  uniqueRenters,
  sellerMarkupBps = 0,
  policy = STORED_MARKETPLACE_POLICY,
}) {
  if (!Number.isSafeInteger(effortUnits) || effortUnits < 1 || effortUnits > 10000) {
    throw new RangeError('effortUnits must be an integer from 1 to 10000.');
  }
  if (!Number.isSafeInteger(uniqueRenters) || uniqueRenters < 0 || uniqueRenters > 1000000) {
    throw new RangeError('uniqueRenters must be a non-negative integer.');
  }
  if (!Number.isSafeInteger(sellerMarkupBps) || sellerMarkupBps < 0) {
    throw new RangeError('sellerMarkupBps must be a non-negative integer.');
  }
  for (const [key, value] of Object.entries(policy)) {
    if (!Number.isSafeInteger(value) || value < 0 || value > 100000) {
      throw new RangeError('Invalid marketplace policy value: ' + key);
    }
  }

  const baseReferencePfos = effortUnits * policy.basePfosPerEffortUnit;
  const demandPremiumBps = Math.min(
    uniqueRenters * policy.demandPremiumBpsPerUniqueRenter,
    policy.maxDemandPremiumBps,
  );
  // Total adjustment (demand premium + seller markup) is capped at +15%
  // over cost, matching the database ceiling. Demand applies first; the
  // seller markup only takes the remaining headroom.
  const cappedSellerMarkupBps = Math.min(
    sellerMarkupBps,
    policy.sellerMarkupCapBps,
    Math.max(0, 1500 - demandPremiumBps),
  );
  const totalAdjustmentBps = demandPremiumBps + cappedSellerMarkupBps;
  const referencePricePfos = Math.ceil(
    (baseReferencePfos * (10000 + totalAdjustmentBps)) / 10000,
  );

  return {
    effortUnits,
    uniqueRenters,
    baseReferencePfos,
    demandPremiumBps,
    sellerMarkupBps: cappedSellerMarkupBps,
    totalAdjustmentBps,
    referencePricePfos,
    payable: false,
    reason: 'indicative_policy_only',
  };
}
