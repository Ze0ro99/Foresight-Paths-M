import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('desktop portal navigation is a collapsed and expandable icon sidebar', async () => {
  const nav = await read('../components/GatewayNavigation.tsx');
  assert.ok(nav.includes('gateway-sidebar fixed start-0 top-14'));
  assert.ok(nav.includes('w-[76px]'));
  assert.ok(nav.includes('w-[264px]'));
  assert.ok(nav.includes('PanelLeftOpen'));
  assert.ok(nav.includes('PanelLeftClose'));
  assert.ok(nav.includes('foresight-paths.navigation.collapsed.v1'));
  assert.ok(nav.includes('flyoutGroup'));
});

test('mobile navigation uses a safe-area bottom bar and a dismissible portal drawer', async () => {
  const nav = await read('../components/GatewayNavigation.tsx');
  assert.ok(nav.includes('gateway-mobile-toolbar fixed inset-x-0 bottom-0'));
  assert.ok(nav.includes('env(safe-area-inset-bottom)'));
  assert.ok(nav.includes('gateway-mobile-overlay'));
  assert.ok(nav.includes('role="dialog"'));
  assert.ok(nav.includes('aria-modal="true"'));
  assert.ok(nav.includes("event.key === 'Escape'"));
  assert.ok(nav.includes('aria-expanded={mobileOpen}'));
});

test('navigation registry includes all major isolated workspaces and account destinations', async () => {
  const nav = await read('../components/GatewayNavigation.tsx');
  for (const route of [
    "href: '/'",
    "href: '/portals/market-analytics'",
    "href: '/portals/pricing'",
    "href: '/portals/agent-marketplace'",
    "href: '/portals/community'",
    "href: '/portals/wallet'",
    "href: '/portals/profile'",
    "href: '/portals/settings'",
    "href: '/portals/referral-rewards'",
  ]) assert.ok(nav.includes(route), 'missing route ' + route);
});

test('isolated portal pages and observatory content reserve room for navigation', async () => {
  const frame = await read('../components/PortalFrame.tsx');
  const workspace = await read('../components/ResearchWorkspace.tsx');
  const css = await read('../app/globals.css');
  assert.ok(frame.includes('gateway-content-offset portal-frame-main'));
  assert.ok(workspace.includes('<div className="gateway-content-offset">'));
  assert.ok(css.includes('.gateway-content-offset'));
  assert.ok(css.includes('var(--gateway-nav-offset, 264px)'));
  assert.ok(css.includes('@media (max-width: 1023px)'));
});

test('market and pricing workspaces are routed and registered for five locales', async () => {
  const route = await read('../app/portals/[portal]/page.tsx');
  const copy = await read('../lib/portal-i18n.ts');
  const directory = await read('../app/portals/page.tsx');
  for (const id of ['market-analytics', 'pricing']) {
    assert.ok(route.includes("case '" + id + "'"));
    assert.ok(copy.includes("'" + id + "':"));
    assert.ok(directory.includes("href: '/portals/" + id + "'"));
  }
});

test('Pi profile is available from the portal header and navigation', async () => {
  const frame = await read('../components/PortalFrame.tsx');
  const nav = await read('../components/GatewayNavigation.tsx');
  assert.ok(frame.includes('href="/portals/profile"'));
  assert.ok(frame.includes('UserRound'));
  assert.ok(nav.includes("href: '/portals/profile'"));
});
