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

/**
 * Intent-request lifecycle (phase 24c): visibility for both sides.
 *
 * A recorded intent used to be fire-and-forget: the requester lost sight of
 * it on reload and the listing owner never saw it at all, so "waiting" had
 * no meaning. Stored statuses are now `intent_only` (waiting),
 * `acknowledged` and `declined` (owner response) and `withdrawn`
 * (requester). A waiting request older than the window below reads as
 * `expired` — derived at read time, no cron, no silent deletion. Every
 * state stays intent-only: acknowledgement is NOT an agreement, rental,
 * sale, reservation or entitlement, nothing becomes payable, and PFO/PFOs
 * remain internal points with no exchange rate.
 */
export const INTENT_REQUEST_WAITING_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

const INTENT_STATE_COPY = Object.freeze({
  waiting: Object.freeze({
    terminal: false,
    label: Object.freeze({ ar: 'بانتظار ردّ المالك', en: 'Waiting for the owner' }),
    meaning: Object.freeze({
      ar: 'نية مسجّلة فقط: لا دفع ولا حجز ولا اتفاق بعد.',
      en: 'Recorded intent only: no payment, reservation or agreement yet.',
    }),
  }),
  acknowledged: Object.freeze({
    terminal: true,
    label: Object.freeze({ ar: 'أقرّ المالك بالاطّلاع', en: 'Owner acknowledged' }),
    meaning: Object.freeze({
      ar: 'الإقرار اطلاع فقط، وليس بيعاً أو إيجاراً أو حجزاً؛ التسوية معطّلة ولا شيء قابل للدفع.',
      en: 'Acknowledgement only — not a sale, rental or reservation; settlement is disabled and nothing is payable.',
    }),
  }),
  declined: Object.freeze({
    terminal: true,
    label: Object.freeze({ ar: 'رفض المالك الطلب', en: 'Owner declined' }),
    meaning: Object.freeze({
      ar: 'أُغلق هذا الطلب دون أي دفع أو التزام على أي طرف.',
      en: 'This request is closed with no payment or obligation for either side.',
    }),
  }),
  withdrawn: Object.freeze({
    terminal: true,
    label: Object.freeze({ ar: 'سحبتَ الطلب', en: 'Withdrawn by requester' }),
    meaning: Object.freeze({
      ar: 'أُغلق هذا الطلب دون أي دفع أو التزام على أي طرف.',
      en: 'This request is closed with no payment or obligation for either side.',
    }),
  }),
  expired: Object.freeze({
    terminal: true,
    label: Object.freeze({ ar: 'انتهت مدة الانتظار', en: 'Waiting period ended' }),
    meaning: Object.freeze({
      ar: 'مرّت 14 يوماً دون ردّ، فاعتُبر الطلب منتهياً. يمكنك تسجيل نية جديدة إن بقي العرض منشوراً.',
      en: 'Fourteen days passed without a response, so this request counts as ended. You may record a fresh intent if the listing is still published.',
    }),
  }),
  unknown: Object.freeze({
    terminal: true,
    label: Object.freeze({ ar: 'حالة غير معروفة', en: 'Unknown state' }),
    meaning: Object.freeze({
      ar: 'لا يمكن تأكيد حالة هذا الطلب؛ لا دفع ولا التزام مترتب عليه.',
      en: 'This request state cannot be confirmed; no payment or obligation follows from it.',
    }),
  }),
});

/**
 * Describe an intent request's current state for owner/requester display.
 * @param {{status?:string, createdAt?:string|number, now?:number}} input
 */
export function describeIntentRequestState(input = {}) {
  const status = typeof input?.status === 'string' ? input.status : null;
  const createdMs = typeof input?.createdAt === 'number'
    ? input.createdAt
    : Date.parse(String(input?.createdAt ?? ''));
  const nowMs = typeof input?.now === 'number' && Number.isFinite(input.now) ? input.now : Date.now();
  let state = 'unknown';
  if (status === 'acknowledged' || status === 'declined' || status === 'withdrawn') {
    state = status;
  } else if (status === 'intent_only') {
    // A future/unparseable timestamp never reads as expired or fresh proof;
    // it stays waiting so neither side is misled into acting on bad data.
    state = Number.isFinite(createdMs) && nowMs - createdMs > INTENT_REQUEST_WAITING_WINDOW_MS
      ? 'expired'
      : 'waiting';
  }
  const copy = INTENT_STATE_COPY[state];
  const expiresAt = state === 'waiting' && Number.isFinite(createdMs)
    ? new Date(createdMs + INTENT_REQUEST_WAITING_WINDOW_MS).toISOString()
    : null;
  return {
    state,
    storedStatus: status,
    terminal: copy.terminal,
    label: copy.label,
    meaning: copy.meaning,
    expiresAt,
    payable: false,
    settlement: INTENT_REQUEST_POLICY.settlement,
    entitlementGranted: false,
    ownershipTransferred: false,
    profitPromise: false,
    pointsNature: INTENT_REQUEST_POLICY.pointsNature,
  };
}

