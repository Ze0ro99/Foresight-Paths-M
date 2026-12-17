import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (relativePath) => readFileSync(new URL(relativePath, import.meta.url), 'utf8');
const workspace = read('../components/ResearchWorkspace.tsx');
const navigation = read('../components/GatewayNavigation.tsx');
const portalRoute = read('../app/portals/[portal]/page.tsx');
const portalRegistry = read('../lib/portal-i18n.ts');
const statusPanel = read('../components/ServiceStatusPanel.tsx');
const creatorRights = read('../components/CreatorRightsPanel.tsx');
const portalGuide = read('../lib/portal-guide-i18n.ts');

test('consumer service status remains available as a concise summary, not an engineering workboard', () => {
  assert.match(workspace, /<ServiceStatusPanel locale=\{locale\} \/>/);
  assert.match(workspace, /id="service-health"/);
  assert.match(navigation, /id: 'service-status'/);
  assert.match(portalRoute, /case 'service-status'/);
  assert.match(portalRegistry, /^\s*'service-status':/m);
  assert.match(statusPanel, /copy\.summaryOperational/);
  assert.match(statusPanel, /copy\.summarySetup/);
  assert.match(statusPanel, /fetch\('\/api\/health'/);
  assert.doesNotMatch(statusPanel, /SERVICE_ORDER\.map|copy\.serviceNames\[key\]|copy\.statuses\[value\]/);
  assert.match(statusPanel, /<details/);
  assert.match(statusPanel, /protocolCopy\.version/);
  assert.match(statusPanel, /protocolCopy\.ledger/);
  assert.doesNotMatch(statusPanel, /A2U|x402|Soroban|wallet signing|draft_only/i);
});

test('the expired 72-hour release announcement is absent from consumer-facing surfaces', () => {
  const portalFrame = read('../components/PortalFrame.tsx');
  const standalonePortals = [
    read('../app/portals/command-center/page.tsx'),
    read('../app/portals/wallet/page.tsx'),
    read('../app/portals/referral-rewards/page.tsx'),
    read('../app/portals/pi-mainnet-observatory/page.tsx'),
  ];
  for (const source of [workspace, portalFrame, ...standalonePortals]) {
    assert.doesNotMatch(source, /ReleaseNotice72h|إعلان لمدة 72 ساعة|72-hour announcement/);
  }
});


test('consumer-facing rights and marketplace guide copy use PFO/PFOs only', () => {
  assert.doesNotMatch(releaseNotice, /\bFPO\b/i);
  assert.doesNotMatch(creatorRights, /\bFPO\b/i);
  assert.doesNotMatch(portalGuide, /\bFPO\b/i);
  assert.match(creatorRights, /PFO\/PFOs issuance/);
});
