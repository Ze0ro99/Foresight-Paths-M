/**
 * Per-item publishing intent for agents and smart-contract drafts:
 * `private` (keep it to yourself), `rent` (publish a rental listing) or
 * `sale` (publish with a sale intent).
 *
 * Honesty boundary: an intent is a classification / publishing intention
 * only. Marketplace settlement and any actual sale stay disabled behind
 * their release gates, so choosing `sale` or `rent` never creates a
 * charge, entitlement, ownership transfer or payout, and never promises
 * profit. PFO/PFOs are internal in-app points only — not Pi, not an
 * alternative currency, with no exchange rate, transfer or withdrawal.
 * Where a reference price is shown, the combined demand premium + seller
 * markup is capped at +15% over the estimated cost basis, and publishing
 * still passes the originality (anti-copy) guard.
 */
export const LISTING_INTENTS = Object.freeze(['private', 'rent', 'sale']);

export const LISTING_INTENT_POLICY = Object.freeze({
  /** Demand premium + seller markup together never exceed +15% over cost. */
  totalAdjustmentCapBps: 1500,
  pointsNature: 'internal_app_points_only',
  settlement: 'disabled',
  saleSettlement: 'disabled',
  payable: false,
  profitPromise: false,
  originalityGuardRequired: true,
});

export function isListingIntent(value) {
  return LISTING_INTENTS.includes(value);
}

/**
 * Describe what an intent does and does not do, so every surface (market
 * publish form, catalogue badge, studio draft) states the same limits.
 */
export function describeListingIntent(intent) {
  const normalized = isListingIntent(intent) ? intent : 'private';
  return {
    intent: normalized,
    /** Only rent/sale intents are published to the catalogue. */
    publishable: normalized !== 'private',
    /** Sale intent is recorded on the listing; the sale itself is gated. */
    saleEnabled: normalized === 'sale',
    settlement: LISTING_INTENT_POLICY.settlement,
    payable: false,
    profitPromise: false,
    pointsNature: LISTING_INTENT_POLICY.pointsNature,
    totalAdjustmentCapBps: LISTING_INTENT_POLICY.totalAdjustmentCapBps,
    originalityGuardRequired: normalized !== 'private',
  };
}

/**
 * Classify an existing catalogue/own listing (or an unpublished agent)
 * from the fields the marketplace already stores. A published listing can
 * carry both a rental price and a sale intent; that is reported honestly
 * as `rent_and_sale` instead of pretending it is only one of them.
 *
 * @param {{status?:string, saleEnabled?:boolean, pricePfos?:string|null,
 *   salePricePfos?:string|null} | null | undefined} listing
 * @returns {'private'|'rent'|'sale'|'rent_and_sale'}
 */
export function classifyListingIntent(listing) {
  if (!listing || typeof listing !== 'object') return 'private';
  if (listing.status && listing.status !== 'published') return 'private';
  const hasRent = typeof listing.pricePfos === 'string' && listing.pricePfos.trim() !== '';
  const hasSale = listing.saleEnabled === true
    && typeof listing.salePricePfos === 'string' && listing.salePricePfos.trim() !== '';
  if (hasRent && hasSale) return 'rent_and_sale';
  if (hasSale) return 'sale';
  if (hasRent) return 'rent';
  // Published without a usable price is not offered for rent or sale.
  return listing.status === 'published' ? 'rent' : 'private';
}
