import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('profile portal is registered, routed and included in account navigation', async () => {
  const navigation = await read('../components/GatewayNavigation.tsx');
  const route = await read('../app/portals/[portal]/page.tsx');
  const registry = await read('../lib/portal-i18n.ts');
  assert.match(navigation, /id: 'profile', href: '\/portals\/profile'/);
  assert.match(navigation, /id: 'account'/);
  assert.match(route, /case 'profile':\s*content = <PiProfileOverview locale=\{locale\} \/>/);
  assert.match(registry, /'profile':\s*\{/);
  for (const locale of ['en', 'ar', 'fr', 'id', 'vi']) {
    assert.match(registry, new RegExp(locale + ': \\{ title:'));
  }
});

test('Premium badge requires a server-authenticated active monthly-30d entitlement and a future expiry', async () => {
  const profile = await read('../components/PiProfileOverview.tsx');
  assert.match(profile, /fetch\('\\/api\\/pi\\/subscriptions\\/status'/);
  assert.match(profile, /credentials: 'same-origin'/);
  assert.match(profile, /cache: 'no-store'/);
  assert.match(profile, /payload\.authenticated === true/);
  assert.match(profile, /payload\.active === true/);
  assert.match(profile, /payload\.planKey === 'monthly-30d'/);
  assert.match(profile, /expiryTimestamp > Date\.now\(\)/);
  assert.doesNotMatch(profile, /localStorage|sessionStorage|isPremium\s*=/);
});

test('profile uses the canonical app-wide Pi session and does not render a private Pi UID', async () => {
  const profile = await read('../components/PiProfileOverview.tsx');
  assert.match(profile, /usePiSession\(\)/);
  assert.match(profile, /user\?\.username/);
  assert.doesNotMatch(profile, /user\.uid|identity\.uid|\buid\s*:/);
  assert.match(profile, /Pi identity verified by the platform/);
  assert.match(profile, /تم التحقق من هوية Pi عبر المنصة/);
});

test('reputation is never fabricated before verified community contribution events exist', async () => {
  const profile = await read('../components/PiProfileOverview.tsx');
  assert.match(profile, /Not issued yet/);
  assert.match(profile, /لم تُحتسب بعد/);
  assert.match(profile, /verified community events/);
  assert.match(profile, /أحداث مجتمع موثقة/);
  assert.doesNotMatch(profile, /\b(?:score|points)\s*[:=]\s*\d+/i);
});

test('profile links to the existing wallet and referral services without writing to their ledgers', async () => {
  const profile = await read('../components/PiProfileOverview.tsx');
  assert.match(profile, /href="\/portals\/wallet"/);
  assert.match(profile, /href="\/portals\/referral-rewards"/);
  assert.doesNotMatch(profile, /POST|payment_approve|payment_complete|grantMonthlySubscription|pi_economy_ledger/);
});
