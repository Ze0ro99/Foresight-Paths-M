const MAX_INT64 = 9223372036854775807n;
const PFO_PER_FPO = 10000n;
const FPO_PER_PI = 10000n;
const PFO_PER_PI = 100000000n;
const STROOPS_PER_PI = 10000000n;
const FPO_SCALE = 10000000000n;
const FPO_BURN_BPS = 0;
const DEFAULT_CREATOR_SHARE_BPS = 7000;

export function parsePfos(value, { allowZero = false } = {}) {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(value)) return null;
  try {
    const amount = BigInt(value);
    if (amount > MAX_INT64 || (!allowZero && amount === 0n)) return null;
    return amount.toString();
  } catch {
    return null;
  }
}

export function parseFpoToPfos(value, { allowZero = false } = {}) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(0|[1-9][0-9]{0,17})(?:\.([0-9]{1,4}))?$/);
  if (!match) return null;
  try {
    const whole = BigInt(match[1]);
    const fraction = BigInt((match[2] || '').padEnd(4, '0') || '0');
    const amount = whole * PFO_PER_FPO + fraction;
    if (amount > MAX_INT64 || (!allowZero && amount === 0n)) return null;
    return amount.toString();
  } catch {
    return null;
  }
}

export function formatPfosAsFpo(value) {
  const parsed = parsePfos(value, { allowZero: true });
  if (parsed === null) return null;
  const amount = BigInt(parsed);
  const whole = amount / PFO_PER_FPO;
  const remainder = amount % PFO_PER_FPO;
  if (remainder === 0n) return whole.toString();
  return whole.toString() + '.' + remainder.toString().padStart(4, '0').replace(/0+$/, '');
}

export function formatPfos(value) {
  const parsed = parsePfos(value, { allowZero: true });
  return parsed === null ? null : parsed;
}

export function piToPfos(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(0|[1-9][0-9]{0,17})(?:\.([0-9]{1,7}))?$/);
  if (!match) return null;
  try {
    const whole = BigInt(match[1]);
    const fraction = BigInt((match[2] || '').padEnd(7, '0') || '0');
    const stroops = whole * STROOPS_PER_PI + fraction;
    const amount = stroops * (PFO_PER_PI / STROOPS_PER_PI);
    return amount <= MAX_INT64 ? amount.toString() : null;
  } catch {
    return null;
  }
}

export function fpoToScaled10(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(0|[1-9][0-9]{0,17})(?:\.([0-9]{1,10}))?$/);
  if (!match) return null;
  try {
    const whole = BigInt(match[1]);
    const fraction = BigInt((match[2] || '').padEnd(10, '0') || '0');
    return (whole * FPO_SCALE + fraction).toString();
  } catch {
    return null;
  }
}

export function formatScaledFpo(value) {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value)) return null;
  const amount = BigInt(value);
  const whole = amount / FPO_SCALE;
  const fraction = amount % FPO_SCALE;
  if (fraction === 0n) return whole.toString();
  return whole.toString() + '.' + fraction.toString().padStart(10, '0').replace(/0+$/, '');
}

export function calculateRentalAllocation(pricePfos, creatorShareBps = DEFAULT_CREATOR_SHARE_BPS) {
  const price = parsePfos(String(pricePfos));
  if (price === null || !Number.isInteger(creatorShareBps) ||
      creatorShareBps < 0 || creatorShareBps > 10000) return null;
  const amount = BigInt(price);
  const share = BigInt(creatorShareBps);
  const creatorScaled = amount * share * 100n;
  const platformScaled = amount * (10000n - share) * 100n;
  const bucketScaled = platformScaled / 4n;
  return {
    pricePfos: price,
    creatorShareBps,
    creatorFpoScaled10: creatorScaled.toString(),
    platformFeeFpoScaled10: platformScaled.toString(),
    treasuryBucketEachFpoScaled10: bucketScaled.toString(),
    totalPfosBurned: price,
    totalFpoBurned: '0',
  };
}

export function calculateUtilityAllocation(costPfos) {
  const amountText = parsePfos(String(costPfos));
  if (amountText === null) return null;
  const amount = BigInt(amountText);
  const bucket = amount * 250000n;
  return {
    costPfos: amountText,
    treasuryBucketEachFpoScaled10: bucket.toString(),
    totalPfosBurned: amountText,
    totalFpoBurned: '0',
  };
}

export function calculateClaimableMainnetFpo(rentalEarningsFpo, approvedPrizesFpo) {
  const a = fpoToScaled10(rentalEarningsFpo);
  const b = fpoToScaled10(approvedPrizesFpo);
  if (a === null || b === null) return null;
  return formatScaledFpo((BigInt(a) + BigInt(b)).toString());
}

export const PI_MICRO_ECONOMY = Object.freeze({
  stroopsPerPi: STROOPS_PER_PI.toString(),
  fpoPerPi: FPO_PER_PI.toString(),
  pfosPerFpo: PFO_PER_FPO.toString(),
  pfosPerPi: PFO_PER_PI.toString(),
  fpoBurnBps: FPO_BURN_BPS,
  defaultCreatorShareBps: DEFAULT_CREATOR_SHARE_BPS,
});
