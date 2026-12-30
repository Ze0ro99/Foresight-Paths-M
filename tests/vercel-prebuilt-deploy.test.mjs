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

test('manual dispatch and successful Mainnet CI workflow_run are the only Production promotion paths', () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /workflow_run:/);
  assert.ok(workflow.includes('Foresight Paths Mainnet CI (bounded GDELT budget)'));
  assert.match(workflow, /WORKFLOW_RUN_HEAD_SHA/);
  assert.match(workflow, /WORKFLOW_RUN_HEAD_REPOSITORY/);
  assert.match(workflow, /WORKFLOW_RUN_CONCLUSION/);
  assert.match(workflow, /GITHUB_EVENT_NAME.*workflow_dispatch/s);
  assert.ok(workflow.includes('Waiting for exact Mainnet CI'));
  assert.ok(workflow.includes('Production deploy blocked: exact Mainnet CI completed'));
  assert.match(workflow, /vercel deploy --prebuilt --prod/);
  assert.doesNotMatch(workflow, /^  schedule:/m);
});


test('Vercel Git-linked deployments are disabled while CLI prebuilt deploy remains configured', () => {
  assert.equal(vercelConfig.git?.deploymentEnabled, false);
  assert.match(workflow, /vercel deploy --prebuilt --prod/);
});

test('automatic pull request Preview is restricted to this same-repository branch and waits for exact-head CI', () => {
  assert.match(workflow, /^  pull_request:\s+branches:\s+- main/m);
  assert.ok(workflow.includes("github.event.pull_request.head.repo.full_name == github.repository"));
  assert.ok(workflow.includes("github.head_ref == 'feat/mainnet-dynamic-fee-preview-checkout'"));
  assert.ok(workflow.includes("github.head_ref == 'feat/temporal-risk-and-workspace-economics'"));
  assert.ok(workflow.includes("github.head_ref == 'feat/cyber-defense-layered-playbooks'"));
  assert.ok(workflow.includes("github.head_ref == 'feat/pi-mainnet-network-insights'"));
  assert.ok(workflow.includes("github.head_ref == 'feat/workspace-plan-economics'"));
  assert.ok(workflow.includes("github.head_ref == 'feat/pfo-governance-pq-activation'"));
  assert.ok(workflow.includes("github.head_ref == 'feat/pfo-workspace-economics-panel'"));
  assert.ok(workflow.includes("github.head_ref == 'chore/release-2.0.18'"));
  assert.ok(workflow.includes("github.head_ref == 'fix/pi-mainnet-data-cache-staleness'"));
  assert.ok(workflow.includes("PULL_REQUEST_HEAD_SHA: ${{ github.event.pull_request.head.sha }}"));
  assert.ok(workflow.includes("PULL_REQUEST_HEAD_REF: ${{ github.event.pull_request.head.ref }}"));
  assert.ok(workflow.includes('DEPLOYMENT_TARGET="preview"'));
  assert.ok(workflow.includes('for attempt in $(seq 1 60); do'));
  assert.ok(workflow.includes('Waiting for exact-head Mainnet CI'));
  assert.ok(workflow.includes('Preview blocked: exact-head Mainnet CI completed'));
});

test('Mainnet Production runs only after successful exact-main CI completion or guarded manual dispatch', () => {
  assert.match(workflow, /^  workflow_dispatch:/m);
  assert.match(workflow, /^  workflow_run:/m);
  assert.doesNotMatch(workflow, /^  push:/m);
  assert.match(workflow, /github.event.workflow_run.conclusion == 'success'/);
  assert.match(workflow, /github.event.workflow_run.event == 'push'/);
  assert.match(workflow, /github.event.workflow_run.head_branch == 'main'/);
  assert.match(workflow, /github.event.workflow_run.head_repository.full_name == github.repository/);
  assert.doesNotMatch(workflow, /^  schedule:/m);
  assert.ok(!workflow.includes("      - '**'"));
  assert.ok(!workflow.includes("github.event_name == 'push' && github.ref_name != 'main'"));
  assert.ok(workflow.includes("github.event_name == 'workflow_dispatch' && inputs.deployment_target == 'preview'"));
  assert.ok(workflow.includes("github.event_name == 'workflow_dispatch'"));
  assert.ok(workflow.includes('Production dispatch is allowed only from main'));
  assert.ok(workflow.includes('github.event_name == \'workflow_dispatch\' && github.ref_name != \'main\'' ) === false);
  assert.ok(workflow.includes("this exact branch commit has no successful pull-request CI run"));
  assert.ok(workflow.includes("REQUESTED_TARGET: ${{ github.event_name == 'pull_request' && 'preview' || inputs.deployment_target || 'production' }}"));
});

