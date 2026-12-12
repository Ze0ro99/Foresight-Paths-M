import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../components/ReleaseNotice72h.tsx', import.meta.url), 'utf8');
const portalFrame = await readFile(new URL('../components/PortalFrame.tsx', import.meta.url), 'utf8');

test('release notice schedules automatic dismissal at the remaining 72-hour deadline', () => {
  assert.match(source, /const DISPLAY_MS = 72 \* 60 \* 60 \* 1000/);
  assert.match(source, /const remainingMs = Math\.max\(0, DISPLAY_MS - \(now - startedAt\)\)/);
  assert.match(source, /window\.setTimeout\(\(\) => setVisible\(false\), remainingMs\)/);
  assert.match(source, /window\.clearTimeout\(hideTimer\)/);
});

test('release notice is versioned for the recovery campaign and shown on shared portals', () => {
  assert.match(source, /foresight-release-notice-2\.0\.26/);
  assert.match(source, /3 days have been added/);
  assert.match(source, /أضفنا 3 أيام/);
  assert.match(source, /100 read-only simulation runs/);
  assert.match(source, /PFO\/FPO are internal accounting units/);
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
    assert.match(page, /<ReleaseNotice72h locale=\\{locale\\} \\/>/, relativePath);
  }
});
