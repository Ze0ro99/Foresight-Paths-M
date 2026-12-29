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

test('Mainnet Cloudflare production promotion follows only successful same-repository Mainnet CI workflow runs', () => {
  for (const [name, workflow] of [['primary', primary], ['backup', backup]]) {
    assert.match(workflow, /on:\\s*\\n\\s+push:\\s*\\n\\s+branches:\\s+\\[main\\]/, name + ' must keep push diagnostics on main');
    assert.match(workflow, /workflow_dispatch:/, name + ' must retain the guarded manual path');
    assert.match(workflow, /workflow_run:/, name + ' must subscribe to completed Mainnet CI runs');
    assert.match(workflow, /Foresight Paths Mainnet CI \\(bounded GDELT budget\\)/);
    assert.match(workflow, /types:\\s*\\n\\s+- completed/);
    assert.match(workflow, /branches:\\s*\\n\\s+- main/);
    assert.match(workflow, /WORKFLOW_RUN_CONCLUSION/);
    assert.match(workflow, /WORKFLOW_RUN_EVENT/);
    assert.match(workflow, /WORKFLOW_RUN_HEAD_BRANCH/);
    assert.match(workflow, /WORKFLOW_RUN_HEAD_REPOSITORY/);
    const deployJob = workflow.slice(workflow.indexOf('jobs:'), workflow.indexOf('\\n    steps:'));
    assert.doesNotMatch(deployJob, /^    if:/m, name + ' must execute the event gate before any job-level skip');
  }
});

test('Primary Worker uses the workflow_run head SHA only after successful Mainnet CI and same-repo main validation', () => {
  const gate = primary.slice(
    primary.indexOf('name: Verify successful Mainnet CI and select exact source SHA'),
    primary.indexOf('name: Check deployment credentials without printing values'),
  );
  assert.equal((gate.match(/^\\s+GH_TOKEN:/gm) || []).length, 1);
  assert.match(gate, /WORKFLOW_RUN_CONCLUSION.*success/);
  assert.match(gate, /WORKFLOW_RUN_EVENT.*push/);
  assert.match(gate, /WORKFLOW_RUN_HEAD_BRANCH.*main/);
  assert.match(gate, /WORKFLOW_RUN_HEAD_REPOSITORY.*GITHUB_REPOSITORY/);
  assert.match(gate, /TARGET_SHA="\\$\\{WORKFLOW_RUN_HEAD_SHA\\}"/);
  assert.match(gate, /head_sha=\\$\\{TARGET_SHA\\}/);
  assert.match(gate, /head_branch == "main" and \\.event == "push"/);
  assert.ok(gate.includes('echo "eligible=true" >> "${GITHUB_OUTPUT}"'));
  assert.match(primary, /if: steps\\.target\\.outputs\\.eligible == 'true'/);
  assert.match(primary, /Apply idempotent D1 migrations.*workflow_dispatch/);
});

test('Backup Worker uses the identical exact workflow_run SHA and remains protected before secret access', () => {
  const gate = backup.slice(
    backup.indexOf('name: Verify successful Mainnet CI before enabling backup deployment'),
    backup.indexOf('name: Check Cloudflare and Vercel credentials'),
  );
  assert.equal((gate.match(/^\\s+GH_TOKEN:/gm) || []).length, 1);
  assert.match(gate, /WORKFLOW_RUN_CONCLUSION.*success/);
  assert.match(gate, /WORKFLOW_RUN_EVENT.*push/);
  assert.match(gate, /WORKFLOW_RUN_HEAD_BRANCH.*main/);
  assert.match(gate, /WORKFLOW_RUN_HEAD_REPOSITORY.*GITHUB_REPOSITORY/);
  assert.match(gate, /TARGET_SHA="\\$\\{WORKFLOW_RUN_HEAD_SHA\\}"/);
  assert.match(gate, /echo "sha=\\$\\{TARGET_SHA\\}"/);
  assert.match(gate, /echo "ready=true"/);
  assert.match(backup, /GATE_SHA: \\$\\{\\{ steps\\.upstream\\.outputs\\.sha \\}\\}/);
});

test('Raw main push events never upload or promote a Worker; only the downstream verified workflow_run is eligible', () => {
  assert.match(primary, /Push events are diagnostics only/);
  assert.match(backup, /Push events are diagnostics only/);
  assert.match(primary, /echo "eligible=false"/);
  assert.match(backup, /echo "ready=false"/);
  assert.match(primary, /Production D1 migrations were intentionally skipped/);
  assert.match(backup, /apply_d1_migrations == true/);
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

test('All main pushes remain fail-closed regardless of commit type', () => {
  assert.match(primary, /Automatic Mainnet Production promotion is disabled/);
  assert.match(backup, /Automatic Mainnet backup Production promotion is disabled/);
  assert.match(primary, /echo "eligible=false"/);
  assert.match(backup, /echo "ready=false"/);
});
