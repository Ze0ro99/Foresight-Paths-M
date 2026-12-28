import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const limiterConfig = readJson('../wrangler.abu-saiden-limiter.jsonc');
const primaryConfig = readJson('../wrangler.jsonc');
const backupConfig = readJson('../wrangler.mainnet-backup.jsonc');
const limiterWorker = readFileSync(new URL('../workers/abu-saiden-limiter.ts', import.meta.url), 'utf8');
const provisionWorkflow = readFileSync(new URL('../.github/workflows/cloudflare-abu-saiden-limiter-provision.yml', import.meta.url), 'utf8');
const assistantRoute = readFileSync(new URL('../app/api/abu-saiden/route.ts', import.meta.url), 'utf8');
const sharedLimiter = readFileSync(new URL('../lib/abu-saiden-shared-limiter.mjs', import.meta.url), 'utf8');

test('limiter Worker has no public workers.dev or version-preview endpoint', () => {
  assert.equal(limiterConfig.name, 'foresight-abu-saiden-limiter');
  assert.equal(limiterConfig.main, 'workers/abu-saiden-limiter.ts');
  assert.equal(limiterConfig.workers_dev, false);
  assert.equal(limiterConfig.preview_urls, false);
  assert.equal(limiterConfig.observability.enabled, false);
});

test('limiter Worker exports only the default entrypoint and two isolated SQLite classes', () => {
  assert.deepEqual(Object.keys(limiterConfig.exports).sort(), [
    'AbuSaidenMainnetRateLimiter',
    'AbuSaidenTestnetRateLimiter',
    'default',
  ]);
  assert.equal(limiterConfig.exports.default.type, 'worker');
  assert.equal(limiterConfig.exports.AbuSaidenMainnetRateLimiter.type, 'durable-object');
  assert.equal(limiterConfig.exports.AbuSaidenMainnetRateLimiter.storage, 'sqlite');
  assert.equal(limiterConfig.exports.AbuSaidenTestnetRateLimiter.type, 'durable-object');
  assert.equal(limiterConfig.exports.AbuSaidenTestnetRateLimiter.storage, 'sqlite');
  assert.equal('migrations' in limiterConfig, false, 'declarative exports and legacy migrations must not be mixed');
});

test('Mainnet primary and backup share the external Mainnet namespace while Preview uses isolated Testnet', () => {
  const primaryBinding = primaryConfig.durable_objects.bindings.find((binding) => binding.name === 'ABU_SAIDEN_RATE_LIMITER');
  const backupBinding = backupConfig.durable_objects.bindings.find((binding) => binding.name === 'ABU_SAIDEN_RATE_LIMITER');
  const previewBinding = primaryConfig.previews.durable_objects.bindings.find((binding) => binding.name === 'ABU_SAIDEN_RATE_LIMITER');

  assert.deepEqual(primaryBinding, {
    name: 'ABU_SAIDEN_RATE_LIMITER',
    class_name: 'AbuSaidenMainnetRateLimiter',
    script_name: 'foresight-abu-saiden-limiter',
  });
  assert.deepEqual(backupBinding, primaryBinding, 'Primary and backup must share the same Mainnet Durable Object namespace.');
  assert.deepEqual(previewBinding, {
    name: 'ABU_SAIDEN_RATE_LIMITER',
    class_name: 'AbuSaidenTestnetRateLimiter',
    script_name: 'foresight-abu-saiden-limiter',
  });
});

test('assistant route consumes shared quota using a SHA-256 pseudonym and fails closed when the binding is unavailable', () => {
  assert.match(assistantRoute, /getCloudflareContext\(\{ async: true \}\)/);
  assert.match(assistantRoute, /consumeAbuSaidenSharedRateLimit/);
  assert.match(assistantRoute, /resolveAbuSaidenNetwork/);
  assert.match(assistantRoute, /resolveAbuSaidenLimiterNamespace/);
  assert.match(sharedLimiter, /createHash\('sha256'\)/);
  assert.match(sharedLimiter, /ABU_SAIDEN_RATE_LIMITER/);
  assert.match(sharedLimiter, /stub\.consume\(\)/);
  assert.match(assistantRoute, /shared_limiter_unavailable/);
  assert.match(assistantRoute, /cloudflareContextAvailable/);
  assert.doesNotMatch(assistantRoute, /consumeAbuSaidenRateLimit/);
});

