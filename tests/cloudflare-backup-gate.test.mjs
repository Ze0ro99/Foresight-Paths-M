import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflow = await readFile(new URL('../.github/workflows/cloudflare-workers-backup.yml', import.meta.url), 'utf8');
const secretSync = await readFile(new URL('../scripts/sync-vercel-secrets-to-cloudflare.sh', import.meta.url), 'utf8');
const piAuthRoute = await readFile(new URL('../app/api/pi/auth/route.ts', import.meta.url), 'utf8');
const piOAuthRoute = await readFile(new URL('../app/api/pi/oauth-auth/route.ts', import.meta.url), 'utf8');

test('Cloudflare backup runs diagnostics on raw pushes and promotes only after exact-SHA Mainnet CI succeeds', () => {
  assert.ok(workflow.includes('branches: [main]'));
  assert.ok(workflow.includes('workflow_dispatch:'));
  assert.ok(workflow.includes('workflow_run:'));
  assert.ok(workflow.includes('Foresight Paths Mainnet CI (bounded GDELT budget)'));
  assert.ok(workflow.includes('WORKFLOW_RUN_CONCLUSION'));
  assert.ok(workflow.includes('WORKFLOW_RUN_EVENT'));
  assert.ok(workflow.includes('WORKFLOW_RUN_HEAD_BRANCH'));
  assert.ok(workflow.includes('WORKFLOW_RUN_HEAD_SHA'));
  assert.ok(workflow.includes('WORKFLOW_RUN_HEAD_REPOSITORY'));
  assert.ok(workflow.includes('Push events are diagnostics only'));
  assert.ok(workflow.includes('echo "ready=false"'));
  assert.ok(workflow.includes('TARGET_SHA="${WORKFLOW_RUN_HEAD_SHA}"'));
  assert.ok(workflow.includes('head_sha=${TARGET_SHA}&event=push'));
  assert.ok(workflow.includes('for attempt in {1..120}'));
  assert.ok(workflow.includes('/commits/main'));
  assert.ok(workflow.includes('Skipping stale backup CI completion'));
  assert.ok(workflow.includes('Capture the single stable backup Production version for rollback'));
  assert.ok(workflow.includes('/workers/scripts/foresight-paths-mainnet-backup/deployments'));
  assert.ok(workflow.includes('PREVIOUS_VERSION_ID'));
  assert.ok(workflow.includes('wrangler rollback'));
  assert.ok(workflow.includes('exact-SHA Mainnet CI'));
  assert.ok(workflow.includes("steps.upstream.outputs.ready == 'true'"));
  assert.doesNotMatch(workflow, /PUSH_COMMIT_MESSAGE/);
  assert.ok(workflow.includes('  actions: read'));
  assert.ok(workflow.includes('GITHUB_REF_NAME') && workflow.includes('!= "main"'));
  assert.doesNotMatch(workflow, /CLOUDFLARE_BACKUP_DEPLOY_ENABLED/);
});

test('Cloudflare deployment validates provider credentials before any deployment step', () => {
  for (const name of ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'VERCEL_TOKEN']) {
    assert.ok(workflow.includes('secrets.' + name), 'Missing GitHub Actions secret binding for ' + name);
  }
  assert.match(workflow, /Check Cloudflare and Vercel credentials[\s\S]*?Required GitHub Actions secret/);
  assert.ok(workflow.indexOf('Check Cloudflare and Vercel credentials') < workflow.indexOf('Download exact Mainnet source archive'));
  assert.ok(workflow.indexOf('Check Cloudflare and Vercel credentials') < workflow.indexOf('Bootstrap the first Cloudflare Worker deployment'));
});

