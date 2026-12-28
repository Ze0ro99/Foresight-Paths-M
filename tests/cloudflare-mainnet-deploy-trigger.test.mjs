import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const primary = readFileSync(
  new URL('../.github/workflows/cloudflare-workers-primary-deploy.yml', import.meta.url),
  'utf8',
);
const backup = readFileSync(
  new URL('../.github/workflows/cloudflare-workers-backup.yml', import.meta.url),
  'utf8',
);

test('Mainnet Cloudflare deployment workflows run on main pushes and retain manual dispatch', () => {
  for (const [name, workflow] of [['primary', primary], ['backup', backup]]) {
    assert.match(workflow, /on:\s*\n\s+push:\s*\n\s+branches:\s+\[main\]/, name + ' must subscribe to pushes on main');
    assert.match(workflow, /workflow_dispatch:/, name + ' must retain the guarded manual path');
    assert.doesNotMatch(workflow, /workflow_run:/, name + ' must not depend on a downstream workflow_run gate');
    const deployJob = workflow.slice(workflow.indexOf('jobs:'), workflow.indexOf('\n    steps:'));
    assert.doesNotMatch(deployJob, /^    if:/m, name + ' must run its diagnostic gate before any job-level skip');
  }
});

test('Primary Worker secrets and deployment steps are gated behind a successful exact-SHA Mainnet CI run', () => {
  const gate = primary.slice(
    primary.indexOf('name: Verify successful Mainnet CI and select exact source SHA'),
    primary.indexOf('name: Check deployment credentials without printing values'),
  );
  assert.doesNotMatch(gate, /PUSH_COMMIT_MESSAGE/);
  assert.match(gate, /Automatic Mainnet Production promotion is disabled/);
  assert.equal((gate.match(/^\s+GH_TOKEN:/gm) || []).length, 1, 'primary exact-SHA gate must define GH_TOKEN exactly once');
  assert.match(gate, /head_sha=\$\{TARGET_SHA\}/);
  assert.match(gate, /head_sha == \$sha and \.head_branch == "main" and \.event == "push"/);
  assert.match(gate, /for attempt in \{1\.\.120\}/);
  assert.match(gate, /ci_conclusion.*success/);
  assert.ok(gate.includes('echo "eligible=true" >> "${GITHUB_OUTPUT}"'), "primary gate must mark exact-SHA CI success as eligible");
  assert.match(primary, /if: steps\.target\.outputs\.eligible == 'true'/);
  assert.match(primary, /if: steps\.credentials\.outputs\.ready == 'true'/);
});

test('Backup Worker resolves the same exact SHA and waits for successful Mainnet CI before reading secrets', () => {
  const gate = backup.slice(
    backup.indexOf('name: Verify successful Mainnet CI before enabling backup deployment'),
    backup.indexOf('name: Check Cloudflare and Vercel credentials'),
  );
  assert.doesNotMatch(gate, /PUSH_COMMIT_MESSAGE/);
  assert.match(gate, /Automatic Mainnet backup Production promotion is disabled/);
  assert.equal((gate.match(/^\s+GH_TOKEN:/gm) || []).length, 1, 'backup exact-SHA gate must define GH_TOKEN exactly once');
  assert.match(gate, /head_sha=\$\{TARGET_SHA\}/);
  assert.match(gate, /head_sha == \$sha and \.head_branch == "main" and \.event == "push"/);
  assert.match(gate, /for attempt in \{1\.\.120\}/);
  assert.match(gate, /echo "sha=\$\{TARGET_SHA\}"/);
  assert.ok(gate.includes('echo "ready=true" >> "${GITHUB_OUTPUT}"'), "backup gate must mark exact-SHA CI success as ready");
  assert.match(backup, /GATE_SHA: \$\{\{ steps\.upstream\.outputs\.sha \}\}/);
  assert.match(backup, /if: steps\.upstream\.outputs\.ready == 'true'/);
  assert.match(backup, /if: steps\.credentials\.outputs\.ready == 'true'/);
});

test('Portal preview and documentation-only commits remain excluded from automatic Production promotion', () => {
  assert.match(primary, /Automatic Mainnet Production promotion is disabled/);
  assert.match(backup, /Automatic Mainnet backup Production promotion is disabled/);
  assert.match(primary, /echo "eligible=false"/);
  assert.match(backup, /echo "ready=false"/);
});