test('AI gates remain disabled until runtime and privacy acceptance completes', () => {
  for (const name of [
    'ABU_SAIDEN_AI_ENABLED',
    'ABU_SAIDEN_WORKERS_AI_ENABLED',
    'GEMINI_FREE_TIER_CONFIRMED',
    'ABU_SAIDEN_SHARED_LIMITER_READY',
  ]) {
    assert.equal(primaryConfig.vars[name], 'false');
    assert.equal(primaryConfig.previews.vars[name], 'false');
    assert.equal(backupConfig.vars[name], 'false');
  }
});

test('Durable Object quota methods keep only counters and have no identity or prompt storage', () => {
  assert.match(limiterWorker, /CREATE TABLE IF NOT EXISTS abu_saiden_quota/);
  assert.match(limiterWorker, /minute_window INTEGER NOT NULL/);
  assert.match(limiterWorker, /minute_count INTEGER NOT NULL/);
  assert.match(limiterWorker, /day_window INTEGER NOT NULL/);
  assert.match(limiterWorker, /day_count INTEGER NOT NULL/);
  assert.match(limiterWorker, /updated_at_ms INTEGER NOT NULL/);
  assert.match(limiterWorker, /CREATE TABLE IF NOT EXISTS abu_saiden_ai_budget/);
  assert.match(limiterWorker, /reserved_neurons INTEGER NOT NULL/);
  const healthMethodStart = limiterWorker.indexOf('  health():');
  const healthMethodEnd = limiterWorker.indexOf('\n  }\n}\n\n// Mainnet Primary', healthMethodStart);
  assert.ok(healthMethodStart >= 0 && healthMethodEnd > healthMethodStart);
  const healthMethod = limiterWorker.slice(healthMethodStart, healthMethodEnd);
  assert.match(healthMethod, /sqlite_master/);
  assert.match(healthMethod, /abu_saiden_quota/);
  assert.match(healthMethod, /abu_saiden_ai_budget/);
  assert.doesNotMatch(healthMethod, /INSERT|UPDATE|DELETE|consume\(|reserveAiBudget/);
  assert.match(limiterWorker, /reserveAiBudget\(\)/);
  assert.match(limiterWorker, /ABU_SAIDEN_AI_BUDGET\.dailyNeurons/);
  assert.match(limiterWorker, /ABU_SAIDEN_AI_BUDGET\.reservePerRequest/);
  assert.doesNotMatch(limiterWorker, /INSERT INTO[^;]*(uid|username|wallet|prompt|question|response)/i);
  assert.match(limiterWorker, /export class AbuSaidenMainnetRateLimiter/);
  assert.match(limiterWorker, /export class AbuSaidenTestnetRateLimiter/);
  assert.match(limiterWorker, /status: 404/);
  const consumeStart = limiterWorker.indexOf('  consume(): ConsumeResult {');
  const healthStart = limiterWorker.indexOf('  health():', consumeStart);
  assert.ok(consumeStart >= 0 && healthStart > consumeStart);
  assert.doesNotMatch(limiterWorker.slice(consumeStart, healthStart), /\bawait\b/);
});

test('namespace provisioning is manual, Free-plan-confirmed and main-branch-only', () => {
  assert.match(provisionWorkflow, /workflow_run:/);
  assert.match(provisionWorkflow, /Foresight Paths Mainnet CI \(bounded GDELT budget\)/);
  assert.match(provisionWorkflow, /github.event.workflow_run.conclusion == 'success'/);
  assert.match(provisionWorkflow, /github.event.workflow_run.head_branch == 'main'/);
  assert.match(provisionWorkflow, /git init --object-format=sha256/);
  assert.match(provisionWorkflow, /git fetch --no-tags --depth=2 origin/);
  assert.ok(provisionWorkflow.includes('SOURCE_BRANCH: ${{ github.event.workflow_run.head_branch || github.ref_name }}'));
  assert.match(provisionWorkflow, /git rev-parse HEAD/);
  assert.match(provisionWorkflow, /Skipping stale limiter deployment/);
  assert.match(provisionWorkflow, /workflow_dispatch:/);
  assert.match(provisionWorkflow, /confirm_free_tier:/);
  assert.match(provisionWorkflow, /type: boolean/);
  assert.match(provisionWorkflow, /default: false/);
  assert.match(provisionWorkflow, /github\.ref == 'refs\/heads\/main' && inputs\.confirm_free_tier == true/);
  assert.match(provisionWorkflow, /wrangler deploy --config wrangler\.abu-saiden-limiter\.jsonc --dry-run/);
  assert.match(provisionWorkflow, /wrangler deploy --config wrangler\.abu-saiden-limiter\.jsonc/);
  assert.doesNotMatch(provisionWorkflow, /wrangler (?:dev|publish)\b/);
});
