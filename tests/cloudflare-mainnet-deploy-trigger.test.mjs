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

const ciWorkflowName = 'Foresight Paths Mainnet CI (bounded GDELT budget)';

test('Cloudflare production workflows subscribe only to completed Mainnet CI on main and retain a manual retry path', () => {
  for (const [name, workflow] of [['primary', primary], ['backup', backup]]) {
    assert.ok(workflow.includes('on:\n  push:\n    branches: [main]'), name + ' keeps raw push diagnostics');
    assert.ok(workflow.includes('workflow_dispatch:'), name + ' retains the guarded manual path');
    assert.ok(workflow.includes('workflow_run:\n    workflows:\n      - ' + ciWorkflowName), name + ' listens to the Mainnet CI workflow');
    assert.ok(workflow.includes('types:\n      - completed\n    branches:\n      - main'), name + ' filters workflow_run to completed main runs');
    for (const field of ['WORKFLOW_RUN_CONCLUSION', 'WORKFLOW_RUN_EVENT', 'WORKFLOW_RUN_HEAD_BRANCH', 'WORKFLOW_RUN_HEAD_SHA', 'WORKFLOW_RUN_HEAD_REPOSITORY']) {
      assert.ok(workflow.includes(field), name + ' validates ' + field);
    }
    assert.ok(workflow.includes('Push events are diagnostics only'), name + ' leaves raw push events fail-closed');
    assert.ok(workflow.includes(name === 'primary' ? 'echo "eligible=false"' : 'echo "ready=false"'));
    assert.ok(!workflow.includes('echo "TARGET_SHA='), 'do not leak a separate target identifier output');
    assert.doesNotMatch(workflow, /PUSH_COMMIT_MESSAGE/);
    assert.ok(!/^    if:/m.test(workflow.slice(workflow.indexOf('jobs:'), workflow.indexOf('\n    steps:'))), name + ' runs the event gate before credential steps');
  }
});

test('Primary Worker deploys the exact successful workflow_run head SHA and validates repository, event and branch', () => {
  const gate = primary.slice(
    primary.indexOf('name: Verify successful Mainnet CI and select exact source SHA'),
    primary.indexOf('name: Check deployment credentials without printing values'),
  );
  assert.ok(gate.includes('WORKFLOW_RUN_CONCLUSION'));
  assert.ok(gate.includes('WORKFLOW_RUN_EVENT'));
  assert.ok(gate.includes('WORKFLOW_RUN_HEAD_BRANCH'));
  assert.ok(gate.includes('WORKFLOW_RUN_HEAD_REPOSITORY'));
  assert.ok(gate.includes('TARGET_SHA="${WORKFLOW_RUN_HEAD_SHA}"'));
  assert.ok(gate.includes('"${WORKFLOW_RUN_CONCLUSION}" != "success"'));
  assert.ok(gate.includes('"${WORKFLOW_RUN_EVENT}" != "push"'));
  assert.ok(gate.includes('"${WORKFLOW_RUN_HEAD_BRANCH}" != "main"'));
  assert.ok(gate.includes('"${WORKFLOW_RUN_HEAD_REPOSITORY}" != "${GITHUB_REPOSITORY}"'));
  assert.ok(gate.includes('head_sha=${TARGET_SHA}&event=push'));
  assert.ok(gate.includes('head_branch == "main"'));
  assert.ok(gate.includes('/commits/main'));
  assert.ok(gate.includes('Skipping stale Mainnet CI completion'));
  assert.ok(gate.includes('echo "eligible=true" >> "${GITHUB_OUTPUT}"'));
  assert.ok(primary.includes("steps.target.outputs.eligible == 'true'"));
  assert.ok(primary.includes("steps.credentials.outputs.ready == 'true'"));
  assert.ok(primary.includes("github.event_name == 'workflow_dispatch' && inputs.apply_d1_migrations == true"));
  assert.ok(primary.includes('Keep Production D1 migrations disabled for automatic code promotions'));
});

