const PFOS_PER_FPO = 10_000n;
const BPS_DENOMINATOR = 10_000n;
const TREASURY_BUCKETS = ['ops_subsidy_pool','locked_liquidity_vault','community_rewards_pool','development_treasury_pool'];

function assertNonNegativeInteger(value, name) {
  if (typeof value !== 'bigint' || value < 0n) throw new RangeError(name + ' must be a non-negative bigint');
}
function splitFourEqual(amount) {
  assertNonNegativeInteger(amount, 'amount');
  const base = amount / 4n, remainder = amount % 4n;
  return {
    ops_subsidy_pool: base + (remainder > 0n ? 1n : 0n),
    locked_liquidity_vault: base + (remainder > 1n ? 1n : 0n),
    community_rewards_pool: base + (remainder > 2n ? 1n : 0n),
    development_treasury_pool: base,
  };
}
export function calculateMicroActionQuote(action, costPfos) {
  if (typeof action !== 'string' || !action.trim() || action.length > 80) throw new RangeError('action must be 1-80 characters');
  assertNonNegativeInteger(costPfos, 'costPfos');
  return { action, costPfos, piEquivalentStroops: costPfos / 10n, treasury: splitFourEqual(costPfos) };
}
export function calculateRentalSettlement(rentalPriceFpo, creatorShareBps) {
  assertNonNegativeInteger(rentalPriceFpo, 'rentalPriceFpo');
  if (typeof creatorShareBps !== 'bigint' || creatorShareBps < 0n || creatorShareBps > BPS_DENOMINATOR) throw new RangeError('creatorShareBps must be between 0 and 10000');
  const totalPfosCharged = rentalPriceFpo * PFOS_PER_FPO;
  const creatorFpoEntitlement = rentalPriceFpo * creatorShareBps / BPS_DENOMINATOR;
  const platformFeeFpo = rentalPriceFpo - creatorFpoEntitlement;
  const platformFeePfos = totalPfosCharged - creatorFpoEntitlement * PFOS_PER_FPO;
  return { rentalPriceFpo, totalPfosCharged, pfosBurned: totalPfosCharged, creatorShareBps, creatorFpoEntitlement, platformFeeFpo, treasury: splitFourEqual(platformFeePfos), fpoBurned: 0n };
}
export function formatIntegerUnits(value, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) throw new RangeError('decimals must be 0-18');
  const sign = value < 0n ? '-' : '', absolute = value < 0n ? -value : value, scale = 10n ** BigInt(decimals);
  const whole = absolute / scale, fraction = (absolute % scale).toString().padStart(decimals,'0').replace(/0+$/,'');
  return fraction ? sign + whole + '.' + fraction : sign + whole;
}
export function fpoToPfos(fpo) { assertNonNegativeInteger(fpo,'fpo'); return fpo * PFOS_PER_FPO; }
export function pfosToPiStroops(pfos) { assertNonNegativeInteger(pfos,'pfos'); return pfos / 10n; }
