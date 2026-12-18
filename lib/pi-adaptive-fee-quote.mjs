import { formatStroopsAsPi, parsePiToStroops } from './pi-amounts.mjs';

const MAX_INT64 = 9223372036854775807n;
const DEFAULT_EFFORT_UNITS = 1;
const MAX_EFFORT_UNITS = 10000;
const VALUE_RATE_NUMERATOR = 10n; // 10 bps = 0.1%
const RATE_DENOMINATOR = 10000n;
const EFFORT_FEE_STROOPS = 5n; // 0.0000005 Pi per effort unit
const MINIMUM_FEE_STROOPS = 1n;

function normalizeEffortUnits(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_EFFORT_UNITS;
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^(0|[1-9]\d{0,4})$/.test(raw)) return null;
  const units = Number(raw);
  return Number.isSafeInteger(units) && units >= 0 && units <= MAX_EFFORT_UNITS ? units : null;
}

export function calculateAdaptiveFeeQuote(amountPi, effortUnitsInput = DEFAULT_EFFORT_UNITS) {
  const amountStroops = parsePiToStroops(amountPi);
  const effortUnits = normalizeEffortUnits(effortUnitsInput);
  if (amountStroops === null || BigInt(amountStroops) <= 0n || effortUnits === null) return null;
  const amount = BigInt(amountStroops);
  const valueFee = (amount * VALUE_RATE_NUMERATOR + RATE_DENOMINATOR - 1n) / RATE_DENOMINATOR;
  const effortFee = BigInt(effortUnits) * EFFORT_FEE_STROOPS;
  const computedFee = valueFee + effortFee;
  const adaptiveFee = computedFee > MINIMUM_FEE_STROOPS ? computedFee : MINIMUM_FEE_STROOPS;
  const total = amount + adaptiveFee;
  if (adaptiveFee > MAX_INT64 || total > MAX_INT64) return null;
  return {
    status: 'advisory',
    policyVersion: 'adaptive-fee-draft-1',
    baseAmountStroops: amount.toString(),
    baseAmountPi: formatStroopsAsPi(amount.toString()),
    adaptiveFeeStroops: adaptiveFee.toString(),
    adaptiveFeePi: formatStroopsAsPi(adaptiveFee.toString()),
    totalPayableStroops: total.toString(),
    totalPayablePi: formatStroopsAsPi(total.toString()),
    effortUnits,
    effortFeeStroops: effortFee.toString(),
    valueRateBps: 10,
    minimumFeeStroops: MINIMUM_FEE_STROOPS.toString(),
    networkFeeIncluded: false,
    quoteOnly: true,
    payable: false,
    chargeable: false,
    effortSource: 'client_estimate_untrusted',
    note: 'Advisory service-fee estimate only. Effort is untrusted client input, network fees are separate, and this quote cannot authorize or execute a payment.',
  };
}

export const ADAPTIVE_FEE_POLICY = Object.freeze({
  version: 'adaptive-fee-draft-1',
  valueRateBps: 10,
  effortFeeStroops: '5',
  minimumFeeStroops: '1',
  defaultEffortUnits: DEFAULT_EFFORT_UNITS,
  maximumEffortUnits: MAX_EFFORT_UNITS,
  chargeable: false,
});
