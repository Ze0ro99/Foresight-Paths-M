/**
 * Verified rent/buy intent requests + owner listing management (phase 23c).
 *
 * An intent request records that a Pi-verified Pioneer wants to rent or buy
 * a published listing. It is NOT a payment, reservation, entitlement,
 * ownership transfer or promise: `payable` is always false and settlement
 * stays disabled behind its release gates. PFO/PFOs are internal in-app
 * points only — not Pi, not an alternative currency, with no exchange
 * rate, transfer or withdrawal. Reference prices remain capped so demand
 * premium + seller markup together never exceed +15% over the estimated
 * cost basis; a listing priced above that ceiling cannot collect intent
 * until the owner reprices. When buying costs many rental periods,
 * renting the existing listing is suggested instead of duplicating or
 * over-committing. Publishing still passes the originality (anti-copy)
 * guard in lib/agent-ip-guard.mjs; this module never bypasses it.
 */
import { classifyListingIntent, isListingIntent } from './listing-intent.mjs';

export const INTENT_REQUEST_POLICY = Object.freeze({
  kinds: Object.freeze(['rent', 'buy']),
  totalAdjustmentCapBps: 1500,
  pointsNature: 'internal_app_points_only',
  settlement: 'disabled',
  payable: false,
  entitlementGranted: false,
  ownershipTransferred: false,
  profitPromise: false,
  /** Buy intent at/above this many rental periods suggests renting first. */
  rentInsteadPeriods: 20,
});

/** Positive integer PFO amount as BigInt, or null when unusable. */
function pfosBigInt(value) {
  const text = String(value ?? '').trim();
  return /^[1-9][0-9]{0,18}$/.test(text) ? BigInt(text) : null;
}

/** 115% ceiling over a reference price, rounded up, as a digit string. */
export function intentCapPfos(referencePricePfos) {
  const reference = pfosBigInt(referencePricePfos);
  if (reference === null) return null;
  return String((reference * 115n + 99n) / 100n);
}

/**
 * Assess a rent/buy intent request against a catalogue listing.
 *
 * @param {{kind?:string, isOwnListing?:boolean,
 *   listing?:{status?:string, pricePfos?:string|null,
 *     referencePricePfos?:string|null, saleEnabled?:boolean,
 *     salePricePfos?:string|null, saleReferencePricePfos?:string|null,
 *     billingPeriod?:string} | null}} input
 */
export function assessIntentRequest(input = {}) {
  const kind = INTENT_REQUEST_POLICY.kinds.includes(input?.kind) ? input.kind : null;
  const listing = input?.listing && typeof input.listing === 'object' ? input.listing : null;
  const base = {
    kind,
    payable: false,
    settlement: INTENT_REQUEST_POLICY.settlement,
    entitlementGranted: false,
    ownershipTransferred: false,
    profitPromise: false,
    pointsNature: INTENT_REQUEST_POLICY.pointsNature,
    totalAdjustmentCapBps: INTENT_REQUEST_POLICY.totalAdjustmentCapBps,
    pricePfos: null,
    referencePricePfos: null,
    capPfos: null,
    withinCap: null,
    rentInstead: { suggested: false, reason: null, rentalPeriodsCovered: null },
  };
  if (!kind || !listing) return { ...base, state: 'blocked_unavailable' };
  if (input.isOwnListing === true) return { ...base, state: 'blocked_own_listing' };
  if (listing.status !== 'published') return { ...base, state: 'blocked_unavailable' };

  const price = pfosBigInt(kind === 'buy' ? listing.salePricePfos : listing.pricePfos);
  const reference = pfosBigInt(
    kind === 'buy' ? listing.saleReferencePricePfos : listing.referencePricePfos,
  );
  if (kind === 'buy' && listing.saleEnabled !== true) {
    return { ...base, state: 'blocked_sale_not_enabled' };
  }
  if (price === null) return { ...base, state: 'blocked_no_price' };

  const cap = reference === null ? null : (reference * 115n + 99n) / 100n;
  const withinCap = cap === null ? null : price <= cap;
  const assessed = {
    ...base,
    pricePfos: String(price),
    referencePricePfos: reference === null ? null : String(reference),
    capPfos: cap === null ? null : String(cap),
    withinCap,
  };
  if (withinCap === false) return { ...assessed, state: 'blocked_over_cap' };

  if (kind === 'buy') {
    const rentPrice = pfosBigInt(listing.pricePfos);
    if (rentPrice !== null && rentPrice > 0n) {
      const periods = price / rentPrice;
      if (periods >= BigInt(INTENT_REQUEST_POLICY.rentInsteadPeriods)) {
        assessed.rentInstead = {
          suggested: true,
          reason: 'buy_price_covers_many_rental_periods',
          rentalPeriodsCovered: Number(periods > 100000n ? 100000n : periods),
        };
      }
    }
  }
  return { ...assessed, state: 'ready_intent' };
}

/**
 * Plan an owner action on their own listing within the current schema:
 * `withdraw`/`private` retire it from the catalogue, `rent` publishes with
 * sale intent off, `sale` publishes with sale intent on (only with the
 * creator-rights permanent-transfer consent already granted). No action
 * settles anything, charges anyone or transfers ownership.
 *
 * @param {{listing?:{status?:string, saleEnabled?:boolean,
 *     pricePfos?:string|null, salePricePfos?:string|null} | null,
 *   action?:string, hasPermanentTransferConsent?:boolean}} input
 */
export function planOwnerListingAction(input = {}) {
  const listing = input?.listing && typeof input.listing === 'object' ? input.listing : null;
  const action = input?.action;
  const base = {
    action: typeof action === 'string' ? action : null,
    payable: false,
    settlement: INTENT_REQUEST_POLICY.settlement,
    pointsNature: INTENT_REQUEST_POLICY.pointsNature,
    currentIntent: classifyListingIntent(listing),
    effect: null,
  };
  if (!listing) return { ...base, allowed: false, reason: 'listing_not_found' };
  if (action === 'withdraw' || action === 'private') {
    if (listing.status === 'retired') {
      return { ...base, allowed: false, reason: 'already_withdrawn' };
    }
    return {
      ...base,
      allowed: true,
      reason: null,
      effect: { listingStatus: 'retired', saleEnabled: false, visibleInCatalogue: false },
    };
  }
  if (!isListingIntent(action) || action === 'private') {
    return { ...base, allowed: false, reason: 'unsupported_action' };
  }
  if (listing.status === 'suspended') {
    return { ...base, allowed: false, reason: 'listing_suspended' };
  }
  if (action === 'sale' && input.hasPermanentTransferConsent !== true) {
    return { ...base, allowed: false, reason: 'permanent_transfer_consent_required' };
  }
  return {
    ...base,
    allowed: true,
    reason: null,
    effect: {
      listingStatus: 'published',
      saleEnabled: action === 'sale',
      visibleInCatalogue: true,
    },
  };
}
