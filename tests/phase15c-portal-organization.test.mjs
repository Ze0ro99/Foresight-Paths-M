import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../app/portals/page.tsx', import.meta.url), 'utf8');
const dollarPanel = readFileSync(
  new URL('../components/DollarStressIndexPanel.tsx', import.meta.url),
  'utf8',
);

const specialistList = page.slice(
  page.indexOf('const SPECIALIST_PORTALS'),
  page.indexOf('const INTERNAL_GROUPS'),
);
const internalList = page.slice(
  page.indexOf('const INTERNAL_GROUPS'),
  page.indexOf('const SPECIALIST_GROUPS'),
);

const idsOf = (list) => [...list.matchAll(/\{ id: '([a-z0-9-]+)',/g)].map((m) => m[1]);
const hrefsOf = (list) => [...list.matchAll(/href: '([^']+)'/g)].map((m) => m[1]);
const scopesOf = (list) => [...list.matchAll(/scope: '([^']+)'/g)].map((m) => m[1]);

test('no portal is listed twice: ids unique across internal and specialist', () => {
  const ids = [...idsOf(specialistList), ...idsOf(internalList)];
  assert.equal(new Set(ids).size, ids.length, 'duplicate portal ids: ' + ids.join(','));
});

test('internal destinations are unique and specialist cards are external-only', () => {
  const hrefs = hrefsOf(internalList);
  assert.equal(new Set(hrefs).size, hrefs.length, 'duplicate internal hrefs');
  assert.doesNotMatch(specialistList, /href:/);
  assert.equal((specialistList.match(/url: PORTAL_URL_BY_ID\['[a-z0-9-]+'\]/g) || []).length, 7);
  // Wallet and Hermes live in-app exactly once (Hermes used to open a new tab
  // mislabelled as an independent app).
  assert.equal(hrefs.filter((href) => href === '/portals/wallet').length, 1);
  assert.equal(hrefs.filter((href) => href === '/portals/hermes').length, 1);
  assert.doesNotMatch(page, /url: '\/portals\/hermes'/);
});

test('every portal card declares one indicator scope, and scopes do not repeat', () => {
  const cardCount = idsOf(specialistList).length + idsOf(internalList).length;
  const scopes = [...scopesOf(specialistList), ...scopesOf(internalList)];
  assert.equal(scopes.length, cardCount, 'each card must declare its scope');
  assert.equal(new Set(scopes).size, scopes.length, 'scopes must not repeat');
  assert.ok(page.includes('{portal.scope}'));
});

test('dollar-stress gauge is discoverable from the directory with a real anchor', () => {
  assert.ok(internalList.includes("href: '/portals/market-analytics#dollar-stress-index'"));
  assert.ok(internalList.includes('مؤشر ضغط الدولار والاقتصاد'));
  assert.ok(internalList.includes('ليس احتمال انهيار ولا تنبؤاً'));
  assert.ok(dollarPanel.includes('id="dollar-stress-index"'));
});

test('community chat gate is stated precisely, not as a vague preview', () => {
  assert.ok(internalList.includes('الغرف مغلقة حتى تسجيل موفر OIDC في Supabase'));
  assert.ok(internalList.includes('لا رسائل قبل اكتمال البوابة'));
  assert.doesNotMatch(internalList, /مجتمع Foresight \(معاينة\/قريباً\)/);
});

test('agent surfaces stay honest about free local simulation', () => {
  assert.ok(internalList.includes('مختبر الوكيل المجاني المحلي بمحاكاة معلنة بصدق'));
  assert.ok(internalList.includes('لا نموذج مدفوع ولا تنفيذ خارجي'));
  assert.ok(internalList.includes('التنفيذ عن بُعد معطل والمحاكاة معلنة'));
});