test('Preview runs coalesce by branch ref and cancel superseded Preview jobs only; production workflow_run is never cancelled', () => {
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

test('Neural 4D Preview is allow-listed and smoke-tested behind Vercel protection without financial actions', () => {
  assert.ok(workflow.includes("github.head_ref == 'feat/neural4d-hermes-integration-20261210'"));
  assert.ok(workflow.includes('"${PULL_REQUEST_HEAD_REF}" != "feat/neural4d-hermes-integration-20261210"'));
  const start = workflow.indexOf('      - name: Smoke-test staged Preview through Vercel protection (read-only)');
  const end = workflow.indexOf('      - name: Smoke-test staged Production deployment before promotion', start);
  assert.ok(start >= 0 && end > start);
  const smoke = workflow.slice(start, end);
  assert.ok(smoke.includes('/portals/command-center'));
  assert.ok(smoke.includes('4D Neural Engine'));
  assert.ok(smoke.includes('/api/pi/feature-readiness'));
  assert.ok(smoke.includes('/api/pi/mainnet-heartbeat'));
  assert.ok(smoke.includes('read_only_simulation'));
  assert.ok(smoke.includes('simulation_only'));
  assert.ok(smoke.includes("transfers: 'disabled'"));
  assert.ok(!smoke.includes('/api/news'));
  assert.ok(!smoke.includes('payment-intent'));
});

test('production deployment accepts explicit owner-approved maintenance without enabling new sales', () => {
  assert.ok(workflow.includes("monthly.mode === 'maintenance_new_sales_paused'"));
  assert.ok(workflow.includes("monthly.subscriptionsMaintenance === true"));
  assert.ok(workflow.includes("monthly.newSalesEnabled === false"));
  assert.ok(workflow.includes("u2a.checkoutEnabled === false"));
  assert.ok(workflow.includes("u2a.paymentEvidenceStatus === 'verified'"));
  assert.ok(workflow.includes("u2a.ledgerAvailability === 'available'"));
  assert.ok(workflow.includes("u2a.completedMainnetPaymentRecorded === true"));
  assert.ok(workflow.includes("u2a.livePiBrowserTransactionVerified === true"));
  assert.ok(workflow.includes("u2a.missingRequirements.length === 1"));
  assert.ok(workflow.includes("Explicit owner approval to reopen new subscription sales"));
  assert.ok(workflow.includes("Restricted deployment accepted: private ledger and historical payment evidence are healthy; new sales remain paused pending explicit owner approval."));
  assert.match(workflow, /if \(databaseUnavailable\) \{[\s\S]*?\} else if \(ownerApprovalPaused\) \{[\s\S]*?\} else \{/);
});

test('production deployment allows an explicit restricted-mode database outage only while checkout and payment evidence remain disabled', () => {
  assert.match(workflow, /const databaseUnavailable = health\.status === 'operational_with_restricted_features'/);
  assert.ok(workflow.includes("health.services?.dataBackend === 'temporarily_unavailable'"));
  assert.ok(workflow.includes("['ledger_unavailable', 'disabled'].includes(health.services?.payments)"));
  assert.ok(workflow.includes("['ledger_unavailable', 'disabled'].includes(health.services?.subscriptions)"));
  assert.ok(workflow.includes("['temporarily_unavailable', 'disabled'].includes(monthly.mode)"));
  assert.ok(workflow.includes("u2a.paymentIntentLedgerFlag === false"));
  assert.ok(workflow.includes("u2a.entitlementLedgerFlag === false"));
  assert.ok(workflow.includes("paymentLedgerExplicitlyClosed"));
  assert.ok(workflow.includes("u2a.checkoutEnabled !== false"));
  assert.ok(workflow.includes("u2a.paymentIntentLedgerFlag !== false"));
  assert.ok(workflow.includes("u2a.entitlementLedgerFlag !== false"));
  assert.ok(workflow.includes("u2a.ledgerAvailability !== 'unavailable'"));
  assert.ok(workflow.includes("u2a.paymentEvidenceStatus !== 'unavailable'"));
  assert.ok(workflow.includes("u2a.completedMainnetPaymentRecorded !== false"));
  assert.ok(workflow.includes("u2a.livePiBrowserTransactionVerified !== false"));
  assert.ok(workflow.includes("Restricted deployment accepted: private Mainnet ledger unavailable; checkout and entitlement verification remain disabled."));
});

 
test('production smoke allows only the explicit empty news-cache timeout during confirmed Mainnet database outage', () => {
  assert.ok(workflow.includes('if [[ "${path}" == "/api/news" && "${code}" == "503" ]]'));
  assert.ok(workflow.includes("health.services?.dataBackend === 'temporarily_unavailable'"));
  assert.ok(workflow.includes("['ledger_unavailable', 'disabled'].includes(health.services?.payments)"));
  assert.ok(workflow.includes("['ledger_unavailable', 'disabled'].includes(health.services?.subscriptions)"));
  assert.ok(workflow.includes("news.status === 'unavailable'"));
  assert.ok(workflow.includes("news.observationFreshness === 'unavailable'"));
  assert.ok(workflow.includes("['NEWS_CACHE_READ_TIMEOUT', 'NEWS_CACHE_READ_HTTP_503'].includes(news.sourceError)"));
  assert.equal(workflow.split("['NEWS_CACHE_READ_TIMEOUT', 'NEWS_CACHE_READ_HTTP_503'].includes(news.sourceError)").length - 1, 2);
  assert.ok(!workflow.includes("news.sourceError === 'NEWS_CACHE_READ_TIMEOUT'"));
  assert.ok(workflow.includes("news.articles.length === 0"));
  assert.ok(workflow.includes('production-health-response'));
  assert.ok(workflow.includes('Post-promotion production smoke test failed for ${path}: HTTP ${code}.'));
});


test('Vercel Production revalidates the exact current main SHA immediately before alias promotion', () => {
  const start = workflow.indexOf('      - name: Promote the exact smoke-tested staged Production deployment');
  const end = workflow.indexOf('\n      - name:', start + 1);
  assert.ok(start >= 0 && end > start, 'Production promotion step exists');
  const step = workflow.slice(start, end);
  assert.ok(step.includes('GH_TOKEN: ${{ github.token }}'));
  assert.ok(step.includes('TARGET_SHA: ${{ steps.target.outputs.sha }}'));
  assert.ok(step.includes('node scripts/assert-current-main-sha.mjs'));
  assert.ok(step.indexOf('node scripts/assert-current-main-sha.mjs') < step.indexOf('vercel promote'));
});
