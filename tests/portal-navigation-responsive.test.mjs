import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('desktop portal navigation is a collapsed and expandable icon sidebar', async () => {
  const nav = await read('../components/GatewayNavigation.tsx');
  assert.match(nav, /gateway-sidebar fixed start-0 top-14/);
  assert.match(nav, /w-\[76px\]/);
  assert.match(nav, /w-\[264px\]/);
  assert.match(nav, /PanelLeftOpen/);
  assert.match(nav, /PanelLeftClose/);
  assert.match(nav, /foresight-paths\\.navigation\\.collapsed\\.v1/);
  assert.match(nav, /flyoutGroup/);
});

test('mobile navigation uses a safe-area bottom bar and a dismissible portal drawer', async () => {
  const nav = await read('../components/GatewayNavigation.tsx');
  assert.match(nav, /gateway-mobile-toolbar fixed inset-x-0 bottom-0/);
  assert.match(nav, /env\\(safe-area-inset-bottom\\)/);
  assert.match(nav, /gateway-mobile-overlay/);
  assert.match(nav, /role="dialog"/);
  assert.match(nav, /aria-modal="true"/);
  assert.match(nav, /Escape/);
  assert.match(nav, /aria-expanded=\\{mobileOpen\\}/);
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
  assert.match(frame, /gateway-content-offset portal-frame-main/);
  assert.match(workspace, /<div className="gateway-content-offset">/);
  assert.match(css, /gateway-content-offset/);
  assert.match(css, /var\\(--gateway-nav-offset, 264px\\)/);
  assert.match(css, /@media \\(max-width: 1023px\\)/);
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
  assert.match(frame, /href="\\/portals\\/profile"/);
  assert.match(frame, /UserRound/);
  assert.match(nav, /href: '\\/portals\\/profile'/);
});
