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
