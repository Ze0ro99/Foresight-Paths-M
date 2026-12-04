import {
  BPS_DENOMINATOR,
  PFOS_PER_FPO,
  PFOS_PER_PI,
  STROOPS_PER_PI,
  TREASURY_BUCKETS,
  type TreasuryBucket,
  assertNonNegativeInteger,
} from './constants';

export type MicroActionQuote = {
  action: string;
  costPfos: bigint;
  piEquivalentStroops: bigint;
  treasury: Record<TreasuryBucket, bigint>;
};

export type RentalSettlementQuote = {
  rentalPriceFpo: bigint;
  totalPfosCharged: bigint;
  pfosBurned: bigint;
  creatorShareBps: bigint;
  creatorFpoEntitlement: bigint;
  platformFeeFpo: bigint;
  treasury: Record<TreasuryBucket, bigint>;
  fpoBurned: bigint;
};

/** Allocate integer units across four equal treasury buckets without losing remainders. */
function splitFourEqual(amount: bigint): Record<TreasuryBucket, bigint> {
  assertNonNegativeInteger(amount, 'amount');
  const count = BigInt(TREASURY_BUCKETS.length);
  const base = amount / count;
  const remainder = amount % count;
  const allocation = {} as Record<TreasuryBucket, bigint>;

  TREASURY_BUCKETS.forEach((bucket, index) => {
    allocation[bucket] = base + (BigInt(index) < remainder ? 1n : 0n);
  });

  return allocation;
}

/** Quote only; no payment, balance mutation, token issuance or transfer occurs. */
export function calculateMicroActionQuote(action: string, costPfos: bigint): MicroActionQuote {
  if (typeof action !== 'string' || !action.trim() || action.length > 80) {
    throw new RangeError('action must be 1-80 characters');
  }
  assertNonNegativeInteger(costPfos, 'costPfos');

  return {
    action,
    costPfos,
    // Convert using integer arithmetic. Values below one stroop are rounded down here;
    // the UI displays the exact PFO-to-Pi decimal separately.
    piEquivalentStroops: (costPfos * STROOPS_PER_PI) / PFOS_PER_PI,
    treasury: splitFourEqual(costPfos),
  };
}

/** Simulates internal PFOs consumption and the creator's FPO ledger entitlement only. */
export function calculateRentalSettlement(
  rentalPriceFpo: bigint,
  creatorShareBps: bigint,
): RentalSettlementQuote {
  assertNonNegativeInteger(rentalPriceFpo, 'rentalPriceFpo');
  if (creatorShareBps < 0n || creatorShareBps > BPS_DENOMINATOR) {
    throw new RangeError('creatorShareBps must be between 0 and 10000');
  }

  const totalPfosCharged = rentalPriceFpo * PFOS_PER_FPO;
  const creatorFpoEntitlement = (rentalPriceFpo * creatorShareBps) / BPS_DENOMINATOR;
  const platformFeeFpo = rentalPriceFpo - creatorFpoEntitlement;
  const platformFeePfos = totalPfosCharged - (creatorFpoEntitlement * PFOS_PER_FPO);

  return {
    rentalPriceFpo,
    totalPfosCharged,
    pfosBurned: totalPfosCharged,
    creatorShareBps,
    creatorFpoEntitlement,
    platformFeeFpo,
    treasury: splitFourEqual(platformFeePfos),
    // FPO is an entitlement unit in this preview; it is not burned or transferred.
    fpoBurned: 0n,
  };
}

export function formatIntegerUnits(value: bigint, decimals: number): string {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new RangeError('decimals must be 0-18');
  }

  const sign = value < 0n ? '-' : '';
  const absolute = value < 0n ? -value : value;
  const scale = 10n ** BigInt(decimals);
  const whole = absolute / scale;
  const fraction = (absolute % scale).toString().padStart(decimals, '0').replace(/0+$/, '');

  return fraction ? `${sign}${whole}.${fraction}` : `${sign}${whole}`;
}

export function fpoToPfos(fpo: bigint): bigint {
  assertNonNegativeInteger(fpo, 'fpo');
  return fpo * PFOS_PER_FPO;
}

export function pfosToPiStroops(pfos: bigint): bigint {
  assertNonNegativeInteger(pfos, 'pfos');
  return (pfos * STROOPS_PER_PI) / PFOS_PER_PI;
}