test('Backup Worker uses the identical workflow_run SHA and checks its gates before reading credentials', () => {
  const gate = backup.slice(
    backup.indexOf('name: Verify successful Mainnet CI before enabling backup deployment'),
    backup.indexOf('name: Check Cloudflare and Vercel credentials'),
  );
  assert.ok(gate.includes('TARGET_SHA="${WORKFLOW_RUN_HEAD_SHA}"'));
  assert.ok(gate.includes('"${WORKFLOW_RUN_CONCLUSION}" != "success"'));
  assert.ok(gate.includes('"${WORKFLOW_RUN_EVENT}" != "push"'));
  assert.ok(gate.includes('"${WORKFLOW_RUN_HEAD_BRANCH}" != "main"'));
  assert.ok(gate.includes('"${WORKFLOW_RUN_HEAD_REPOSITORY}" != "${GITHUB_REPOSITORY}"'));
  assert.ok(gate.includes('head_sha=${TARGET_SHA}&event=push'));
  assert.ok(gate.includes('echo "sha=${TARGET_SHA}"'));
  assert.ok(gate.includes('echo "ready=true" >> "${GITHUB_OUTPUT}"'));
  assert.ok(gate.includes('/commits/main'));
  assert.ok(gate.includes('Skipping stale backup CI completion'));
  assert.ok(backup.includes('GATE_SHA: ${{ steps.upstream.outputs.sha }}'));
  assert.ok(backup.includes("steps.upstream.outputs.ready == 'true'"));
  assert.ok(backup.includes("steps.credentials.outputs.ready == 'true'"));
  assert.ok(backup.includes('wrangler.mainnet-backup.jsonc'));
});

test('Primary and backup candidate heartbeat accepts fresh direct Horizon with no D1 indexer, or a healthy indexed sample', () => {
  for (const [name, workflow] of [['primary', primary], ['backup', backup]]) {
    const start = workflow.indexOf("const heartbeat = JSON.parse");
    const end = workflow.indexOf("Pi Mainnet heartbeat is read-only", start);
    assert.ok(start >= 0 && end > start, name + ' has a candidate heartbeat gate');
    const gate = workflow.slice(start, end);
    for (const evidence of [
      "heartbeat.status === 'connected'",
      "heartbeat.sourceMode === 'direct-horizon'",
      "heartbeat.source === 'Pi Mainnet Horizon direct read-only ledger'",
      "heartbeat.network === 'Pi Mainnet'",
      "Number.isSafeInteger(sequence)",
      "Number.isSafeInteger(protocolVersion)",
      "latest_ledger_closed_at",
      "freshSample",
      "freshLedger",
      "indexer.length === 0",
      "healthyIndexer",
      "indexer.every((row) => row?.sync_status === 'healthy')",
      "directHorizon || healthyIndexer",
    ]) {
      assert.ok(gate.includes(evidence), name + ' validates ' + evidence);
    }
    assert.ok(!gate.includes("indexer.length === 0 ||"), name + ' must not reject the documented direct-Horizon mode');
  }
});

test('Raw main push events remain diagnostics-only while candidate promotion keeps rollback and D1 migration controls', () => {
  assert.ok(primary.includes('echo "eligible=false"'));
  assert.ok(backup.includes('echo "ready=false"'));
  assert.ok(primary.includes('wrangler versions upload'));
  assert.ok(primary.includes('wrangler versions deploy'));
  assert.ok(primary.includes('wrangler rollback'));
  assert.ok(backup.includes('wrangler versions upload'));
  assert.ok(backup.includes('wrangler versions deploy'));
  assert.ok(backup.includes('Capture the single stable backup Production version for rollback'));
  assert.ok(backup.includes('wrangler rollback'));
  assert.ok(backup.includes('PREVIOUS_VERSION_ID: ${{ steps.previous.outputs.version_id }}'));
  assert.ok(primary.includes('Apply idempotent D1 migrations to Mainnet before Worker rollout'));
  assert.ok(backup.includes('apply_d1_migrations == true'));
  assert.ok(primary.includes('Keep Production D1 migrations disabled for automatic code promotions'));
});

test('Primary and Backup re-read main immediately inside the exact Worker promotion step', () => {
  const promotions = [
    ['primary', primary, 'Promote the exact smoke-tested primary Worker version to Mainnet', 'wrangler.jsonc'],
    ['backup', backup, 'Promote the exact smoke-tested Worker version to production', 'wrangler.mainnet-backup.jsonc'],
  ];
  for (const [name, workflow, stepName, config] of promotions) {
    const start = workflow.indexOf('      - name: ' + stepName);
    const end = workflow.indexOf('\n      - name:', start + 1);
    assert.ok(start >= 0 && end > start, name + ' promotion step exists');
    const step = workflow.slice(start, end);
    assert.ok(step.includes('GH_TOKEN: ${{ github.token }}'), name + ' receives only the scoped GitHub token');
    assert.ok(step.includes('TARGET_SHA: ${{ steps.target.outputs.sha }}'), name + ' checks the candidate SHA');
    assert.ok(step.includes('node scripts/assert-current-main-sha.mjs'), name + ' revalidates main in the promotion step');
    assert.ok(step.indexOf('node scripts/assert-current-main-sha.mjs') < step.indexOf('wrangler versions deploy'), name + ' checks before 100% traffic promotion');
    assert.ok(step.includes(config), name + ' keeps the correct isolated Worker config');
  }
});
