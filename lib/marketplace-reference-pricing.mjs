export type MarketplacePricingPolicy = {
  basePfosPerEffortUnit: number;
  demandPremiumBpsPerUniqueRenter: number;
  maxDemandPremiumBps: number;
  sellerMarkupCapBps: number;
};

export type MarketplaceReferenceQuote = {
  effortUnits: number;
  uniqueRenters: number;
  baseReferencePfos: number;
  demandPremiumBps: number;
  sellerMarkupBps: number;
  totalAdjustmentBps: number;
  referencePricePfos: number;
  payable: false;
  reason: 'indicative_policy_only';
};

export const STORED_MARKETPLACE_POLICY: MarketplacePricingPolicy = {
  basePfosPerEffortUnit: 100,
  demandPremiumBpsPerUniqueRenter: 25,
  maxDemandPremiumBps: 1000,
  sellerMarkupCapBps: 1500,
};

export function calculateMarketplaceReferencePrice({
  effortUnits,
  uniqueRenters,
  sellerMarkupBps = 0,
  policy = STORED_MARKETPLACE_POLICY,
}: {
  effortUnits: number;
  uniqueRenters: number;
  sellerMarkupBps?: number;
  policy?: MarketplacePricingPolicy;
}): MarketplaceReferenceQuote {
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
  const cappedSellerMarkupBps = Math.min(sellerMarkupBps, policy.sellerMarkupCapBps);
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
