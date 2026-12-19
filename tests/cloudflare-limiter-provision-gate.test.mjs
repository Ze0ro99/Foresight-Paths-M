import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflow = await readFile(new URL('../.github/workflows/cloudflare-abu-saiden-limiter-provision.yml', import.meta.url), 'utf8');

test('shared limiter deployment runs only when its code or build inputs changed', () => {
  assert.ok(workflow.includes('git fetch --no-tags --depth=2'));
  assert.ok(workflow.includes('git diff --name-only'));
  assert.ok(workflow.includes('case "${changed_file}" in'));
  for (const path of [
    'workers/abu-saiden-limiter.ts',
    'lib/abu-saiden-rate-limit-core.mjs',
    'wrangler.abu-saiden-limiter.jsonc',
    'package.json',
    'package-lock.json',
  ]) {
    assert.ok(workflow.includes(path), `missing allowlisted limiter input: ${path}`);
  }
  assert.ok(workflow.includes('Skipping limiter provisioning because no limiter code, Wrangler config or dependency change was detected.'));
  assert.ok(workflow.includes('echo "eligible=false" >> "${GITHUB_OUTPUT}"'));
});

test('manual provisioning keeps the explicit Free-plan confirmation gate', () => {
  assert.ok(workflow.includes('confirm_free_tier'));
  assert.ok(workflow.includes('inputs.confirm_free_tier == true'));
});

test('package version-only bumps do not re-provision the shared limiter', () => {
  assert.ok(workflow.includes("git show \"${parent_sha}:package.json\" | jq -S 'del(.version)'"));
  assert.ok(workflow.includes("git show \"${SOURCE_SHA}:package.json\" | jq -S 'del(.version)'"));
  assert.ok(workflow.includes("jq -S 'del(.version, .packages[\""].version)'"));
  assert.ok(workflow.includes('no limiter code, Wrangler config or dependency change was detected.'));
  assert.ok(!workflow.includes('wrangler.abu-saiden-limiter.jsonc|package.json|package-lock.json)'));
});
