import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const locales = ['en', 'ar', 'fr', 'id', 'vi'];
const source = await readFile(new URL('../lib/portal-widget-i18n.ts', import.meta.url), 'utf8');
const panel = await readFile(new URL('../components/PiMonthlySubscriptionPanel.tsx', import.meta.url), 'utf8');

test('membership controls and release-gate messaging have all supported locale records', () => {
  for (const locale of locales) {
    assert.match(source, new RegExp('^\\s*' + locale + ': \\{', 'm'));
  }
  assert.match(panel, /PORTAL_WIDGET_COPY\[language\]\.membership/);
  assert.match(panel, /state\?\.paymentsReady !== true/);
  for (const locale of locales) {
    const start = source.indexOf('  ' + locale + ': {');
    const nextLocale = locales[locales.indexOf(locale) + 1];
    const end = nextLocale ? source.indexOf('\n  ' + nextLocale + ': {', start) : source.length;
    const block = source.slice(start, end < 0 ? source.length : end);
    assert.match(block, /networkFeeUnavailable:/);
    assert.match(block, /networkFeeWarning:/);
    assert.doesNotMatch(block, /networkFeeLabel:|networkFeeLoading:|networkFeeNote:|networkFeeTotalLabel:/);
  }
  assert.match(panel, /copy\.readinessClosed/);
});

test('checkout keeps dynamic fee estimates hidden and validates viability internally before Pi Wallet opens', () => {
  assert.match(panel, /fetch\('\/api\/fees\/quote'/);
  assert.match(panel, /amountPi: PLAN_AMOUNT_PI/);
  assert.match(panel, /latestNetworkFeeQuote\.paymentViable !== true/);
  assert.doesNotMatch(panel, /networkFeeLabel|networkFeeQuote\.estimatePi|networkFeeQuote\.totalUserOutlayPi/);
  const payment = panel.match(/window\.Pi!\.createPayment\(\{([\s\S]*?)\}, \{/);
  assert.ok(payment, 'Pi SDK createPayment call must remain present');
  assert.match(payment[1], /amount: PLAN_AMOUNT/);
  assert.doesNotMatch(payment[1], /networkFee|fee:/i);
});

test('payment flow still uses Pi SDK callbacks, server verification, and retry-safe error handling', () => {
  assert.match(panel, /authenticateWithPi\(\['username', 'payments'\]\)/);
  assert.match(panel, /usePiSession\(\)/);
  assert.doesNotMatch(panel, /window\.Pi\.authenticate/);
  assert.match(panel, /onReadyForServerApproval/);
  assert.match(panel, /onReadyForServerCompletion/);
  assert.match(panel, /\/api\/pi\/subscriptions\/approve/);
  assert.match(panel, /\/api\/pi\/subscriptions\/complete/);
  assert.match(panel, /\/api\/pi\/subscriptions\/status/);
  assert.match(panel, /setError\(copy\.paymentFailed\)/);
  assert.match(panel, /setError\(copy\.completionFailed\)/);
  assert.match(panel, /onCancel: async \(paymentId: string\)/);
  assert.match(panel, /\/api\/pi\/subscriptions\/cancel/);
  assert.match(panel, /finish\(\(\) => reject\(new Error\(cancellationIssue \?\? copy\.paymentCancelled\)\)\)/);
});
