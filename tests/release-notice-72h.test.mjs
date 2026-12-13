import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../components/ReleaseNotice72h.tsx', import.meta.url), 'utf8');
const portalFrame = await readFile(new URL('../components/PortalFrame.tsx', import.meta.url), 'utf8');

test('release notice is visible until the fixed 72-hour campaign deadline', () => {
  assert.match(source, /const CAMPAIGN_END_AT = Date\.parse\('2026-12-15T09:33:00Z'\)/);
  assert.match(source, /const remainingMs = Math\.max\(0, CAMPAIGN_END_AT - Date\.now\(\)\)/);
  assert.match(source, /window\.setTimeout\(\(\) => setVisible\(false\), remainingMs\)/);
  assert.match(source, /window\.clearTimeout\(hideTimer\)/);
  assert.doesNotMatch(source, /localStorage|getItem\(|setItem\(/);
});

test('release notice is versioned for the recovery campaign and shown on shared portals', () => {
  assert.match(source, /CAMPAIGN_END_AT = Date\.parse\('2026-12-15T09:33:00Z'\)/);
  assert.match(source, /3 days have been added/);
  assert.match(source, /أضفنا 3 أيام/);
  assert.match(source, /100 read-only simulation runs/);
  assert.match(source, /PFO\/PFOs are internal application points/);
  assert.match(portalFrame, /<ReleaseNotice72h locale=\{locale\} \/>/);
  assert.match(source, /\/portals\/command-center/);
  assert.match(source, /\/portals\/agent-marketplace/);
  assert.match(source, /\/portals\/wallet/);
});

test('release notice is mounted on direct portal pages that do not use PortalFrame', async () => {
  const directPortals = [
    '../app/portals/command-center/page.tsx',
    '../app/portals/wallet/page.tsx',
    '../app/portals/referral-rewards/page.tsx',
    '../app/portals/pi-mainnet-observatory/page.tsx',
  ];
  for (const relativePath of directPortals) {
    const page = await readFile(new URL(relativePath, import.meta.url), 'utf8');
    assert.match(page, /<ReleaseNotice72h locale=\{locale\} \/>/, relativePath);
  }
});


test('public release notice does not introduce a second point denomination', () => {
  assert.doesNotMatch(source, /\bFPO\b/i);
});
