import { formatStroopsAsPi, parsePiToStroops } from './pi-amounts.mjs';

const MAX_FEE_BPS = 10_000;

export function normalizePlatformFeeBps(value) {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '0';
  if (!/^\d{1,8}$/.test(raw)) return { feeBps: 0, configured: false, rateWasCapped: false };
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return { feeBps: 0, configured: false, rateWasCapped: false };
  return {
    feeBps: Math.min(MAX_FEE_BPS, parsed),
    configured: true,
    rateWasCapped: parsed > MAX_FEE_BPS,
  };
}

export function calculatePlatformFeeQuote(amountPi, feeBpsInput = 0) {
  const amountStroops = parsePiToStroops(amountPi);
  if (amountStroops === null || BigInt(amountStroops) <= 0n) return null;
  const normalized = normalizePlatformFeeBps(feeBpsInput);
  const amount = BigInt(amountStroops);
  const calculatedFee = (amount * BigInt(normalized.feeBps)) / 10_000n;
  const fee = calculatedFee > amount ? amount : calculatedFee;
  const net = amount - fee;
  return {
    amountStroops,
    platformFeeStroops: fee.toString(),
    netAmountStroops: net.toString(),
    amountPi: formatStroopsAsPi(amountStroops),
    platformFeePi: formatStroopsAsPi(fee.toString()),
    netAmountPi: formatStroopsAsPi(net.toString()),
    feeBps: normalized.feeBps,
    feeRatePercent: (normalized.feeBps / 100).toFixed(2),
    configured: normalized.configured,
    rateWasCapped: normalized.rateWasCapped,
    feeNeverExceedsAmount: fee <= amount,
    quoteOnly: true,
  };
}
