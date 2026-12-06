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
  assert.ok(workflow.includes('Waiting for exact Mainnet CI'));
  assert.ok(workflow.includes('Production deploy blocked: exact Mainnet CI completed'));
  assert.match(workflow, /vercel deploy --prebuilt --prod/);
  assert.ok(workflow.includes("cron: '45 23 * * *'"));
});


test('Vercel Git-linked deployments are disabled while CLI prebuilt deploy remains configured', () => {
  assert.equal(vercelConfig.git?.deploymentEnabled, false);
  assert.match(workflow, /vercel deploy --prebuilt --prod/);
});

test('automatic pull request Preview is restricted to this same-repository branch and waits for exact-head CI', () => {
  assert.match(workflow, /^  pull_request:\s+branches:\s+- main/m);
  assert.ok(workflow.includes("github.event.pull_request.head.repo.full_name == github.repository"));
  assert.ok(workflow.includes("github.head_ref == 'feat/mainnet-dynamic-fee-preview-checkout'"));
  assert.ok(workflow.includes("PULL_REQUEST_HEAD_SHA: ${{ github.event.pull_request.head.sha }}"));
  assert.ok(workflow.includes("PULL_REQUEST_HEAD_REF: ${{ github.event.pull_request.head.ref }}"));
  assert.ok(workflow.includes('DEPLOYMENT_TARGET="preview"'));
  assert.ok(workflow.includes('for attempt in $(seq 1 60); do'));
  assert.ok(workflow.includes('Waiting for exact-head Mainnet CI'));
  assert.ok(workflow.includes('Preview blocked: exact-head Mainnet CI completed'));
});

test('main branch pushes remain distinct from opt-in or PR-scoped Preview deployments', () => {
  assert.match(workflow, /^  push:\s+branches:\s+- main/m);
  assert.ok(!workflow.includes("      - '**'"));
  assert.ok(!workflow.includes("github.event_name == 'push' && github.ref_name != 'main'"));
  assert.ok(workflow.includes("github.event_name == 'workflow_dispatch' && inputs.deployment_target == 'preview'"));
  assert.ok(workflow.includes("this exact branch commit has no successful pull-request CI run"));
  assert.ok(workflow.includes("REQUESTED_TARGET: ${{ github.event_name == 'pull_request' && 'preview' || inputs.deployment_target || 'production' }}"));
});

test('Gemini Production gate checks secret and model names without attempting to read Vercel Secrets', () => {
  assert.match(workflow, /vercel env ls production/);
  assert.match(workflow, /GEMINI_API_KEY/);
  assert.match(workflow, /GEMINI_MODEL/);
  assert.match(workflow, /secret value was not accessed/);
  assert.ok(!workflow.includes('vercel env run --environment=production -- node scripts/gemini-production-smoke.mjs'));
});

test('Preview runs coalesce by branch ref and cancel superseded Preview jobs only', () => {
  assert.ok(workflow.includes("format('foresight-mainnet-preview-{0}', github.head_ref)"));
  assert.ok(workflow.includes("format('foresight-mainnet-preview-{0}', github.ref_name)"));
  assert.ok(workflow.includes("cancel-in-progress: ${{ github.event_name == 'pull_request' || (github.event_name == 'workflow_dispatch' && inputs.deployment_target == 'preview') }}"));
  assert.ok(workflow.includes("'foresight-mainnet-production-deploy'"));
  assert.ok(!workflow.includes("format('foresight-mainnet-preview-{0}', github.sha)"));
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
