/**
 * Pre-publish phone preview of an agent / contract listing.
 *
 * The publish form already had intent choice, an originality verdict and a
 * fee calculator, but the creator could not see — before publishing — how
 * the listing will actually read in the catalogue on a phone: which intent
 * badge it carries, what price/intent/period/licence/share rows are shown,
 * and what is missing. This module builds that preview model from the
 * public form fields only.
 *
 * Honesty boundary: a preview is intent/preview only. Settlement and any
 * actual sale stay disabled, `payable` is always false, no profit is
 * promised, and PFO/PFOs are internal in-app points only — not Pi, not an
 * alternative currency, with no exchange rate, transfer or withdrawal.
 * Private fields (mission, agent name, template) are never accepted or
 * echoed here, even if a caller passes them.
 */
import { describeListingIntent } from './listing-intent.mjs';

export const LISTING_PREVIEW_POLICY = Object.freeze({
  totalAdjustmentCapBps: 1500,
  pointsNature: 'internal_app_points_only',
  settlement: 'disabled',
  payable: false,
  profitPromise: false,
  /** Fields that must never appear in a catalogue preview. */
  privateFieldsExcluded: Object.freeze(['mission', 'agentName', 'templateKey']),
});

const BILLING_PERIODS = Object.freeze(['per_run', 'weekly', 'monthly']);
const LICENSES = Object.freeze([
  'rental_access_only',
  'personal_use_rental',
  'commercial_use_rental',
]);
const CATEGORIES = Object.freeze([
  'cybersecurity',
  'global_intelligence',
  'market_research',
  'pi_network',
  'research',
  'other',
]);

function cleanText(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

/** Positive integer PFO amount as a digit string, or null when unusable. */
function cleanPfos(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    return String(value);
  }
  const text = String(value ?? '').trim();
  return /^[1-9][0-9]{0,18}$/.test(text) ? text : null;
}

function priceRow(pricingMode, pricePfos) {
  if (pricingMode === 'seller') {
    const cleaned = cleanPfos(pricePfos);
    return {
      kind: 'seller',
      pricePfos: cleaned,
      // Seller prices are auto-capped at +15% over the reference.
      capBps: LISTING_PREVIEW_POLICY.totalAdjustmentCapBps,
      valid: cleaned !== null,
    };
  }
  // Algorithmic: the reference is computed from effort at publish time,
  // so the preview must not invent a number the catalogue may not show.
  return {
    kind: 'algorithmic_reference',
    pricePfos: null,
    capBps: LISTING_PREVIEW_POLICY.totalAdjustmentCapBps,
    valid: true,
  };
}

/**
 * @param {Object} input public publish-form fields only
 * @param {string} [input.intent] private | rent | sale
 * @param {string} [input.title] public title (max 80, as in the form)
 * @param {string} [input.summary] public summary (max 600)
 * @param {string} [input.differentiation] declared differentiation (max 200)
 * @param {string} [input.category]
 * @param {string} [input.pricingMode] algorithmic | seller
 * @param {string|number} [input.pricePfos] seller rent price, when seller
 * @param {string} [input.salePricingMode] algorithmic | seller
 * @param {string|number} [input.salePricePfos] seller sale-intent price
 * @param {string|number} [input.creatorSharePercent] 0..100
 * @param {string} [input.billingPeriod] per_run | weekly | monthly
 * @param {string} [input.license]
 */
export function buildListingPreview(input = {}) {
  const described = describeListingIntent(input?.intent);
  const title = cleanText(input?.title, 80);
  const summary = cleanText(input?.summary, 600);
  const differentiation = cleanText(input?.differentiation, 200);
  const category = CATEGORIES.includes(input?.category) ? input.category : 'other';
  const billingPeriod = BILLING_PERIODS.includes(input?.billingPeriod)
    ? input.billingPeriod
    : 'per_run';
  const license = LICENSES.includes(input?.license)
    ? input.license
    : 'rental_access_only';
  const shareRaw = Number(input?.creatorSharePercent);
  const creatorSharePercent = Number.isInteger(shareRaw) && shareRaw >= 0 && shareRaw <= 100
    ? shareRaw
    : null;

  const rentPrice = priceRow(input?.pricingMode, input?.pricePfos);
  // A sale intent still publishes the rental row, so the catalogue badge
  // reads rent + sale intent — the preview must match that reality.
  const salePrice = described.saleEnabled
    ? priceRow(input?.salePricingMode, input?.salePricePfos)
    : null;
  const badgeIntent = !described.publishable
    ? 'private'
    : described.saleEnabled
      ? 'rent_and_sale'
      : 'rent';

  const missing = [];
  if (title.length < 3) missing.push('title');
  if (summary.length < 20) missing.push('summary');
  if (!rentPrice.valid) missing.push('pricePfos');
  if (salePrice && !salePrice.valid) missing.push('salePricePfos');
  if (creatorSharePercent === null) missing.push('creatorSharePercent');

  return {
    intent: described.intent,
    badgeIntent,
    visibleInCatalogue: described.publishable,
    title,
    summary,
    differentiation,
    category,
    billingPeriod,
    license,
    creatorSharePercent,
    rentPrice,
    salePrice,
    missing,
    complete: missing.length === 0,
    privateFieldsExcluded: [...LISTING_PREVIEW_POLICY.privateFieldsExcluded],
    payable: false,
    settlement: LISTING_PREVIEW_POLICY.settlement,
    profitPromise: false,
    pointsNature: LISTING_PREVIEW_POLICY.pointsNature,
    totalAdjustmentCapBps: LISTING_PREVIEW_POLICY.totalAdjustmentCapBps,
  };
}
