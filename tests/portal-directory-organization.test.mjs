import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../app/portals/page.tsx', import.meta.url), 'utf8');

test('Mainnet portal directory groups all nine specialist portals by product domain', () => {
  for (const group of ['intelligence', 'security', 'economy', 'operations']) {
    assert.ok(page.includes("id: '" + group + "'"), 'missing portal group ' + group);
  }
  assert.equal((page.match(/group: '(?:intelligence|security|economy|operations)'/g) || []).length, 9);
  assert.match(page, /PORTALS\.filter\(\(portal\) => portal\.group === group\.id\)/);
});

test('portal directory separates deployment state from feature maturity', () => {
  assert.match(page, /نشر Mainnet موجود/);
  assert.match(page, /maturity:/);
  assert.match(page, /التسوية معطلة/);
  assert.match(page, /الدردشة والتعاون قيد التطوير/);
  assert.match(page, /لا تتغير هنا محفظة Pi أو المدفوعات أو الاشتراكات/);
});


test('Mainnet directory exposes the first-party in-app gateways separately from the nine independent portal deployments', () => {
  assert.match(page, /بوابات داخل التطبيق الرئيسي/);
  for (const href of [
    "href: '/'",
    "href: '/portals/command-center'",
    "href: '/portals/pi-mainnet-observatory'",
    "href: '/portals/service-status'",
    "href: '/#global-news'",
    "href: '/#observatory-analytics'",
    "href: '/#link-analyzer'",
    "href: '/portals/cyber-defense'",
    "href: '/portals/agent-marketplace'",
    "href: '/portals/agent-contract-studio'",
    "href: '/portals/wallet'",
    "href: '/portals/referral-rewards'",
  ]) {
    assert.ok(page.includes(href), 'missing internal portal route ' + href);
  }
  assert.match(page, /فتح داخل المرصد/);
  assert.ok(page.includes('الشراء الإنتاجي معطل ولا توجد تعرفة مفعّلة'));
  assert.match(page, /قراءة فقط · لا توقيع أو تحويل أو سحب/);
  assert.match(page, /التسوية معطلة/);
  assert.equal((page.match(/url: 'https:\/\/[^']+\.vercel\.app'/g) || []).length, 9);
});


test('Link Sentinel directory copy matches the draft tariff and does not present it as live billing', () => {
  assert.ok(page.includes('تعرفة مقترحة 0.00003 Pi لكل استخدام في مسودة PR #290'));
  assert.ok(page.includes('الشراء الإنتاجي معطل ولا توجد تعرفة مفعّلة'));
  assert.ok(!page.includes('0.00005 Pi'));
});
