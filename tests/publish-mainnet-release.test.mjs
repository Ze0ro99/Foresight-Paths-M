import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflow = await readFile(new URL('../.github/workflows/publish-mainnet-release.yml', import.meta.url), 'utf8');

test('release is gated on the upstream Vercel promotion and canonical smoke-test steps', () => {
  assert.match(workflow, /actions: read/);
  assert.match(workflow, /actions\/runs\/\\$\{UPSTREAM_RUN_ID\}\/jobs/);
  assert.match(workflow, /Promote the exact smoke-tested staged Production deployment/);
  assert.match(workflow, /Verify stable production domain after promotion and roll back if unhealthy/);
  assert.match(workflow, /steps\.deployment\.outputs\.eligible == 'true'/);
});

test('GitHub CLI release operations specify the repository without requiring checkout', () => {
  assert.match(workflow, /gh release view .*--repo "\$\{GITHUB_REPOSITORY\}"/);
  assert.match(workflow, /gh release create .*--repo "\$\{GITHUB_REPOSITORY\}"/);
});
