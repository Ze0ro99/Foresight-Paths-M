import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../app/portals/page.tsx', import.meta.url), 'utf8');

test('portal directory groups all nine specialist apps by user-facing domain', () => {
  for (const group of ['intelligence', 'security', 'economy', 'operations']) {
    assert.ok(page.includes("id: '" + group + "'"), 'missing specialist group ' + group);
  }
  const specialistList = page.slice(page.indexOf('const SPECIALIST_PORTALS'), page.indexOf('const INTERNAL_GROUPS'));
  assert.equal((specialistList.match(/group: '(?:intelligence|security|economy|operations)'/g) || []).length, 9);
  assert.match(page, /SPECIALIST_PORTALS\.filter\(\(portal\) => portal\.group === group\.id\)/);
});

test('portal directory separates same-origin core workspaces from independent apps', () => {
  assert.match(page, /مساحات العمل داخل التطبيق/);
  assert.match(page, /التطبيقات المتخصصة/);
  assert.match(page, /SPECIALIST APPS/);
  assert.match(page, /SPECIALIST_PORTALS/);
  assert.match(page, /تُفتح في تبويب جديد/);
  assert.match(page, /may request their own sign-in until a secure cross-domain handoff is available/);
});

test('main application workspaces retain their own destination paths', () => {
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
  ]) assert.ok(page.includes(href), 'missing internal portal route ' + href);
  assert.equal((page.match(/url: 'https:\/\/[^']+\.vercel\.app'/g) || []).length, 9);
});

test('consumer-facing directory does not show developer workflow or repository metadata', () => {
  for (const forbidden of ['PR #', 'pull request', 'branch:', 'repository:', 'commit SHA', 'deployment state', 'maturity:', 'CI status']) {
    assert.ok(!page.toLowerCase().includes(forbidden.toLowerCase()), 'leaked internal metadata: ' + forbidden);
  }
  assert.ok(!page.includes('0.00005 Pi'));
  assert.match(page, /جلسة Pi واحدة داخل التطبيق/);
  assert.match(page, /Core workspaces stay in this app and share its Pi session/);
});

test('each external specialist app opens separately and safely', () => {
  assert.equal((page.match(/target="_blank"/g) || []).length, 1, 'target blank should be expressed once in the shared card template');
  assert.match(page, /rel="noopener noreferrer"/);
});
