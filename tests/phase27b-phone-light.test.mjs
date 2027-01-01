import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [vercel, headers, globals, ach, mapCanvas, workspace, observatory, community, commandCenter, walletCss] =
  await Promise.all([
    read('vercel.json'),
    read('public/_headers'),
    read('app/globals.css'),
    read('components/ACHMatrixView.tsx'),
    read('components/FullScreenMapCanvas.tsx'),
    read('components/ResearchWorkspace.tsx'),
    read('app/portals/pi-mainnet-observatory/page.tsx'),
    read('app/portals/community/page.tsx'),
    read('components/observatory/CommandCenterCanvas.tsx'),
    read('components/WalletCenter.css'),
  ]);

// Live root cause (phase 26 residual): Vercel/Cloudflare serve public/vendor
// as static assets, bypassing next.config headers(), so the immutable rule
// must exist in each platform's own static-header config.
test('vendor assets are immutable in Vercel and Cloudflare static config', () => {
  const config = JSON.parse(vercel);
  const vendor = config.headers.find((entry) => entry.source === '/vendor/(.*)');
  assert.ok(vendor, 'vercel.json must carry a /vendor/(.*) header rule');
  assert.match(vendor.headers[0].value, /max-age=31536000, immutable/);
  assert.match(headers, /\/vendor\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/);
  // No duplicate empty block: it made the _headers file ambiguous.
  assert.equal(headers.match(/\/_next\/static\/\*/g).length, 1);
});

test('phone touch targets: inputs and React Flow attribution reach 44px', () => {
  assert.match(globals, /input:not\(\[type='checkbox'\]\)[\s\S]*?min-height: 44px/);
  assert.match(globals, /\.react-flow__attribution a \{[\s\S]*?min-height: 44px/);
});

test('ACH evidence is stacked cards on phones, table only from sm up', () => {
  assert.match(ach, /divide-y divide-\[#1E1B4B\] sm:hidden/);
  assert.match(ach, /hidden overflow-x-auto sm:block/);
});

test('classic map pins are small clustered dots, label only when selected', () => {
  // Phase 29d supersedes clamped wide label boxes: they still covered
  // the phone map. Pins cluster into counted dots and only the tapped
  // pin shows its (truncated) label.
  assert.match(mapCanvas, /clusterClassicPins\(positionedPins, viewBox\.w\)/);
  assert.match(mapCanvas, /data-testid="classic-pin-cluster"/);
  assert.equal(mapCanvas.match(/min-w-0 truncate">\{pin\.label\}/g).length, 1);
  assert.doesNotMatch(mapCanvas, /min\(46vw, 220px\)/);
  assert.doesNotMatch(mapCanvas, /whitespace-nowrap">\{pin\.label\}/);
});

test('heavy interaction-only and below-fold surfaces are code-split', () => {
  assert.match(workspace, /const OnboardingTour = dynamic\(\(\) => import\('\.\/OnboardingTour'\)\)/);
  assert.match(workspace, /const ScenarioDetailDrawer = dynamic/);
  assert.match(workspace, /const AddEventModal = dynamic/);
  assert.doesNotMatch(workspace, /^import (OnboardingTour|ScenarioDetailDrawer|AddEventModal) from/m);
  assert.match(observatory, /const PiTransactionFlowGraph = dynamic\(/);
  assert.doesNotMatch(observatory, /^import PiTransactionFlowGraph from/m);
  assert.match(community, /const ReputationLeaderboardPanel = dynamic\(/);
  assert.match(commandCenter, /const DynamicNeuralGraph = dynamic/);
  assert.match(commandCenter, /const Neural4DEngine = dynamic/);
});

test('wallet aurora animation stops on phones', () => {
  assert.match(walletCss, /@media \(max-width: 767px\) \{\s*\.fp-wallet-aurora \{ animation: none; \}/);
});
