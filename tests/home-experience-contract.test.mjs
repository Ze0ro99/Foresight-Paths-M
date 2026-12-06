import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const topNav = read('../components/TopNav.tsx');
const workspace = read('../components/ResearchWorkspace.tsx');
const gateway = read('../components/GatewayNavigation.tsx');
const scanner = read('../components/LinkScannerPanel.tsx');
const map = read('../components/MapLibreCanvas.tsx');

test('Premium membership is reachable from the main navigation and rendered in a home dialog', () => {
  assert.match(topNav, /onOpenSubscription/);
  assert.match(topNav, /Open Premium membership/);
  assert.match(workspace, /onOpenSubscription=\{\(\) => setIsSubscriptionOpen\(true\)\}/);
  assert.match(workspace, /role="dialog"/);
  assert.match(workspace, /<PiMonthlySubscriptionPanel locale=\{locale\} \/>/);
  assert.match(gateway, /href: '\/#premium-membership'/);
});

test('live news is rendered on the home route rather than only behind a portal', () => {
  assert.match(workspace, /<LiveNewsPanel locale=\{locale\} \/>/);
  assert.match(gateway, /href: '\/#global-news'/);
});

test('URL scanner preserves actionable API errors instead of replacing them with a generic failure', () => {
  assert.match(scanner, /typeof payload\.error === 'string'/);
  assert.match(scanner, /setMessage\(serverError \|\| copy\.inspectFailed/);
  assert.match(scanner, /setIdeasError\(cause instanceof Error \? cause\.message/);
});

test('MapLibre errors automatically return users to the classic map', () => {
  assert.match(map, /onUseClassicRef\.current\(\)/);
  assert.match(map, /Unable to load the MapLibre runtime/);
});
