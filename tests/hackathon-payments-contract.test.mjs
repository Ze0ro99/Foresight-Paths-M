import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('payments: recovery is approve-then-complete in both products', () => {
  const premium = read('components/PiMonthlySubscriptionPanel.tsx');
  const approveAt = premium.indexOf("postPayment('/api/pi/subscriptions/approve', { paymentId });\n    await postPayment('/api/pi/subscriptions/complete'");
  assert.ok(approveAt > 0, 'premium recovery approves before completing');
  const link = read('components/LinkScannerPanel.tsx');
  assert.match(link, /link-inspection\/approve', \{ paymentId: interrupted\.identifier \}\)/);
  assert.match(link, /no on-chain transaction yet/);
  assert.match(premium, /AbortSignal\.timeout\(20_000\)/);
  assert.match(link, /AbortSignal\.timeout\(20_000\)/);
});

test('payments: every payment route declares an explicit maxDuration', () => {
  for (const route of [
    'app/api/pi/subscriptions/approve/route.ts',
    'app/api/pi/subscriptions/complete/route.ts',
    'app/api/pi/subscriptions/cancel/route.ts',
    'app/api/pi/subscriptions/status/route.ts',
    'app/api/pi/services/link-inspection/approve/route.ts',
    'app/api/pi/services/link-inspection/complete/route.ts',
    'app/api/pi/services/link-inspection/credits/route.ts',
  ]) assert.match(read(route), /export const maxDuration = 30;/, route);
});

test('privacy: payments statement matches the live Premium pass', () => {
  const privacy = read('lib/privacy-i18n.ts');
  assert.match(privacy, /0\.0001 Pi for 30 days, manually renewed/);
  assert.doesNotMatch(privacy, /paid entitlement activation, and x402 settlement are disabled\. Subscription and marketplace screens are previews only/);
});
