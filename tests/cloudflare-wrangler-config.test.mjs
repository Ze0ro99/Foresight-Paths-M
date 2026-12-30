import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const mainWorker = readJson('../wrangler.jsonc');
const backupWorker = readJson('../wrangler.mainnet-backup.jsonc');
const previewMigrations = readJson('../wrangler.preview-migrations.jsonc');
const publicCachePreview = readJson('../wrangler.public-cache-preview.jsonc');
const backupWorkflow = readFileSync(new URL('../.github/workflows/cloudflare-workers-backup.yml', import.meta.url), 'utf8');
const primaryWorkflow = readFileSync(new URL('../.github/workflows/cloudflare-workers-primary-deploy.yml', import.meta.url), 'utf8');
const vercelWorkflow = readFileSync(new URL('../.github/workflows/vercel-prebuilt-deploy.yml', import.meta.url), 'utf8');
const ciWorkflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
const previewWorkflow = readFileSync(new URL('../.github/workflows/cloudflare-preview.yml', import.meta.url), 'utf8');
const runtimeSecretSync = readFileSync(new URL('../scripts/sync-vercel-secrets-to-cloudflare.sh', import.meta.url), 'utf8');

test('main Cloudflare Worker exposes the Workers AI binding without enabling its provider gate', () => {
  assert.deepEqual(mainWorker.ai, { binding: 'AI' });
  assert.deepEqual(backupWorker.ai, { binding: 'AI' });
  assert.equal(mainWorker.vars.ABU_SAIDEN_WORKERS_AI_ENABLED, 'false');
  assert.equal(mainWorker.previews.vars.ABU_SAIDEN_WORKERS_AI_ENABLED, 'false');
  assert.equal(backupWorker.vars.ABU_SAIDEN_WORKERS_AI_ENABLED, 'false');
});