/**
 * Plan a lifecycle transition. Only a waiting (unexpired) request can move:
 * the owner may `acknowledge` or `decline`, the requester may `withdraw`.
 * Terminal states are immutable; no transition settles, charges, reserves
 * or transfers anything.
 *
 * @param {{status?:string, createdAt?:string|number, now?:number,
 *   actor?:string, action?:string}} input
 */
export function planIntentRequestTransition(input = {}) {
  const described = describeIntentRequestState(input);
  const actor = typeof input?.actor === 'string' ? input.actor : null;
  const action = typeof input?.action === 'string' ? input.action : null;
  const base = {
    actor,
    action,
    fromState: described.state,
    nextStatus: null,
    payable: false,
    settlement: INTENT_REQUEST_POLICY.settlement,
    entitlementGranted: false,
    ownershipTransferred: false,
    pointsNature: INTENT_REQUEST_POLICY.pointsNature,
  };
  const allowed = { owner: ['acknowledge', 'decline'], requester: ['withdraw'] };
  if (!allowed[actor]?.includes(action)) {
    return { ...base, allowed: false, reason: 'unsupported_transition' };
  }
  if (described.state === 'expired') {
    return { ...base, allowed: false, reason: 'waiting_period_ended' };
  }
  if (described.state !== 'waiting') {
    return { ...base, allowed: false, reason: 'already_closed' };
  }
  const nextStatus = action === 'acknowledge'
    ? 'acknowledged'
    : action === 'decline'
      ? 'declined'
      : 'withdrawn';
  return { ...base, allowed: true, reason: null, nextStatus };
}

/**
 * Phase 27c: duplicate guard, display order and honest summary.
 *
 * A requester may hold at most one *waiting* intent per listing+kind:
 * a second click, a reload, or another device must not stack duplicate
 * requests in the owner's inbox. Closed (acknowledged/declined/
 * withdrawn) or expired requests never block a fresh intent. Waiting
 * requests sort first, oldest first, so the ones nearest their 14-day
 * expiry are acted on before newer or already-closed rows bury them.
 * The summary is an in-app count only — not a push notification, and
 * acknowledgement still is not an agreement, rental, sale or reservation.
 */
export function findActiveIntentRequest(requests, input = {}) {
  const listingId = typeof input?.listingId === 'string' ? input.listingId : null;
  const kind = INTENT_REQUEST_POLICY.kinds.includes(input?.kind) ? input.kind : null;
  if (!listingId || !kind || !Array.isArray(requests)) return null;
  for (const request of requests) {
    if (!request || request.listingId !== listingId || request.kind !== kind) continue;
    const described = describeIntentRequestState({
      status: request.status, createdAt: request.createdAt, now: input.now,
    });
    if (described.state === 'waiting') return request;
  }
  return null;
}

export function sortIntentRequestsForDisplay(requests, now) {
  if (!Array.isArray(requests)) return [];
  const decorated = requests.map((request, index) => {
    const described = describeIntentRequestState({
      status: request?.status, createdAt: request?.createdAt, now,
    });
    const createdMs = Date.parse(String(request?.createdAt ?? ''));
    return { request, index, state: described.state, createdMs: Number.isFinite(createdMs) ? createdMs : null };
  });
  decorated.sort((a, b) => {
    const aWaiting = a.state === 'waiting' ? 0 : 1;
    const bWaiting = b.state === 'waiting' ? 0 : 1;
    if (aWaiting !== bWaiting) return aWaiting - bWaiting;
    if (a.createdMs !== null && b.createdMs !== null && a.createdMs !== b.createdMs) {
      // Waiting: oldest (nearest expiry) first. Closed: newest first.
      return aWaiting === 0 ? a.createdMs - b.createdMs : b.createdMs - a.createdMs;
    }
    if (a.createdMs === null && b.createdMs !== null) return 1;
    if (a.createdMs !== null && b.createdMs === null) return -1;
    return a.index - b.index;
  });
  return decorated.map((entry) => entry.request);
}

export const INTENT_REQUEST_EXPIRING_SOON_MS = 48 * 60 * 60 * 1000;

export function summarizeIntentRequests(requests, now) {
  const summary = {
    total: 0, waiting: 0, acknowledged: 0, declined: 0,
    withdrawn: 0, expired: 0, unknown: 0, expiringSoon: 0,
    payable: false, settlement: INTENT_REQUEST_POLICY.settlement,
  };
  if (!Array.isArray(requests)) return summary;
  const nowMs = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  for (const request of requests) {
    if (!request || typeof request !== 'object') continue;
    const described = describeIntentRequestState({
      status: request.status, createdAt: request.createdAt, now: nowMs,
    });
    summary.total += 1;
    summary[described.state] += 1;
    if (described.state === 'waiting' && described.expiresAt) {
      const remaining = Date.parse(described.expiresAt) - nowMs;
      if (remaining >= 0 && remaining <= INTENT_REQUEST_EXPIRING_SOON_MS) summary.expiringSoon += 1;
    }
  }
  return summary;
}
