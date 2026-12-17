import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../components/ReleaseNotice72h.tsx', import.meta.url), 'utf8');
const portalFrame = await readFile(new URL('../components/PortalFrame.tsx', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('release notice is visible until the fixed 72-hour campaign deadline', () => {
  assert.match(source, /const CAMPAIGN_END_AT = Date\.parse\('2026-12-20T09:00:00Z'\)/);
  assert.match(source, /const remainingMs = Math\.max\(0, CAMPAIGN_END_AT - Date\.now\(\)\)/);
  assert.match(source, /window\.setTimeout\(\(\) => setVisible\(false\), remainingMs\)/);
  assert.match(source, /window\.clearTimeout\(hideTimer\)/);
  assert.doesNotMatch(source, /localStorage|getItem\(|setItem\(/);
});

test('release notice is versioned, honest about community scope, and shown on shared portals', () => {
  assert.match(source, /CAMPAIGN_END_AT = Date\.parse\('2026-12-20T09:00:00Z'\)/);
  assert.match(source, /does not add Premium days/);
  assert.match(source, /لا يضيف هذا الإعلان أيامًا/);
  assert.match(source, /community and chat features remain planned/);
  assert.doesNotMatch(source, /3 days have been added|أضفنا 3 أيام|3 jours ont été ajoutés/);
  const versionPattern = packageJson.version.replaceAll('.', '[.]');
  assert.match(source, new RegExp('Foresight Paths ' + versionPattern));
  assert.match(source, /one GDELT DOC request per cycle/);
  assert.match(source, /auxiliary EMSC seismic feed/);
  assert.match(source, /6-hour, 24-hour and 7-day analytics/);
  assert.match(source, /100 read-only simulation runs/);
  assert.match(source, /PFO\/PFOs are internal application points/);
  assert.match(source, /not proof of causality or network traffic/);
  assert.match(source, /ليست دليلًا على السببية أو حركة مرور الشبكة/);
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
