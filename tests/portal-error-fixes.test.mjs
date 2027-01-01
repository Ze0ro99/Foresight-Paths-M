import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { formatAgeLabel, freshnessState } from '../lib/data-freshness.mjs';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

// Portals rendered through PortalFrame must all have guide copy. Before this
// fix, market-analytics/pricing/profile/community/hermes-hosting/
// obsidian-brain/pi-dev-tools had none: the "how to use" button was dead and
// the first-visit auto-open locked body scroll behind an invisible dialog.
test('every PortalFrame portal has guide copy', async () => {
  const guide = await read('lib/portal-guide-i18n.ts');
  for (const portalId of [
    'global-news', 'cyber-defense', 'link-analyzer', 'agent-marketplace',
    'agent-contract-studio', 'subscription-quote-preview', 'service-status',
    'market-analytics', 'pricing', 'profile', 'community',
    'hermes-hosting', 'obsidian-brain', 'pi-dev-tools',
  ]) {
    assert.ok(guide.includes(`'${portalId}': {`), `missing guide for ${portalId}`);
  }
});

test('guide modal never locks scroll without a guide, frame hides dead button', async () => {
  const modal = await read('components/PortalGuideModal.tsx');
  assert.match(modal, /if \(!open \|\| !guide\) return;/);
  const frame = await read('components/PortalFrame.tsx');
  assert.match(frame, /const hasGuide = Boolean\(PORTAL_GUIDE_COPY\[portalId\]\)/);
  assert.match(frame, /const guideOpen = hasGuide &&/);
  assert.match(frame, /\{hasGuide && \(/);
});

test('rental panel browse link targets the marketplace route, not a dead hash', async () => {
  const panel = await read('components/RentalEconomyPanel.tsx');
  assert.match(panel, /href="\/portals\/agent-marketplace#agent-marketplace"/);
  assert.doesNotMatch(panel, /href="#agent-marketplace"/);
});

test('hermes portal does not fabricate a zero signal count', async () => {
  const page = await read('app/portals/hermes/page.tsx');
  assert.doesNotMatch(page, /activeSignals=\{\[\]\}/);
  const view = await read('components/CloudAgentView.tsx');
  assert.match(view, /activeSignals\?: GlobalSensedSignal\[\]/);
  assert.match(view, /\{activeSignals && \(/);
});

test('pi observatory shows unknown instead of false zeros or success', async () => {
  const page = await read('app/portals/pi-mainnet-observatory/page.tsx');
  assert.match(page, /fmtAvailable\(overview\.latest_ledger_sequence/);
  assert.match(page, /payload\?\.networkInsights \? fmt\(networkInsights\.nodeSample\.uniqueNodes/);
  assert.match(page, /row\.transaction_successful === true \? c\.succeeded : c\.unknown/);
  assert.match(page, /disabled=\{!Object\.keys\(networkInsights\.report\)\.length\}/);
});

test('portal pages offset content from the fixed gateway sidebar', async () => {
  for (const path of [
    'app/portals/wallet/page.tsx',
    'app/portals/local-data-lab/page.tsx',
    'app/portals/command-center/page.tsx',
    'app/portals/pi-mainnet-observatory/page.tsx',
    'app/portals/referral-rewards/page.tsx',
    'app/portals/opsaeden/page.tsx',
  ]) {
    assert.match(await read(path), /gateway-content-offset/, path);
  }
});

test('opsaeden follows app locale instead of forcing Arabic', async () => {
  const page = await read('app/portals/opsaeden/page.tsx');
  assert.doesNotMatch(page, /locale="ar"/);
  assert.match(page, /GatewayNavigation locale=\{locale\}/);
});

test('referral copy button is disabled without an invite link', async () => {
  const page = await read('app/portals/referral-rewards/page.tsx');
  assert.match(page, /disabled=\{!inviteUrl\}/);
});

test('freshness state is honest about stale and unknown snapshots', () => {
  const now = Date.parse('2027-01-01T12:00:00Z');
  assert.equal(freshnessState('2027-01-01T11:55:00Z', now).state, 'fresh');
  assert.equal(freshnessState('2027-01-01T11:30:00Z', now).state, 'aging');
  assert.equal(freshnessState('2027-01-01T09:00:00Z', now).state, 'stale');
  assert.equal(freshnessState(null, now).state, 'unknown');
  assert.equal(freshnessState('not-a-date', now).state, 'unknown');
  // Clock skew into the future clamps to zero age, never negative.
  assert.equal(freshnessState('2027-01-01T12:01:00Z', now).ageMs, 0);
});

test('age labels never fabricate an age for unknown timestamps', () => {
  const now = Date.parse('2027-01-01T12:00:00Z');
  assert.equal(formatAgeLabel(null, true, now), null);
  assert.equal(formatAgeLabel('2027-01-01T11:59:40Z', false, now), 'just now');
  assert.equal(formatAgeLabel('2027-01-01T11:55:00Z', true, now), 'قبل 5 د');
  assert.equal(formatAgeLabel('2027-01-01T09:00:00Z', false, now), '3h ago');
});

test('live pulses are gated on freshness and reduced motion', async () => {
  const hud = await read('components/MapSignalHud.tsx');
  assert.match(hud, /freshness\.state === 'fresh' && \(/);
  assert.match(hud, /motion-safe:animate-ping/);
  assert.match(hud, /online \? 'motion-safe:animate-pulse'/);
  const observatory = await read('app/portals/pi-mainnet-observatory/page.tsx');
  assert.match(observatory, /const livePulse = status === 'connected' && freshness\.state === 'fresh'/);
  const opsaeden = await read('components/OpsaedenControlRoom.tsx');
  assert.doesNotMatch(opsaeden, /(?<!motion-safe:)animate-pulse/);
});
