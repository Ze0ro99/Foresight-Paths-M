/**
 * Agent / smart-contract rental economy: transparent fee arithmetic and a
 * "rent the existing one instead of copying it" suggestion.
 *
 * Honesty boundary (Pi Next team guidance): PFO/PFOs are internal in-app
 * points for consuming services inside this app only. They are not Pi, not
 * an alternative currency or payment crypto, have no fixed exchange rate,
 * and cannot be transferred or withdrawn. Every quote here is advisory:
 * `payable` is always false, settlement stays disabled, and nothing in this
 * module creates a charge, entitlement, payout promise, or payment intent.
 */
import { calculateMarketplaceReferencePrice } from './marketplace-reference-pricing.mjs';
import {
  MIN_DIFFERENTIATION_CHARS,
  assessListingOriginality,
  listingSimilarity,
} from './agent-ip-guard.mjs';
import { describeListingIntent } from './listing-intent.mjs';

export const RENTAL_ECONOMY_POLICY = Object.freeze({
  /** Demand premium + seller markup together never exceed +15% over cost. */
  totalAdjustmentCapBps: 1500,
  /** Similarity at/above which renting the existing listing is recommended. */
  rentInsteadThreshold: 0.6,
  /** Similarity at/above which an existing listing is surfaced as an option. */
  considerRentingThreshold: 0.35,
  pointsNature: 'internal_app_points_only',
  settlement: 'disabled',
});

