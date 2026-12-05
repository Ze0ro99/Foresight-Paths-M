import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflow = await readFile(new URL('../.github/workflows/vercel-prebuilt-deploy.yml', import.meta.url), 'utf8');
const vercelConfig = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));

test('prebuilt production deploy validates exact Mainnet SHA and fetches parent for path gating', () => {
  assert.match(workflow, /TARGET_REF="main"/);
  assert.match(workflow, /git fetch --no-tags --depth=2 origin "refs\/heads\/\$\{TARGET_REF\}"/);
  assert.match(workflow, /ACTUAL_SHA=.*TARGET_SHA/s);
  assert.match(workflow, /git diff --name-only "\$\{TARGET_SHA\}\^" "\$\{TARGET_SHA\}"/);
});

test('normal CI workflow-run deployments skip docs, tests, and workflow-only changes', () => {
  assert.match(workflow, /\*\.md\|docs\/\*\|tests\/\*\|\.github\/workflows\/\*\|AGENTS\.md/);
  assert.match(workflow, /Skipping Vercel deployment for docs\/test\/workflow-only commit/);
  assert.match(workflow, /vercel\.json\)/);
});

test('manual and scheduled retries force deployment only after exact successful Mainnet CI validation', () => {
  assert.match(workflow, /GITHUB_EVENT_NAME.*schedule.*workflow_dispatch/s);
  assert.match(workflow, /successful push CI run/);
  assert.match(workflow, /vercel deploy --prebuilt --prod/);
  assert.ok(workflow.includes("cron: '45 23 * * *'"));
});


test('Vercel Git-linked deployments are disabled while CLI prebuilt deploy remains configured', () => {
  assert.equal(vercelConfig.git?.deploymentEnabled, false);
  assert.match(workflow, /vercel deploy --prebuilt --prod/);
});

test('non-main branch pushes stage Preview only with exact pull-request CI and skip cleanly without it', () => {
  assert.ok(workflow.includes("      - '**'"));
  assert.ok(workflow.includes("github.event_name == 'push' && github.ref_name != 'main'"));
  assert.match(workflow, /GITHUB_EVENT_NAME.*push.*GITHUB_REF_NAME.*!=.*main/s);
  assert.ok(workflow.includes("format('foresight-mainnet-preview-{0}', github.sha)"));
  assert.match(workflow, /Waiting for successful pull-request CI on exact preview commit/);
  assert.match(workflow, /Skipping Preview deployment: no successful pull-request CI run exists for this exact branch commit after the validation window/);
  assert.match(workflow, /Skipping Preview deployment:[^\\n]*\\n\\s+echo "eligible=false" >> "\\$\\{GITHUB_OUTPUT\\}"\\n\\s+exit 0/);
  assert.match(workflow, /DEPLOYMENT_TARGET="preview"/);
});

test('manual Preview deploy validates the exact pull-request CI SHA and uses preview environment only', () => {
  assert.match(workflow, /deployment_target:/);
  assert.match(workflow, /event=pull_request/);
  assert.match(workflow, /this exact branch commit has no successful pull-request CI run/);
  assert.ok(workflow.includes('vercel pull --yes --environment="${DEPLOYMENT_ENVIRONMENT}"'));
  assert.ok(workflow.includes('vercel build --prod --token="${VERCEL_TOKEN}"'));
  assert.ok(workflow.includes('vercel build --token="${VERCEL_TOKEN}"'));
  assert.match(workflow, /vercel deploy --prebuilt --token/);
  assert.match(workflow, /steps\.target\.outputs\.environment == 'production'/);
  assert.match(workflow, /Vercel deployment has no Git commit SHA metadata/);
});
