import { calculateAdaptiveFeeQuote } from './pi-adaptive-fee-quote.mjs';
import {
  createNetworkFeeQuoteFreshness,
  normalizeMainnetHorizonFeeStats,
  NETWORK_FEE_QUOTE_VALIDITY_SECONDS,
} from './pi-horizon-fees.mjs';
import { formatStroopsAsPi } from './pi-amounts.mjs';

const MAX_INT64 = 9_223_372_036_854_775_807n;
const ROUTING_THRESHOLD_BPS = 500n; // 5.00%
const FALLBACK_NETWORK_FEE_STROOPS = 100_000n; // 0.0100000 Pi; estimate only
const BPS_DENOMINATOR = 10_000n;

function ratioBpsCeil(feeStroops, amountStroops) {
  if (amountStroops <= 0n) return null;
  return (feeStroops * BPS_DENOMINATOR + amountStroops - 1n) / amountStroops;
}

function formatRatioPercent(ratioBps) {
  if (ratioBps === null) return null;
  const whole = ratioBps / 100n;
  const fraction = (ratioBps % 100n).toString().padStart(2, '0');
  return whole.toString() + '.' + fraction + '%';
}

/**
 * Exact-stroop advisory engine. It can recommend an existing user-confirmed
 * U2A path or reuse/defer an already-existing internal PFO utility action.
 * It never creates a payment, mutates a balance, reserves funds or settles a batch.
 *
 * @param {{amountPi: string, effortUnits?: number | string, feeStats?: Record<string, unknown> | null, now?: Date}} input
 */
export function createFeeAndRoutingQuote({
  amountPi,
  effortUnits = 1,
  feeStats = null,
  now = new Date(),
} = {}) {
  const serviceQuote = calculateAdaptiveFeeQuote(amountPi, effortUnits);
  if (!serviceQuote) return null;

  const amountStroops = BigInt(serviceQuote.baseAmountStroops);
  const normalizedStats = normalizeMainnetHorizonFeeStats(feeStats);
  const live = normalizedStats !== null;
  const estimatedFeeStroops = live
    ? BigInt(normalizedStats.estimatedFeeStroops)
    : FALLBACK_NETWORK_FEE_STROOPS;
  const ratioBps = ratioBpsCeil(estimatedFeeStroops, amountStroops);
  const withinDirectThreshold = live && ratioBps !== null && ratioBps <= ROUTING_THRESHOLD_BPS;
  const freshness = live
    ? createNetworkFeeQuoteFreshness(now, NETWORK_FEE_QUOTE_VALIDITY_SECONDS)
    : null;

  const combinedOutlayStroops =
    amountStroops + BigInt(serviceQuote.adaptiveFeeStroops) + estimatedFeeStroops;

  return {
    serviceQuote,
    networkFee: {
      status: live ? 'live' : 'fallback',
      source: live ? 'Pi Mainnet Horizon /fee_stats' : 'configured fallback; not a live network quote',
      estimatedFeeStroops: estimatedFeeStroops.toString(),
      estimatedFeePi: formatStroopsAsPi(estimatedFeeStroops.toString()),
      baseFeePi: live ? formatStroopsAsPi(normalizedStats.baseFeeStroops) : null,
      p50FeePi: live && normalizedStats.p50FeeStroops !== null
        ? formatStroopsAsPi(normalizedStats.p50FeeStroops)
        : null,
      p95FeePi: live && normalizedStats.p95FeeStroops !== null
        ? formatStroopsAsPi(normalizedStats.p95FeeStroops)
        : null,
      estimateBasis: live ? normalizedStats.estimateBasis : 'fallback_100000_stroops',
      lastLedger: live ? normalizedStats.lastLedger : null,
      freshness,
      ratioBps: ratioBps.toString(),
      ratioPercent: formatRatioPercent(ratioBps),
      assumedOperationsPerPayment: 1,
      walletFinalQuoteRequired: true,
    },
    routing: {
      status: live ? 'recommended' : 'unavailable',
      mode: live
        ? withinDirectThreshold
          ? 'direct_u2a_candidate'
          : 'existing_internal_utility_or_defer'
        : 'no_live_recommendation',
      recommendation: live
        ? withinDirectThreshold
          ? 'individual_u2a_with_pioneer_confirmation'
          : 'reuse_existing_pfo_utility_credit_or_defer'
        : null,
      reasonCode: live
        ? withinDirectThreshold
          ? 'NETWORK_FEE_AT_OR_BELOW_5_PERCENT'
          : 'NETWORK_FEE_ABOVE_5_PERCENT'
        : 'LIVE_HORIZON_FEE_STATS_UNAVAILABLE',
      thresholdBps: ROUTING_THRESHOLD_BPS.toString(),
      networkFeeRatioBps: ratioBps.toString(),
      networkFeeRatioPercent: formatRatioPercent(ratioBps),
      automaticExecution: false,
      batchSettlementSupported: false,
      piBalanceMutation: false,
    },
    illustrativeOutlay: {
      amountStroops: combinedOutlayStroops <= MAX_INT64 ? combinedOutlayStroops.toString() : null,
      amountPi: combinedOutlayStroops <= MAX_INT64
        ? formatStroopsAsPi(combinedOutlayStroops.toString())
        : null,
      includesDraftServiceFee: true,
      includesEstimatedNetworkFee: true,
      payable: false,
    },
    policy: {
      alphaBps: serviceQuote.valueRateBps,
      betaStroopsPerEffortUnit: '5',
      minimumFeeStroops: '1',
      thresholdBps: ROUTING_THRESHOLD_BPS.toString(),
      executionEnabled: false,
      batchSettlementEnabled: false,
      piWalletBalanceLedgerEnabled: false,
    },
    quoteOnly: true,
    payable: false,
    chargeable: false,
    executionEnabled: false,
    batchSettlementEnabled: false,
  };
}

export const FEE_AND_ROUTING_POLICY = Object.freeze({
  alphaBps: 10,
  betaStroopsPerEffortUnit: '5',
  minimumFeeStroops: '1',
  routingThresholdBps: '500',
  fallbackNetworkFeeStroops: FALLBACK_NETWORK_FEE_STROOPS.toString(),
  fallbackNetworkFeeIsLive: false,
  quoteOnly: true,
  executionEnabled: false,
  batchSettlementEnabled: false,
});
