import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('profile portal is registered, routed and included in account navigation', async () => {
  const navigation = await read('../components/GatewayNavigation.tsx');
  const route = await read('../app/portals/[portal]/page.tsx');
  const registry = await read('../lib/portal-i18n.ts');
  assert.ok(navigation.includes("id: 'profile', href: '/portals/profile'"));
  assert.ok(navigation.includes("id: 'account'"));
  assert.ok(route.includes("case 'profile':"));
  assert.ok(route.includes('<PiProfileOverview locale={locale} />'));
  assert.ok(registry.includes("'profile': {"));
  for (const locale of ['en', 'ar', 'fr', 'id', 'vi']) {
    assert.ok(registry.includes(locale + ': { title:'));
  }
});

test('Premium badge requires a server-authenticated active monthly-30d entitlement and a future expiry', async () => {
  const profile = await read('../components/PiProfileOverview.tsx');
  assert.ok(profile.includes("fetch('/api/pi/subscriptions/status'"));
  assert.ok(profile.includes("credentials: 'same-origin'"));
  assert.ok(profile.includes("cache: 'no-store'"));
  assert.ok(profile.includes('payload.authenticated === true'));
  assert.ok(profile.includes('payload.active === true'));
  assert.ok(profile.includes("payload.planKey === 'monthly-30d'"));
  assert.ok(profile.includes('expiryTimestamp > Date.now()'));
  assert.ok(!profile.includes('localStorage'));
  assert.ok(!profile.includes('sessionStorage'));
});

test('profile uses the canonical app-wide Pi session and does not render a private Pi UID', async () => {
  const profile = await read('../components/PiProfileOverview.tsx');
  assert.ok(profile.includes('usePiSession()'));
  assert.ok(profile.includes('user?.username'));
  assert.ok(!profile.includes('user.uid'));
  assert.ok(!profile.includes('identity.uid'));
  assert.ok(profile.includes('Pi identity verified by the platform'));
  assert.ok(profile.includes('تم التحقق من هوية Pi عبر المنصة'));
});

test('reputation is never fabricated before verified community contribution events exist', async () => {
  const profile = await read('../components/PiProfileOverview.tsx');
  assert.ok(profile.includes('Not issued yet'));
  assert.ok(profile.includes('لم تُحتسب بعد'));
  assert.ok(profile.includes('verified community events'));
  assert.ok(profile.includes('أحداث مجتمع موثقة'));
  assert.ok(!/\b(?:score|points)\s*[:=]\s*\d+/i.test(profile));
});

test('profile links to the existing wallet and referral services without writing to their ledgers', async () => {
  const profile = await read('../components/PiProfileOverview.tsx');
  assert.ok(profile.includes('href="/portals/wallet"'));
  assert.ok(profile.includes('href="/portals/referral-rewards"'));
  for (const forbidden of ['payment_approve', 'payment_complete', 'grantMonthlySubscription', 'pi_economy_ledger']) {
    assert.ok(!profile.includes(forbidden));
  }
});
