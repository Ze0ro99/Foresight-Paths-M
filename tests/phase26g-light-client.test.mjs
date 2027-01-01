import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  DEFERRED_MOUNT_ROOT_MARGIN,
  VISIBILITY_REFRESH_MIN_GAP_MS,
  shouldMountDeferredPanel,
  shouldRefreshOnVisibilityReturn,
} from '../lib/deferred-mount.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('deferred panels mount near viewport, on deep link, or without observer', () => {
  assert.equal(DEFERRED_MOUNT_ROOT_MARGIN, '600px 0px');
  assert.equal(shouldMountDeferredPanel({ intersecting: true }), true);
  assert.equal(shouldMountDeferredPanel({ hash: '#global-news', id: 'global-news' }), true);
  assert.equal(shouldMountDeferredPanel({ hash: '#link-analyzer', id: 'global-news' }), false);
  assert.equal(shouldMountDeferredPanel({ hasObserver: false }), true);
  assert.equal(shouldMountDeferredPanel({}), false);
});

test('visibility-return refresh respects the minimum gap', () => {
  assert.equal(VISIBILITY_REFRESH_MIN_GAP_MS, 60_000);
  assert.equal(shouldRefreshOnVisibilityReturn(0, 1_000), true);
  assert.equal(shouldRefreshOnVisibilityReturn(1_000, 30_000), false);
  assert.equal(shouldRefreshOnVisibilityReturn(1_000, 61_000), true);
  assert.equal(shouldRefreshOnVisibilityReturn(Number.NaN, 1_000), true);
});

test('home below-map panels are code-split and deferred, map stays immediate', () => {
  const workspace = read('components/ResearchWorkspace.tsx');
  assert.match(workspace, /import FullScreenMapCanvas from '\.\/FullScreenMapCanvas';/);
  for (const panel of [
    'CommandCenterCanvas',
    'ObservatoryAnalyticsPanel',
    'LiveNewsPanel',
    'PiMonthlySubscriptionPanel',
    'ServiceStatusPanel',
    'AnalysisHistoryPanel',
    'LinkScannerPanel',
    'ProjectEconomicsPanel',
    'PFOPlanEconomicsPanel',
    'MarketIndicatorsPanel',
    'MapIntelligenceWorkbench',
  ]) {
    assert.match(workspace, new RegExp(`const ${panel} = dynamic\\(`), panel);
    assert.doesNotMatch(workspace, new RegExp(`^import ${panel} from`, 'm'), panel);
  }
  for (const id of ['global-news', 'link-analyzer', 'observatory-analytics']) {
    assert.match(workspace, new RegExp(`<DeferredMount id="${id}"`), id);
  }
  const deferred = read('components/DeferredMount.tsx');
  assert.match(deferred, /IntersectionObserver/);
  assert.match(deferred, /hashchange/);
});

test('version-pinned vendor assets cache immutably on both surfaces', () => {
  assert.match(read('next.config.ts'), /source: '\/vendor\/:path\*'/);
  assert.match(read('next.config.ts'), /max-age=31536000, immutable/);
  assert.match(read('public/_headers'), /\/vendor\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/);
});

test('aircraft, vessel and service-status visibility returns are gap-guarded', () => {
  const map = read('components/FullScreenMapCanvas.tsx');
  assert.equal(map.match(/shouldRefreshOnVisibilityReturn\(lastRefreshAtMs, Date\.now\(\)\)/g)?.length, 2);
  assert.match(read('components/ServiceStatusPanel.tsx'), /shouldRefreshOnVisibilityReturn\(lastRefreshAtRef\.current, Date\.now\(\)\)/);
});