test('main Cloudflare Worker has the expected identity and Preview configuration', () => {
  assert.equal(mainWorker.name, 'foresight-paths-m');
  assert.ok(mainWorker.compatibility_flags.includes('fetch_redirect_error'));
  assert.ok(backupWorker.compatibility_flags.includes('fetch_redirect_error'));
  assert.equal(mainWorker.vars.PI_HORIZON_D1_INDEXER_ENABLED, 'true');
  assert.equal(mainWorker.previews.vars.PI_HORIZON_D1_INDEXER_ENABLED, 'false');
  assert.equal(backupWorker.vars.PI_HORIZON_D1_INDEXER_ENABLED, 'false');
  assert.equal(mainWorker.main, 'cloudflare-worker.ts');
  assert.deepEqual(mainWorker.triggers, { crons: ['*/30 * * * *'] });
  assert.match(primaryWorkflow, /Ensure the primary Worker Cron schedule remains configured/);
  assert.match(primaryWorkflow, /--request PUT/);
  assert.match(primaryWorkflow, /primary-worker-schedules-verify/);
  assert.doesNotMatch(backupWorkflow, /workers\/scripts\/foresight-paths-mainnet-backup\/schedules/);
  assert.equal(mainWorker.keep_vars, false, 'only committed Wrangler vars may be deployed');
  assert.equal(mainWorker.previews.vars.PI_MAINNET_APP_ENABLED, 'false');
  assert.equal(mainWorker.previews.vars.PI_NETWORK, 'Pi Testnet');
  assert.equal(mainWorker.previews.vars.PI_SANDBOX_MODE, 'true');
  assert.equal(mainWorker.previews.vars.NEXT_PUBLIC_PI_SANDBOX_MODE, 'true');
  assert.equal(mainWorker.previews.vars.PI_PAYMENTS_ENABLED, 'false');
  assert.equal(mainWorker.previews.vars.PI_MAINNET_PAYMENTS_ENABLED, 'false');
  assert.equal(mainWorker.previews.vars.PI_D1_PAYMENT_LEDGER_ENABLED, 'false');
  assert.equal(mainWorker.previews.vars.PI_PAYMENT_INTENT_LEDGER_READY, 'false');
  assert.equal(mainWorker.previews.vars.PI_ENTITLEMENT_LEDGER_ENABLED, 'false');
  assert.equal(mainWorker.previews.vars.PI_MAINNET_PAYMENTS_APPROVED, 'false');
  assert.equal(mainWorker.previews.vars.PLATFORM_FEE_BPS, '0');
  assert.equal(mainWorker.previews.vars.SUPABASE_URL, 'https://mlrbbnjoczpfmbgewgrm.supabase.co');
  assert.equal(mainWorker.previews.vars.NEXT_PUBLIC_SUPABASE_URL, 'https://mlrbbnjoczpfmbgewgrm.supabase.co');
  assert.notEqual(mainWorker.previews.vars.SUPABASE_URL, mainWorker.vars.SUPABASE_URL);
  assert.notEqual(mainWorker.previews.vars.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, mainWorker.vars.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  assert.equal(mainWorker.previews.vars.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, 'sb_publishable_ODM5FyObpvsoo28oLBGwLw_9NdeCvZs');
  assert.equal(mainWorker.previews.services, undefined);
  assert.equal(mainWorker.services[0].service, 'foresight-paths-m');
  assert.equal(mainWorker.assets.run_worker_first, false, 'static assets must bypass Worker invocation on the Free plan');
});

test('the existing Mainnet backup Worker configuration remains isolated and unchanged in identity', () => {
  assert.equal(backupWorker.name, 'foresight-paths-mainnet-backup');
  assert.equal(backupWorker.keep_vars, false, 'backup dashboard-only vars must not persist');
  assert.equal(backupWorker.vars.NEXT_PUBLIC_SITE_URL, 'https://foresight-paths-mainnet-backup.kamelkadah910.workers.dev');
  assert.equal(backupWorker.services[0].service, 'foresight-paths-mainnet-backup');
  assert.equal(backupWorker.assets.run_worker_first, false, 'backup static assets must bypass Worker invocation');
});

test('Abu Saiden model activation gates are explicitly disabled on primary, backup, and Preview Workers', () => {
  const gateNames = [
    'ABU_SAIDEN_AI_ENABLED',
    'ABU_SAIDEN_WORKERS_AI_ENABLED',
    'GEMINI_FREE_TIER_CONFIRMED',
    'ABU_SAIDEN_SHARED_LIMITER_READY',
  ];
  for (const name of gateNames) {
    assert.equal(mainWorker.vars[name], 'false', 'primary Mainnet gate ' + name);
    assert.equal(mainWorker.previews.vars[name], 'false', 'Testnet Preview gate ' + name);
    assert.equal(backupWorker.vars[name], 'false', 'backup Mainnet gate ' + name);
  }
});

test('main and backup deployments do not retain dashboard-only plaintext variables', () => {
  assert.doesNotMatch(primaryWorkflow, /--keep-vars/);
  assert.doesNotMatch(backupWorkflow, /--keep-vars/);
});

test('main and backup Workers redact query strings from Observability telemetry', () => {
  assert.equal(mainWorker.observability.redact_query_string, true);
  assert.equal(backupWorker.observability.redact_query_string, true);
});

test('Cloudflare backup automation explicitly uses its dedicated Wrangler config', () => {
  assert.match(backupWorkflow, /test -f wrangler\.mainnet-backup\.jsonc/);
  assert.match(backupWorkflow, /opennextjs-cloudflare build --config wrangler\.mainnet-backup\.jsonc/);
  assert.match(backupWorkflow, /wrangler secret list --config wrangler\.mainnet-backup\.jsonc/);
  assert.match(backupWorkflow, /wrangler deploy --config wrangler\.mainnet-backup\.jsonc/);
  assert.match(backupWorkflow, /wrangler versions upload --config wrangler\.mainnet-backup\.jsonc/);
  assert.match(backupWorkflow, /wrangler versions deploy --config wrangler\.mainnet-backup\.jsonc/);
  assert.match(backupWorkflow, /\.vars \| to_entries\[\] \| \[\.key, \.value\] \| @tsv' wrangler\.mainnet-backup\.jsonc/);
});

test('Wrangler-only changes do not trigger a Vercel application deployment', () => {
  assert.match(vercelWorkflow, /wrangler\*\.jsonc/);
});

test('Cloudflare uses the pinned OpenNext build without changing the normal Next.js build', () => {
  const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const packageLock = readJson('../package-lock.json');
  assert.equal(packageJson.scripts.build, 'next build');
  assert.equal(packageJson.scripts['build:cloudflare'], 'npm ci --include=dev && ./node_modules/.bin/opennextjs-cloudflare build');
  assert.equal(packageJson.dependencies['@opennextjs/cloudflare'], '1.20.19');
  assert.equal(packageJson.dependencies.wrangler, '4.172.1');
  assert.equal(packageJson.devDependencies['@opennextjs/cloudflare'], undefined);
  assert.equal(packageJson.devDependencies.wrangler, undefined);
  assert.equal(packageLock.packages[''].dependencies['@opennextjs/cloudflare'], '1.20.19');
  assert.equal(packageLock.packages[''].dependencies.wrangler, '4.172.1');
  assert.equal(packageLock.packages['node_modules/@opennextjs/cloudflare'].version, '1.20.19');
  assert.equal(packageLock.packages['node_modules/@opennextjs/cloudflare'].dev, undefined);
  assert.equal(packageLock.packages['node_modules/wrangler'].version, '4.172.1');
  assert.equal(packageJson.overrides.terser, '5.51.3');
});


test('pull requests and the resilience branch build local OpenNext artifacts without enabling Preview deployment', () => {
  assert.match(ciWorkflow, /Build OpenNext Worker artifacts locally \(no Preview deployment\)[\s\S]*?if: github\.event_name == 'pull_request' \|\| startsWith\(github\.ref, 'refs\/heads\/portal\/'\) \|\| github\.ref == 'refs\/heads\/fix\/mainnet-heartbeat-mcp-resilience-open-tools-20261211'[\s\S]*?run: npm run build:cloudflare/);
  assert.match(ciWorkflow, /Verify local OpenNext Worker artifacts[\s\S]*?test -s \.open-next\/worker\.js/);
  assert.match(ciWorkflow, /test -d \.open-next\/assets/);
  assert.match(ciWorkflow, /test -s \.open-next\/assets\/_headers/);
  assert.match(ciWorkflow, /wrangler deploy --outdir \.dry-run --dry-run/);
  assert.ok(ciWorkflow.includes('match = re.search(r"Total Upload:\\s*([0-9]+(?:\\.[0-9]+)?)\\s*(B|KiB|MiB|GiB)", output)'));
  assert.ok(ciWorkflow.includes('limit = 64 * 1024**2'));
});

test('Cloudflare static assets preserve security headers and cache immutable Next.js chunks', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  assert.match(headers, /X-Content-Type-Options:\s*nosniff/i);
  assert.match(headers, /Referrer-Policy:\s*strict-origin-when-cross-origin/i);
  assert.match(headers, /Strict-Transport-Security:\s*max-age=63072000/i);
  const generalRule = headers.split('/_next/static/*')[0];
  assert.doesNotMatch(generalRule, /Cache-Control:/i, 'avoid conflicting global cache directives');
  assert.match(headers, /\/_next\/static\/\*[\s\S]*?Cache-Control:\s*public,\s*max-age=31536000,\s*immutable/i);
  const middleware = readFileSync(new URL('../middleware.ts', import.meta.url), 'utf8');
  assert.match(middleware, /_next\/static/);
  assert.match(middleware, /_next\/image/);
});

test('primary Cloudflare entrypoint exports the scheduled handler required by the existing Cron trigger', () => {
  const worker = readFileSync(new URL('../cloudflare-worker.ts', import.meta.url), 'utf8');
  assert.ok(worker.includes('export async function scheduled('));
  assert.ok(worker.includes('WORKER_SELF_REFERENCE'));
  assert.ok(worker.includes('env.PI_SANDBOX_MODE === "true"'));
  assert.ok(worker.includes('env.PI_MAINNET_APP_ENABLED !== "true"'));
  assert.ok(worker.includes('export async function fetchRequest('));
  assert.ok(worker.includes('handlePublicDataRequest(request, env.PUBLIC_DB)'));
  assert.ok(worker.includes('return handler.fetch(request, env, context)'));
  assert.ok(worker.includes('const worker = { fetch: fetchRequest, scheduled }'));
  assert.ok(worker.includes('export default worker'));
});

test('Cloudflare Preview refreshes package-lock overrides before the OpenNext npm ci build', () => {
  const refreshStep = previewWorkflow.indexOf('name: Refresh lockfile for package security overrides');
  const buildStep = previewWorkflow.indexOf('name: Build the exact OpenNext Worker artifact');
  assert.ok(refreshStep >= 0, 'Preview refreshes package-lock metadata for security overrides');
  assert.ok(buildStep > refreshStep, 'lockfile refresh runs before the build that invokes npm ci');
  assert.match(
    previewWorkflow.slice(refreshStep, buildStep),
    /npm install --package-lock-only --no-audit --no-fund --ignore-scripts/,
  );
});

test('Cloudflare Preview builds use a valid deterministic per-PR canonical origin', () => {
  assert.equal(mainWorker.previews.vars.NEXT_PUBLIC_SITE_URL, 'https://foresight-paths-m.kamelkadah910.workers.dev');
  assert.match(previewWorkflow, /NEXT_PUBLIC_SITE_URL: https:\/\/pr-\$\{\{ github\.event\.pull_request\.number \|\| inputs\.pr_number \}\}-foresight-paths-m\.kamelkadah910\.workers\.dev/);
  assert.ok(previewWorkflow.includes('test -n "${PR_NUMBER}"'));
  assert.ok(previewWorkflow.includes('workflow_dispatch:'));
  assert.ok(previewWorkflow.includes('actual_head_repo'));
  assert.ok(previewWorkflow.includes('actual_head_sha'));
  assert.ok(previewWorkflow.includes('actual_head_ref'));
  assert.ok(previewWorkflow.includes('actual_base'));
  assert.ok(previewWorkflow.includes('actual_state'));
  assert.ok(previewWorkflow.includes("github.event_name == 'workflow_dispatch'"));
  assert.ok(previewWorkflow.includes("github.event_name == 'pull_request'"));
});


test('Mainnet Production promotion is gated by successful Mainnet CI workflow_run or explicit manual dispatch', () => {
  for (const [name, workflow] of [['primary', primaryWorkflow], ['backup', backupWorkflow]]) {
    assert.ok(workflow.includes('branches: [main]'), name + ' retains raw push diagnostics');
    assert.ok(workflow.includes('workflow_dispatch:'), name + ' retains guarded manual dispatch');
    assert.ok(workflow.includes('workflow_run:'), name + ' deploys after completed Mainnet CI');
    assert.ok(workflow.includes('Foresight Paths Mainnet CI (bounded GDELT budget)'));
    assert.ok(workflow.includes('WORKFLOW_RUN_CONCLUSION'));
    assert.ok(workflow.includes('WORKFLOW_RUN_HEAD_SHA'));
    assert.ok(workflow.includes('WORKFLOW_RUN_HEAD_REPOSITORY'));
    assert.ok(workflow.includes('Push events are diagnostics only'));
    assert.ok(workflow.includes('/commits/main'), name + ' rejects stale CI completions');
    assert.ok(workflow.includes(name === 'primary' ? 'Skipping stale Mainnet CI completion' : 'Skipping stale backup CI completion'));
  }
  assert.ok(vercelWorkflow.includes('workflow_dispatch:'));
  assert.ok(vercelWorkflow.includes('workflow_run:'));
  assert.ok(vercelWorkflow.includes('github.event.workflow_run.conclusion == \'success\''));
  assert.ok(vercelWorkflow.includes('github.event.workflow_run.event == \'push\''));
  assert.ok(vercelWorkflow.includes('github.event.workflow_run.head_branch == \'main\''));
  assert.ok(vercelWorkflow.includes('github.event.workflow_run.head_repository.full_name == github.repository'));
  assert.ok(vercelWorkflow.includes('github.event_name == \'workflow_dispatch\''));
  assert.ok(!vercelWorkflow.includes('github.event.workflow_run.head_commit.message'));
  assert.ok(backupWorkflow.includes('Capture the single stable backup Production version for rollback'));
  assert.ok(backupWorkflow.includes('wrangler rollback'));
  assert.ok(backupWorkflow.includes('PREVIOUS_VERSION_ID: ${{ steps.previous.outputs.version_id }}'));
});

test('Primary and backup heartbeat smoke gates accept direct read-only Horizon without indexed history', () => {
  for (const [name, workflow] of [['primary', primaryWorkflow], ['backup', backupWorkflow]]) {
    const start = workflow.indexOf("const heartbeat = JSON.parse");
    const end = workflow.indexOf("Pi Mainnet heartbeat is read-only", start);
    assert.ok(start >= 0 && end > start, name + ' candidate heartbeat gate exists');
    const gate = workflow.slice(start, end);
    assert.ok(gate.includes("heartbeat.sourceMode === 'direct-horizon'"));
    assert.ok(gate.includes("heartbeat.source === 'Pi Mainnet Horizon direct read-only ledger'"));
    assert.ok(gate.includes("Number.isSafeInteger(protocolVersion)"));
    assert.ok(gate.includes("Number.isSafeInteger(sequence)"));
    assert.ok(gate.includes("freshSample") && gate.includes("freshLedger"));
    assert.ok(gate.includes("indexer.length === 0"));
    assert.ok(gate.includes("healthyIndexer"));
    assert.ok(gate.includes("directHorizon || healthyIndexer"));
    assert.ok(!gate.includes("indexer.length === 0 ||"));
  }
});

test('Mainnet deployment workflow guards use balanced GitHub expressions', () => {
  const expressionFor = (source) => source.match(/^\s+if:\s*(.*)$/m)?.[1] || '';
  const isBalanced = (expression) => {
    let depth = 0;
    let inSingleQuotedString = false;
    for (const character of expression) {
      if (character === "'") {
        inSingleQuotedString = !inSingleQuotedString;
        continue;
      }
      if (inSingleQuotedString) continue;
      if (character === '(') depth += 1;
      if (character === ')') {
        depth -= 1;
        if (depth < 0) return false;
      }
    }
    return depth === 0 && !inSingleQuotedString;
  };
  for (const [name, source] of [
    ['Vercel', vercelWorkflow],
    ['Cloudflare primary', primaryWorkflow],
    ['Cloudflare backup', backupWorkflow],
  ]) {
    assert.ok(isBalanced(expressionFor(source)), name + ' deployment condition has unbalanced parentheses or quotes');
  }
});

test('primary and backup Workers keep private and public D1 databases isolated', () => {
  const expectedMainnet = 'a39c54b0-10a4-4d04-aa8f-ef4e1c8d4900';
  const expectedMainnetBackup = '21f95b0e-4895-482f-9977-1fb51e20ace5';
  const expectedMainnetPreview = '893fbc23-93d0-4342-838b-b9c7480fe8cc';
  const expectedPublic = '78fb7912-0803-4cba-b562-79fb48ba75a2';
  const expectedPublicPreview = '9a3d97e9-91ef-44f5-b0ac-17104f184727';
  for (const [worker, expectedDatabaseId, expectedDatabaseName] of [
    [mainWorker, expectedMainnet, 'foresight-paths-mainnet-d1'],
    [backupWorker, expectedMainnetBackup, 'foresight-paths-mainnet-d1-independent-backup-20261226'],
  ]) {
    assert.equal(worker.d1_databases?.length, 2);
    const privateDb = worker.d1_databases.find(binding => binding.binding === 'DB');
    const publicDb = worker.d1_databases.find(binding => binding.binding === 'PUBLIC_DB');
    assert.equal(privateDb.database_name, expectedDatabaseName);
    assert.equal(privateDb.database_id, expectedDatabaseId);
    assert.equal(privateDb.migrations_dir, 'd1/migrations');
    assert.equal(privateDb.preview_database_id, expectedMainnetPreview);
    assert.equal(publicDb.database_name, 'foresight-mainnet-public-cache');
    assert.equal(publicDb.database_id, expectedPublic);
    assert.equal(publicDb.migrations_dir, 'd1/public-cache-migrations');
    assert.equal(publicDb.preview_database_id, expectedPublicPreview);
    assert.notEqual(publicDb.database_id, privateDb.database_id);
    assert.notEqual(publicDb.preview_database_id, privateDb.preview_database_id);
  }
  assert.equal(mainWorker.previews.d1_databases.length, 2);
  assert.equal(mainWorker.previews.d1_databases.find(binding => binding.binding === 'DB').database_id, expectedMainnetPreview);
  assert.equal(mainWorker.previews.d1_databases.find(binding => binding.binding === 'PUBLIC_DB').database_id, expectedPublicPreview);
  assert.equal(publicCachePreview.name, 'foresight-public-cache-preview');
  assert.equal(publicCachePreview.d1_databases.length, 1);
  assert.equal(publicCachePreview.d1_databases[0].binding, 'PUBLIC_DB');
  assert.equal(publicCachePreview.d1_databases[0].database_id, expectedPublicPreview);
  assert.equal(publicCachePreview.d1_databases[0].migrations_dir, 'd1/public-cache-migrations');
  assert.equal(previewMigrations.name, 'foresight-paths-preview-migrations');
  assert.equal(previewMigrations.d1_databases.length, 2);
  assert.equal(previewMigrations.d1_databases.find(binding => binding.binding === 'DB_PREVIEW').database_id, expectedMainnetPreview);
  assert.equal(previewMigrations.d1_databases.find(binding => binding.binding === 'PUBLIC_DB_PREVIEW').database_id, expectedPublicPreview);
  assert.equal(previewMigrations.d1_databases.find(binding => binding.binding === 'PUBLIC_DB_PREVIEW').migrations_dir, 'd1/public-cache-migrations');
  assert.equal(previewMigrations.d1_databases.some(binding => [expectedMainnet, expectedPublic].includes(binding.database_id)), false);
});

test('backup candidate is smoke-tested for read-only agents, disabled settlement and standby heartbeat before manual promotion', () => {
  assert.match(backupWorkflow, /Backup candidate read-only and financial safety gates passed/);
  assert.match(backupWorkflow, /agentWorkbench\?\.mode !== 'read_only_simulation'/);
  assert.match(backupWorkflow, /externalActionsEnabled !== false/);
  assert.match(backupWorkflow, /economy\.mode !== 'simulation_only'/);
  assert.match(backupWorkflow, /liveBalancesEnabled !== false/);
  assert.match(backupWorkflow, /transfersEnabled !== false/);
  assert.match(backupWorkflow, /piPaymentsEnabled !== false/);
  assert.match(backupWorkflow, /nativeRecurringSubscription !== false/);
  assert.match(backupWorkflow, /awaiting_indexer/);
  assert.match(backupWorkflow, /api\/pi\/mainnet-heartbeat/);
  assert.match(backupWorkflow, /Promote the exact smoke-tested Worker version to production/);
});

test('database binding rollout opens only owner-approved Premium sales and keeps service and AI gates fail-closed', () => {
  for (const worker of [mainWorker, backupWorker]) {
    assert.equal(worker.vars.PI_PAYMENTS_ENABLED, 'false');
    assert.equal(worker.vars.PI_MAINNET_PAYMENTS_ENABLED, undefined, 'the payment gate is managed as a secret, not a duplicate plaintext var');
    assert.equal(worker.vars.PI_D1_PAYMENT_LEDGER_ENABLED, 'false');
    assert.equal(worker.vars.PI_PAYMENT_INTENT_LEDGER_READY, 'true');
    assert.equal(worker.vars.PI_ENTITLEMENT_LEDGER_ENABLED, 'true');
    assert.equal(worker.vars.PI_MAINNET_PAYMENTS_APPROVED, 'true');
    assert.equal(worker.vars.PI_SUBSCRIPTIONS_MAINTENANCE, 'false');
    assert.equal(worker.vars.PI_NEW_SALES_OWNER_APPROVED, 'true');
    assert.equal(worker.vars.PI_LINK_INSPECTION_PAYMENTS_ENABLED, 'false');
    assert.equal(worker.vars.PI_D1_SERVICE_LEDGER_ENABLED, 'false');
    assert.equal(worker.vars.PI_SERVICE_FIVE_USE_PROMOTION_ENABLED, 'false');
    assert.equal(worker.vars.ABU_SAIDEN_AI_ENABLED, 'false');
    assert.equal(worker.vars.ABU_SAIDEN_WORKERS_AI_ENABLED, 'false');
  }
  assert.match(runtimeSecretSync, /optional=\(PINETWORK_API_KEY PI_APP_WALLET_ADDRESS PI_MAINNET_PAYMENTS_ENABLED\)/);
});


test('production and backup deploy workflows apply remote D1 migrations before rollout', () => {
  const assertions = [
    [primaryWorkflow, 'Apply idempotent D1 migrations to Mainnet before Worker rollout', 'wrangler d1 migrations apply DB --remote --force --config wrangler.jsonc'],
    [backupWorkflow, 'Apply idempotent D1 migrations to Mainnet before backup rollout', 'wrangler d1 migrations apply DB --remote --force --config wrangler.mainnet-backup.jsonc'],
    [previewWorkflow, 'Apply D1 migrations to the isolated Preview database only', 'wrangler d1 migrations apply DB_PREVIEW --remote --force --config wrangler.preview-migrations.jsonc'],
  ];
  for (const [workflow, label, command] of assertions) {
    const labelAt = workflow.indexOf(label);
    assert.notEqual(labelAt, -1, 'expected workflow step: ' + label);
    assert.ok(workflow.indexOf(command, labelAt) > labelAt, 'expected migration command after step: ' + label);
  }
});

test('D1 initial migration is repeatable and never drops or truncates production data', () => {
  const migration = readFileSync(new URL('../d1/migrations/0001_verified_only_mainnet_core.sql', import.meta.url), 'utf8');
  assert.ok(migration.includes('CREATE TABLE IF NOT EXISTS pi_payment_intents'));
  assert.ok(migration.includes('CREATE VIRTUAL TABLE IF NOT EXISTS obsidian_vault_fts'));
  assert.equal(migration.includes('DROP TABLE'), false);
  assert.equal(migration.includes('DROP INDEX'), false);
  assert.equal(migration.includes('DELETE FROM user_obsidian_notes'), false);
  assert.equal(migration.includes('DELETE FROM pi_financial_entries'), false);
  assert.ok(migration.includes('DELETE FROM obsidian_vault_fts'), 'the FTS5 shadow index must be kept in sync by the note update/delete triggers');
  assert.equal(/available_stroops|locked_stroops/i.test(migration), false);
  const createLines = migration.split(String.fromCharCode(10)).filter((line) =>
    line.startsWith('CREATE TABLE ') ||
    line.startsWith('CREATE VIRTUAL TABLE ') ||
    line.startsWith('CREATE INDEX ') ||
    line.startsWith('CREATE TRIGGER '),
  );
  assert.ok(createLines.length >= 30, 'expected a complete baseline schema');
  for (const line of createLines) {
    assert.ok(line.includes(' IF NOT EXISTS '), 'migration statement must be repeatable: ' + line);
  }
});

test('D1 verification evidence migration adds immutable proof tables and verified-only read models', () => {
  const migration = readFileSync(new URL('../d1/migrations/0002_verification_evidence.sql', import.meta.url), 'utf8');
  assert.ok(migration.includes('CREATE TABLE IF NOT EXISTS hazard_event_verifications'));
  assert.ok(migration.includes('CREATE TABLE IF NOT EXISTS pi_chain_record_verifications'));
  assert.ok(migration.includes('CREATE VIEW IF NOT EXISTS verified_hazard_events'));
  assert.ok(migration.includes('CREATE VIEW IF NOT EXISTS pi_chain_records_with_verification'));
  assert.ok(migration.includes('HAZARD_VERIFICATION_APPEND_ONLY'));
  assert.ok(migration.includes('PI_CHAIN_VERIFICATION_APPEND_ONLY'));
  assert.equal(migration.includes('DROP TABLE'), false);
  assert.equal(migration.includes('DELETE FROM'), false);
});

test('primary and backup Mainnet rollout workflows serialize shared D1 migrations', () => {
  assert.ok(primaryWorkflow.includes('group: foresight-mainnet-cloudflare-rollout'));
  assert.ok(backupWorkflow.includes('group: foresight-mainnet-cloudflare-rollout'));
});

test('D1 schema does not create a second competing migration-history table', () => {
  const migration = readFileSync(new URL('../d1/migrations/0001_verified_only_mainnet_core.sql', import.meta.url), 'utf8');
  assert.equal(migration.includes('CREATE TABLE IF NOT EXISTS schema_migrations'), false);
});

test('D1 Mainnet identity model allows a Pi UID without a linked wallet address', () => {
  const baseline = readFileSync(new URL('../d1/migrations/0001_verified_only_mainnet_core.sql', import.meta.url), 'utf8');
  assert.match(baseline, /wallet_address TEXT UNIQUE CHECK\(wallet_address IS NULL OR/);
  const migration = readFileSync(new URL('../d1/migrations/0003_identity_wallet_address_optional.sql', import.meta.url), 'utf8');
  assert.ok(migration.includes('CREATE TABLE d1_wallet_rebuild_guard'));
  assert.equal(migration.includes('CREATE TEMP TABLE'), false);
  assert.ok(migration.includes('SELECT COUNT(*) FROM pi_subscription_payments'));
  assert.ok(migration.includes('SELECT COUNT(*) FROM pi_subscription_entitlements'));
  assert.ok(migration.includes('INSERT INTO user_wallets_v2 (pi_uid,wallet_address,network,updated_at)'));
  assert.ok(migration.replaceAll(String.fromCharCode(10), ' ').includes('SELECT pi_uid,wallet_address,network,updated_at FROM user_wallets'));
  assert.ok(migration.includes('ALTER TABLE user_wallets_v2 RENAME TO user_wallets'));
  assert.ok(migration.includes('pi_entitlements_one_per_uid'));
  assert.equal(migration.includes('DELETE FROM'), false);
});


test('Production public-cache migration requires a separate explicit manual dispatch gate', () => {
  for (const workflow of [primaryWorkflow, backupWorkflow]) {
    assert.match(workflow, /apply_public_cache_migrations:[\s\S]*?default: false/);
    assert.match(workflow, /github\.event_name == 'workflow_dispatch' && inputs\.apply_public_cache_migrations == true/);
    assert.match(workflow, /github\.event_name != 'workflow_dispatch' \|\| inputs\.apply_public_cache_migrations != true/);
    assert.match(workflow, /wrangler d1 migrations apply PUBLIC_DB --remote --force/);
    assert.match(workflow, /Keep public-cache Production migrations disabled for automatic code promotions/);
  }
  assert.match(previewWorkflow, /wrangler d1 migrations apply PUBLIC_DB_PREVIEW --remote --force --config wrangler\.preview-migrations\.jsonc/);
});
