import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../app/portals/page.tsx', import.meta.url), 'utf8');
const portalRegistry = JSON.parse(readFileSync(new URL('../config/portal-repositories.json', import.meta.url), 'utf8'));

test('portal directory groups all seven external specialist apps by user-facing domain', () => {
  for (const group of ['intelligence', 'security', 'economy', 'operations']) {
    assert.ok(page.includes("id: '" + group + "'"), 'missing specialist group ' + group);
  }
  const specialistList = page.slice(page.indexOf('const SPECIALIST_PORTALS'), page.indexOf('const INTERNAL_GROUPS'));
  assert.equal((specialistList.match(/group: '(?:intelligence|security|economy|operations)'/g) || []).length, 7);
  assert.match(page, /SPECIALIST_PORTALS\.filter\(\(portal\) => portal\.group === group\.id\)/);
});

test('portal directory separates same-origin core workspaces from independent apps', () => {
  assert.match(page, /مساحات العمل داخل التطبيق/);
  assert.match(page, /البوابات المتخصصة/);
  assert.match(page, /SPECIALIST PORTALS/);
  assert.match(page, /SPECIALIST_PORTALS/);
  assert.match(page, /GatewayNavigation locale="ar"/);
  assert.match(page, /foresight-theme-surface/);
  assert.match(page, /gateway-content-offset/);
  assert.match(page, /تفتح في تبويب جديد/);
  assert.match(page, /may require their own sign-in until a secure cross-domain handoff is available/);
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
    "href: '/portals/referral-rewards'",
  ]) assert.ok(page.includes(href), 'missing internal portal route ' + href);
  assert.equal((page.match(/url: PORTAL_URL_BY_ID\['[a-z0-9-]+'\]/g) || []).length, 7);
  assert.match(page, /portalRepositories\.portals\.map\(\(\{ id, deploymentUrl \}\) => \[id, deploymentUrl\]\)/);
  assert.doesNotMatch(page, /https:\/\/[^'\s]+\.vercel\.app/);
  const specialistList = page.slice(page.indexOf('const SPECIALIST_PORTALS'), page.indexOf('const INTERNAL_GROUPS'));
  // Wallet and Hermes are in-app only now; the specialist list is external-only
  // so no destination is listed twice.
  assert.doesNotMatch(specialistList, /id: 'wallet'/);
  assert.doesNotMatch(specialistList, /id: 'hermes/);
  assert.doesNotMatch(specialistList, /href:/);
  assert.match(page, /id: 'wallet',[^\n]+href: '\/portals\/wallet'/);
  assert.match(page, /id: 'hermes',[^\n]+href: '\/portals\/hermes'/);
});

test('wallet portal uses the main app Pi session and asks for wallet_address only on explicit action', async () => {
  const wallet = await readFileSync(new URL('../components/WalletCenter.tsx', import.meta.url), 'utf8');
  assert.match(wallet, /usePiSession\(\)/);
  assert.match(wallet, /authenticateWithPi\(\['wallet_address'\]\)/);
  assert.doesNotMatch(wallet, /window\.Pi\.authenticate/);
});

test('consumer-facing directory does not show developer workflow or repository metadata', () => {
  for (const forbidden of ['PR #', 'pull request', 'branch:', 'repository:', 'commit SHA', 'deployment state', 'maturity:', 'CI status']) {
    assert.ok(!page.toLowerCase().includes(forbidden.toLowerCase()), 'leaked internal metadata: ' + forbidden);
  }
  assert.ok(!page.includes('0.00005 Pi'));
  assert.match(page, /جلسة Pi واحدة داخل التطبيق/);
  assert.match(page, /Core workspaces and the PFO wallet share one in-app Pi session/);
});

test('each external specialist app opens separately and safely', () => {
  assert.equal((page.match(/target="_blank"/g) || []).length, 1, 'target blank should be expressed once in the shared card template');
  assert.match(page, /rel="noopener noreferrer"/);
});

test('external portal destinations use canonical project domains from the verified registry', () => {
  const expectedHosts = {
    'pfo-wallet': 'pfo-wallet-portal.vercel.app',
    'foresight-intelligence': 'foresight-intelligence-portal.vercel.app',
    'foresight-link-sentinel': 'foresight-link-sentinel-portal.vercel.app',
    'foresight-scenario-studio': 'foresight-scenario-studio-portal.vercel.app',
    'pi-neural-4d-observatory': 'pi-neural-4d-observatory-portal.vercel.app',
    'pfo-agent-economy': 'pfo-agent-economy-portal.vercel.app',
    'foresight-cyber-defense': 'foresight-cyber-defense-portal.vercel.app',
    'hermes-hosting': 'hermes-hosting-portal.vercel.app',
    'foresight-community': 'foresight-community-portal.vercel.app',
  };
  assert.equal(portalRegistry.portals.length, 9);
  for (const [id, host] of Object.entries(expectedHosts)) {
    const portal = portalRegistry.portals.find((entry) => entry.id === id);
    assert.ok(portal, 'missing registry entry ' + id);
    assert.equal(new URL(portal.deploymentUrl).hostname, host, id);
    assert.equal(new URL(portal.deploymentUrl).protocol, 'https:', id);
  }
  for (const id of [
    'foresight-intelligence',
    'foresight-link-sentinel',
    'foresight-scenario-studio',
    'pi-neural-4d-observatory',
    'pfo-agent-economy',
    'foresight-cyber-defense',
    'foresight-community',
  ]) {
    assert.ok(page.includes("url: PORTAL_URL_BY_ID['" + id + "']"), 'directory does not read ' + id + ' URL from registry');
  }
});

test('portal directory surfaces ready local tools and labels preview status honestly', () => {
  for (const href of [
    "href: '/portals/local-data-lab'",
    "href: '/obsidian-canvas'",
    "href: '/portals/community'",
    "href: '/portals/subscription-quote-preview'",
    "href: '/portals/profile'",
    "href: '/guide'",
    "href: '/agents/catalog'",
  ]) assert.ok(page.includes(href), 'missing surfaced feature ' + href);
  for (const label of ['يعمل محلياً', 'معاينة / Demo', 'اقتران جهاز Hermes ونبضه الحي', 'يتطلب Pi login', 'الغرف مغلقة حتى يجهز رابط تسجيل الدخول الموثوق']) {
    assert.ok(page.includes(label), 'missing honest status label ' + label);
  }
  assert.match(page, /\{portal\.status\}/);
});

test('subscription preview surfaces the quote estimator and link scanner shows purchase availability upfront', () => {
  const portalRoute = readFileSync(new URL('../app/portals/[portal]/page.tsx', import.meta.url), 'utf8');
  const linkScanner = readFileSync(new URL('../components/LinkScannerPanel.tsx', import.meta.url), 'utf8');
  assert.match(portalRoute, /<SubscriptionQuotePanel \/>/);
  assert.match(linkScanner, /purchaseAvailability/);
  assert.match(linkScanner, /copy\.purchaseUnavailable/);
  assert.match(linkScanner, /hasInspectionCredit/);
});
