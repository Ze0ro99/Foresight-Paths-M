import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Mainnet network-fee endpoint emits a short-lived quote and never performs payment side effects', () => {
  const route = read('../app/api/fees/quote/route.ts');
  const fees = read('../lib/pi-horizon-fees.mjs');
  assert.match(route, /fetchMainnetHorizonFeeStats/);
  assert.match(route, /createNetworkFeeQuoteFreshness/);
  assert.match(route, /quoteFreshness/);
  assert.match(route, /Cache-Control.*no-store/);
  assert.match(fees, /MAINNET_FEE_STATS_REVALIDATE_SECONDS = 10/);
  assert.match(fees, /NETWORK_FEE_QUOTE_VALIDITY_SECONDS = 20/);
  assert.match(fees, /p95/);
  assert.doesNotMatch(route, /Pi\.createPayment|\/payments\/.*\/approve|\/payments\/.*\/complete/);
});

test('Link Sentinel refreshes after Pi authentication and immediately before new wallet checkout', () => {
  const panel = read('../components/LinkScannerPanel.tsx');
  assert.match(panel, /FEE_QUOTE_REFRESH_INTERVAL_MS = 15_000/);
  assert.match(panel, /document\.addEventListener\('visibilitychange'/);
  assert.match(panel, /refreshNetworkFeeQuote\(\)/);
  const authIndex = panel.indexOf("const auth = await authenticateWithPi(['username', 'payments'])");
  const quoteIndex = panel.indexOf('const currentFeeQuote = await refreshNetworkFeeQuote()', authIndex);
  const paymentIndex = panel.indexOf('window.Pi!.createPayment', quoteIndex);
  assert.ok(authIndex >= 0 && quoteIndex > authIndex && paymentIndex > quoteIndex);
  assert.match(panel, /amount: LINK_INSPECTION_AMOUNT_PI/);
  const viabilityGuard = panel.indexOf('if (currentFeeQuote.paymentViable === false)');
  const paymentStart = panel.indexOf('window.Pi!.createPayment', quoteIndex);
  assert.ok(viabilityGuard > quoteIndex && paymentStart > viabilityGuard,
    'a non-viable Horizon fee quote must block new checkout before Pi Wallet opens');
  assert.match(panel, /throw new Error\(copy\.networkFeeWarning\)/);
  assert.doesNotMatch(panel, /amount:\s*feeQuote\.(?:totalUserOutlayPi|networkFeePi)/);
});

test('Premium refreshes the advisory network-fee estimate but keeps the one-off plan amount separate', () => {
  const panel = read('../components/PiMonthlySubscriptionPanel.tsx');
  assert.match(panel, /NETWORK_FEE_REFRESH_INTERVAL_MS = 15_000/);
  assert.match(panel, /loadNetworkFeeQuote\(\)/);
  assert.match(panel, /const latestNetworkFeeQuote = await loadNetworkFeeQuote\(\)/);
  assert.match(panel, /amount: PLAN_AMOUNT/);
  assert.doesNotMatch(panel, /amount:\s*networkFeeQuote\.(?:totalUserOutlayPi|estimatePi)/);
});

test('adaptive service-fee estimator remains an estimate and does not silently change fixed service prices', () => {
  const adaptive = read('../lib/pi-adaptive-fee-quote.mjs');
  const panel = read('../components/payments/AdaptiveFeeQuotePanel.tsx');
  assert.match(adaptive, /quoteOnly: true/);
  assert.match(adaptive, /payable: false/);
  assert.match(adaptive, /chargeable: false/);
  assert.match(adaptive, /effortSource: 'client_estimate_untrusted'/);
  assert.match(panel, /setTimeout\(\(\) =>/);
  assert.match(panel, /300/);
});
