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

test('payments: link approval reads the PaymentDTO back before recording the intent', () => {
  const approve = read('app/api/pi/services/link-inspection/approve/route.ts');
  const approvePost = approve.indexOf("'/approve'");
  const readBack = approve.indexOf('payment = await readPiPayment(paymentId, config);', approvePost);
  const record = approve.indexOf('recordPiServicePaymentIntent({');
  assert.ok(approvePost > 0 && readBack > approvePost, 'read-back follows the approve POST');
  assert.ok(record > readBack, 'intent is recorded only from the read-back DTO');
  // Retry safety: an already-approved payment skips the approve POST, the
  // read-back identifier must match, and the recorded intent reports
  // idempotency instead of creating a second entitlement.
  assert.match(approve, /if \(payment\.status\?\.developer_approved !== true\) \{\n      await piPlatformRequest\(/);
  assert.match(approve, /The Pi approval read-back returned a different payment identifier\./);
  assert.match(approve, /developer_completed === true\) \{\n      throw new PiPaymentError\('Pi did not confirm the approved, incomplete link-inspection payment on read-back\.'/);
  assert.match(approve, /idempotent: intent\.idempotent === true/);
  // The subscription route keeps the same read-back contract.
  const subscription = read('app/api/pi/subscriptions/approve/route.ts');
  assert.match(subscription, /payment = await readPiPayment\(paymentId, config\);/);
});

test('privacy: payments statement matches the live Premium pass', () => {
  const privacy = read('lib/privacy-i18n.ts');
  assert.match(privacy, /0\.0001 Pi for 30 days, manually renewed/);
  assert.doesNotMatch(privacy, /paid entitlement activation, and x402 settlement are disabled\. Subscription and marketplace screens are previews only/);
});
