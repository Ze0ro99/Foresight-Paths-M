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

test('Link Sentinel validates a fresh network-fee quote only at checkout without displaying or polling estimates', () => {
  const panel = read('../components/LinkScannerPanel.tsx');
  const authIndex = panel.indexOf("const auth = await authenticateWithPi(['username', 'payments'])");
  const quoteIndex = panel.indexOf('const currentFeeQuote = await loadNetworkFeeQuote()', authIndex);
  const paymentIndex = panel.indexOf('window.Pi!.createPayment', quoteIndex);
  assert.ok(authIndex >= 0 && quoteIndex > authIndex && paymentIndex > quoteIndex);
  assert.match(panel, /amount: LINK_INSPECTION_AMOUNT_PI/);
  const viabilityGuard = panel.indexOf('if (currentFeeQuote.paymentViable === false)');
  assert.ok(viabilityGuard > quoteIndex && paymentIndex > viabilityGuard,
    'a non-viable Horizon quote must block new checkout before Pi Wallet opens');
  assert.match(panel, /currentFeeQuote\.status !== 'available'/);
  assert.match(panel, /throw new Error\(copy\.networkFeeWarning\)/);
  assert.match(panel, /networkFee\.estimatePi/);
  assert.match(panel, /networkFee\.totalUserOutlayPi/);
  assert.doesNotMatch(panel, /FEE_QUOTE_REFRESH_INTERVAL_MS|refreshNetworkFeeQuote|feeQuote\.networkFeePi|feeQuote\.totalUserOutlayPi|copy\.networkFeeEstimate|copy\.estimatedTotal/);
  assert.doesNotMatch(panel, /document\.addEventListener\('visibilitychange'/);
});
test('Premium checks a fresh network-fee quote internally before checkout without displaying dynamic estimates', () => {
  const panel = read('../components/PiMonthlySubscriptionPanel.tsx');
  assert.match(panel, /const latestNetworkFeeQuote = await loadNetworkFeeQuote\(\)/);
  assert.match(panel, /latestNetworkFeeQuote\.status !== 'available'/);
  assert.match(panel, /latestNetworkFeeQuote\.paymentViable !== true/);
  const quoteIndex = panel.indexOf('const latestNetworkFeeQuote = await loadNetworkFeeQuote()');
  const paymentIndex = panel.indexOf('window.Pi!.createPayment', quoteIndex);
  assert.ok(quoteIndex >= 0 && paymentIndex > quoteIndex, 'fresh quote check must happen before Pi Wallet opens');
  assert.match(panel, /amount: PLAN_AMOUNT/);
  assert.doesNotMatch(panel, /NETWORK_FEE_REFRESH_INTERVAL_MS|setInterval\(.*refreshQuote/);
  assert.doesNotMatch(panel, /networkFeeQuote\.estimatePi|networkFeeQuote\.totalUserOutlayPi|networkFeeQuote\.lastLedger|networkFeeLabel|networkFeeLoading/);
  assert.doesNotMatch(panel, /networkFeeQuote\.status === 'available'.*Pi/);
});

test("the adaptive fee preview is not mounted in the user wallet UI", () => {
  const wallet = read('../components/WalletCenter.tsx');
  assert.doesNotMatch(wallet, /import AdaptiveFeeQuotePanel/);
  assert.doesNotMatch(wallet, /<AdaptiveFeeQuotePanel/);
  const adaptive = read('../lib/pi-adaptive-fee-quote.mjs');
  assert.match(adaptive, /quoteOnly: true/);
  assert.match(adaptive, /payable: false/);
  assert.match(adaptive, /chargeable: false/);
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