test('runtime credentials are injected from Vercel and the backup hostname owns a separate persistent session key', () => {
  assert.ok(workflow.includes('npx vercel env run --environment=production -- bash scripts/sync-vercel-secrets-to-cloudflare.sh'));
  assert.ok(workflow.indexOf('Detect whether the backup Worker already exists') < workflow.indexOf('Package Mainnet secrets directly from Vercel Production'));
  assert.ok(workflow.includes('CLOUDFLARE_WORKER_EXISTS: ' + '$' + '{{ steps.worker_state.outputs.exists }}'));
  for (const name of ['PI_APP_VALIDATION_KEY', 'SUPABASE_SECRET_KEY', 'GEMINI_API_KEY']) {
    assert.ok(workflow.includes('secrets.' + name), 'Missing optional GitHub Actions fallback binding for ' + name);
    assert.ok(workflow.includes('GH_FALLBACK_' + name), 'Missing fallback environment mapping for ' + name);
  }
  assert.doesNotMatch(workflow, /GH_FALLBACK_PI_APP_SESSION_SECRET/);
  assert.match(secretSync, /openssl rand -hex 48/);
  assert.match(secretSync, /unset PI_APP_SESSION_SECRET/);
  assert.match(secretSync, /::add-mask::/);
  assert.match(secretSync, /GITHUB_ENV/);
  assert.match(secretSync, /Vercel Production env run and Actions fallback/);
  assert.match(secretSync, /Ignoring invalid optional PI_APP_WALLET_ADDRESS because Mainnet payments are disabled/);
  assert.doesNotMatch(workflow, /Vercel CLI intentionally redacts sensitive Production values/);
});

test('Pi app and OAuth session cookies are host-only, so the workers.dev backup keeps an independent key', () => {
  const appCookieOptions = piAuthRoute.match(/response\.cookies\.set\(PI_APP_SESSION_COOKIE, encryptedSession, \{([\s\S]*?)\}\);/)?.[1] ?? '';
  const oauthCookieOptions = piOAuthRoute.match(/response\.cookies\.set\(PI_APP_SESSION_COOKIE, encryptedSession, \{([\s\S]*?)\}\);/)?.[1] ?? '';
  assert.ok(appCookieOptions.length > 0, 'Pi app session cookie options exist');
  assert.ok(oauthCookieOptions.length > 0, 'OAuth sign-in writes the canonical application session cookie');
  assert.ok(piOAuthRoute.includes('PI_OAUTH_SESSION_COOKIE'));
  assert.doesNotMatch(appCookieOptions, /domain\s*:/);
  assert.doesNotMatch(oauthCookieOptions, /domain\s*:/);
});

test('Cloudflare backup stays on an isolated hostname and is promoted only after candidate checks', () => {
  assert.match(workflow, /foresight-paths-mainnet-backup\.kamelkadah910\.workers\.dev/);
  assert.match(workflow, /Smoke-test isolated Worker candidate before production promotion/);
  assert.match(workflow, /Promote the exact smoke-tested Worker version to production/);
  assert.match(workflow, /Portal stays on the currently approved Vercel URL/);
  assert.match(workflow, /Smoke-test stable Cloudflare Worker after bootstrap or promotion/);
});

test('existing Worker session secrets are detected by name and only created when absent', () => {
  assert.match(workflow, /wrangler secret list --config wrangler\.mainnet-backup\.jsonc --name foresight-paths-mainnet-backup --format json/);
  assert.match(workflow, /CLOUDFLARE_SESSION_SECRET_EXISTS/);
  assert.match(secretSync, /CLOUDFLARE_SESSION_SECRET_EXISTS/);
  assert.match(secretSync, /Existing Worker had no session secret/);
  assert.match(secretSync, /Preserving the existing Cloudflare Worker session secret/);
});

test('Cloudflare backup candidate smoke retries only transient HTTP 409 propagation responses', () => {
  assert.match(workflow, /for attempt in \{1\.\.8\}; do/);
  assert.match(workflow, /if \[\[ "\$code" != "409" \]\]; then/);
  assert.match(workflow, /sleep 3/);
  assert.match(workflow, /if \[\[ "\$code" != "200" \]\]; then/);
  assert.match(workflow, /Candidate smoke test failed for \$\{route\}: HTTP \$\{code\}/);
});
