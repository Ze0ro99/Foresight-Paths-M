import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const activeSurfaces = [
  '../components/PortalFrame.tsx',
  '../components/ResearchWorkspace.tsx',
  '../app/portals/command-center/page.tsx',
  '../app/portals/wallet/page.tsx',
  '../app/portals/referral-rewards/page.tsx',
  '../app/portals/pi-mainnet-observatory/page.tsx',
];

test('the expired 72-hour announcement is not mounted on any application surface', async () => {
  for (const relativePath of activeSurfaces) {
    const source = await readFile(new URL(relativePath, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /ReleaseNotice72h|إعلان لمدة 72 ساعة|72-hour announcement/, relativePath);
  }
});

test('the obsolete release announcement component has been removed', async () => {
  await assert.rejects(
    readFile(new URL('../components/ReleaseNotice72h.tsx', import.meta.url), 'utf8'),
    { code: 'ENOENT' },
  );
});
