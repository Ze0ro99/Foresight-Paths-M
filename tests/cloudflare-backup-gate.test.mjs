import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflow = await readFile(new URL('../.github/workflows/cloudflare-workers-backup.yml', import.meta.url), 'utf8');
const secretSync = await readFile(new URL('../scripts/sync-vercel-secrets-to-cloudflare.sh', import.meta.url), 'utf8');

test('Cloudflare backup runs for workflow events, then explicitly gates on successful Mainnet CI', () => {
  assert.match(workflow, /if: github\\.event_name == 'workflow_dispatch' \\|\\| github\\.event_name == 'workflow_run'/);
  assert.match(workflow, /Verify successful Mainnet CI before enabling backup deployment[\\s\\S]*?UPSTREAM_CONCLUSION/);
  assert.match(workflow, /steps\\.upstream\\.outputs\\.ready == 'true'/);
  assert.doesNotMatch(workflow, /CLOUDFLARE_BACKUP_DEPLOY_ENABLED/);
});

test('Cloudflare deployment validates provider credentials before any deployment step', () => {
  for (const name of ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'VERCEL_TOKEN']) {
    assert.ok(workflow.includes(`secrets.${name}`), `Missing GitHub Actions secret binding for ${name}`);
  }
  assert.match(workflow, /Check Cloudflare and Vercel credentials[\\s\\S]*?Required GitHub Actions secret/);
  assert.ok(workflow.indexOf('Check Cloudflare and Vercel credentials') < workflow.indexOf('Download exact Mainnet source archive'));
  assert.ok(workflow.indexOf('Check Cloudflare and Vercel credentials') < workflow.indexOf('Bootstrap the first Cloudflare Worker deployment'));
});

test('runtime secrets are injected directly from Vercel Production with optional protected fallbacks', () => {
  assert.match(workflow, /vercel env run --environment=production -- bash scripts\\/sync-vercel-secrets-to-cloudflare\\.sh/);
  for (const name of ['PI_APP_SESSION_SECRET', 'PI_APP_VALIDATION_KEY', 'SUPABASE_SECRET_KEY', 'GEMINI_API_KEY']) {
    assert.ok(workflow.includes(`secrets.${name}`), `Missing optional GitHub Actions fallback binding for ${name}`);
    assert.ok(workflow.includes(`GH_FALLBACK_${name}`), `Missing fallback environment mapping for ${name}`);
  }
  assert.match(secretSync, /PI_APP_SESSION_SECRET} -lt 32/);
  assert.match(secretSync, /PI_APP_VALIDATION_KEY/);
  assert.match(secretSync, /::add-mask::/);
  assert.match(secretSync, /GITHUB_ENV/);
  assert.match(secretSync, /Vercel Production env run and Actions fallback/);
  assert.doesNotMatch(workflow, /Vercel CLI intentionally redacts sensitive Production values/);
});

test('Cloudflare backup stays on an isolated hostname and is promoted only after candidate checks', () => {
  assert.match(workflow, /foresight-paths-mainnet-backup\\.kamelkadah910\\.workers\\.dev/);
  assert.match(workflow, /Smoke-test isolated Worker candidate before production promotion/);
  assert.match(workflow, /Promote the exact smoke-tested Worker version to production/);
  assert.match(workflow, /Portal stays on the currently approved Vercel URL/);
  assert.match(workflow, /Smoke-test stable Cloudflare Worker after bootstrap or promotion/);
});