function requireInt(name, value, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer from ${min} to ${max}.`);
  }
  return value;
}

/**
 * Bot/agent fee quote driven by effort and frequency.
 *
 * Per-run reference comes from the stored marketplace policy (effort units,
 * demand premium per unique renter, seller markup), with the combined
 * adjustment capped at +15% over the estimated cost basis. Frequency simply
 * multiplies the per-run reference, so heavier and more frequent use costs
 * more points and a creator's internal-points share scales with real use —
 * shown as arithmetic only, never as a promised payout.
 *
 * @param {Object} input
 * @param {number} input.effortUnits effort units per run (1..10000)
 * @param {number} input.runsPerPeriod runs in the rental period (1..100000)
 * @param {number} [input.uniqueRenters=0] distinct renters in the demand window
 * @param {number} [input.sellerMarkupBps=0] requested seller markup in bps
 * @param {number} [input.creatorShareBps=7000] creator share of the fee in bps
 */
export function calculateBotFeeQuote({
  effortUnits,
  runsPerPeriod,
  uniqueRenters = 0,
  sellerMarkupBps = 0,
  creatorShareBps = 7000,
} = {}) {
  requireInt('runsPerPeriod', runsPerPeriod, 1, 100000);
  requireInt('creatorShareBps', creatorShareBps, 0, 10000);
  const perRun = calculateMarketplaceReferencePrice({
    effortUnits,
    uniqueRenters,
    sellerMarkupBps,
  });

  const costBasisPfos = perRun.baseReferencePfos * runsPerPeriod;
  const demandPremiumPfos = Math.ceil(
    (costBasisPfos * perRun.demandPremiumBps) / 10000,
  );
  const totalPfos = perRun.referencePricePfos * runsPerPeriod;
  // Whatever the demand premium does not explain is the seller markup that
  // survived the shared +15% ceiling; never negative, never above the cap.
  const sellerMarkupPfos = Math.max(0, totalPfos - costBasisPfos - demandPremiumPfos);
  const capPfos = Math.ceil(
    (costBasisPfos * (10000 + RENTAL_ECONOMY_POLICY.totalAdjustmentCapBps)) / 10000,
  );
  const creatorSharePfos = Math.floor((totalPfos * creatorShareBps) / 10000);
  const platformSharePfos = totalPfos - creatorSharePfos;

  return {
    effortUnits: perRun.effortUnits,
    runsPerPeriod,
    uniqueRenters: perRun.uniqueRenters,
    costBasisPfos,
    demandPremiumBps: perRun.demandPremiumBps,
    demandPremiumPfos,
    sellerMarkupBps: perRun.sellerMarkupBps,
    sellerMarkupPfos,
    totalAdjustmentBps: perRun.totalAdjustmentBps,
    capPfos,
    perRunPfos: perRun.referencePricePfos,
    totalPfos,
    creatorShareBps,
    creatorSharePfos,
    platformSharePfos,
    payable: false,
    settlement: RENTAL_ECONOMY_POLICY.settlement,
    pointsNature: RENTAL_ECONOMY_POLICY.pointsNature,
    piPrice: null,
    reason: 'indicative_policy_only',
  };
}

/**
 * When someone asks for (or tries to publish) a service that already exists,
 * suggest renting the existing agent/contract instead of duplicating it.
 * Only public listing fields passed in are echoed back.
 *
 * @param {{title?:string, summary?:string, differentiation?:string}} candidate
 * @param {Array<{id?:string,title?:string,summary?:string,pricePfos?:string|null,
 *   billingPeriod?:string,creatorLabel?:string,status?:string}>} existing
 */
export function suggestRentInstead(candidate, existing = []) {
  const text = `${candidate?.title ?? ''} ${candidate?.summary ?? ''}`;
  const originality = assessListingOriginality(candidate, existing);
  const suggestions = (Array.isArray(existing) ? existing : [])
    .map((item) => ({
      id: item?.id ?? null,
      title: typeof item?.title === 'string' ? item.title : '',
      score: listingSimilarity(text, `${item?.title ?? ''} ${item?.summary ?? ''}`),
      pricePfos: item?.pricePfos ?? null,
      billingPeriod: item?.billingPeriod ?? null,
      creatorLabel: item?.creatorLabel ?? null,
    }))
    .filter((item) => item.score >= RENTAL_ECONOMY_POLICY.considerRentingThreshold)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((item) => ({ ...item, similarityPercent: Math.round(item.score * 100) }));

  const topScore = suggestions[0]?.score ?? 0;
  const action = topScore >= RENTAL_ECONOMY_POLICY.rentInsteadThreshold
    ? 'rent_existing'
    : topScore >= RENTAL_ECONOMY_POLICY.considerRentingThreshold
      ? 'consider_renting'
      : 'publish_distinct';

  return {
    action,
    allowedToPublish: originality.allowed,
    verdict: originality.verdict,
    fingerprint: originality.fingerprint,
    suggestions,
    payable: false,
    settlement: RENTAL_ECONOMY_POLICY.settlement,
  };
}

/**
 * One publish-readiness verdict for the create-agent / contract-draft form,
 * so the phone UI can explain — before submit — whether a listing may be
 * published, must stay private, needs a real differentiation, or should
 * rent the existing listing instead of duplicating it. Advisory only:
 * settlement stays disabled and `payable` is always false.
 *
 * @param {{intent?:string, title?:string, summary?:string,
 *   differentiation?:string}} candidate
 * @param {Array<object>} existing published listings to compare against
 */
export function assessPublishReadiness(candidate = {}, existing = []) {
  const described = describeListingIntent(candidate?.intent);
  const title = String(candidate?.title ?? '').trim();
  const summary = String(candidate?.summary ?? '').trim();
  const differentiation = String(candidate?.differentiation ?? '').trim();
  const suggestion = suggestRentInstead(
    { title, summary, differentiation },
    Array.isArray(existing) ? existing : [],
  );
  const topScore = suggestion.suggestions[0]?.score ?? 0;
  const base = {
    intent: described.intent,
    publishable: described.publishable,
    similarityPercent: Math.round(topScore * 100),
    differentiationChars: differentiation.length,
    differentiationNeeded: Math.max(
      0,
      MIN_DIFFERENTIATION_CHARS - differentiation.length,
    ),
    minDifferentiationChars: MIN_DIFFERENTIATION_CHARS,
    rentAction: suggestion.action,
    suggestions: suggestion.suggestions,
    verdict: suggestion.verdict,
    fingerprint: suggestion.fingerprint,
    payable: false,
    settlement: RENTAL_ECONOMY_POLICY.settlement,
    pointsNature: RENTAL_ECONOMY_POLICY.pointsNature,
    profitPromise: false,
  };
  if (!described.publishable) {
    return { ...base, state: 'private', canPublish: false };
  }
  if (title.length < 3 || summary.length < 20) {
    return { ...base, state: 'incomplete', canPublish: false };
  }
  if (suggestion.verdict === 'exact_copy') {
    return { ...base, state: 'blocked_exact_copy', canPublish: false };
  }
  if (!suggestion.allowedToPublish) {
    return { ...base, state: 'needs_differentiation', canPublish: false };
  }
  return { ...base, state: 'ready', canPublish: true };
}
