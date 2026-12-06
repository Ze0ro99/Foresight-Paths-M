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
  assert.match(panel, /copy\.readinessClosed/);
});

test('payment flow still uses Pi SDK callbacks, server verification, and retry-safe error handling', () => {
  assert.match(panel, /window\.Pi\.authenticate\(includePaymentsScope \? \['username', 'payments'\] : \['username'\]/);
  assert.match(panel, /onReadyForServerApproval/);
  assert.match(panel, /onReadyForServerCompletion/);
  assert.match(panel, /\/api\/pi\/subscriptions\/approve/);
  assert.match(panel, /\/api\/pi\/subscriptions\/complete/);
  assert.match(panel, /\/api\/pi\/subscriptions\/status/);
  assert.match(panel, /setError\(copy\.paymentFailed\)/);
  assert.match(panel, /setError\(copy\.completionFailed\)/);
  assert.match(panel, /finish\(\(\) => reject\(new Error\(copy\.paymentCancelled\)\)\)/);
});
