import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (relativePath) => readFileSync(new URL(relativePath, import.meta.url), 'utf8');
const workspace = read('../components/ResearchWorkspace.tsx');
const navigation = read('../components/GatewayNavigation.tsx');
const portalRoute = read('../app/portals/[portal]/page.tsx');
const portalRegistry = read('../lib/portal-i18n.ts');
const releaseNotice = read('../components/ReleaseNotice72h.tsx');
const packageJson = JSON.parse(read('../package.json'));

test('public consumer surfaces do not expose developer service-readiness diagnostics', () => {
  assert.doesNotMatch(workspace, /ServiceStatusPanel|service-health/);
  assert.doesNotMatch(navigation, /service-status|Service status|حالة الخدمات/);
  assert.doesNotMatch(portalRoute, /ServiceStatusPanel|case ['"]service-status['"]/);
  assert.doesNotMatch(portalRegistry, /^\s*['"]service-status['"]\s*:/m);
});

test('the public release notice matches the package version and describes the available read-only agent templates', () => {
  assert.equal(packageJson.version, '2.0.27');
  assert.match(releaseNotice, /Foresight Paths 2\.0\.27/);
  assert.doesNotMatch(releaseNotice, /2\.0\.26|prototype agents|نماذج أولية|prototypes/);
  assert.match(releaseNotice, /100 read-only simulation runs/);
  assert.match(releaseNotice, /PFO\/FPO are internal accounting units/);
});
