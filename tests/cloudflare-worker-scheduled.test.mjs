import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const worker = await readFile(new URL('../cloudflare-worker.ts', import.meta.url), 'utf8');

test('OpenNext custom entrypoint forwards HTTP fetch and exports scheduled()', () => {
  assert.match(worker, /from ["']\.\/\.open-next\/worker\.js["']/);
  assert.match(worker, /export\s+async\s+function\s+fetchRequest\s*\(/);
  assert.match(worker, /handlePublicDataRequest/);
  assert.match(worker, /fetch:\s*fetchRequest/);
  assert.match(worker, /export\s+async\s+function\s+scheduled\s*\(/);
  assert.match(worker, /context\.waitUntil\(Promise\.allSettled/);
  assert.match(worker, /refreshAll\(service, controller\)/);
});

test('Cron refresh skips sandbox and calls the existing application refresh routes', () => {
  assert.match(worker, /env\.PI_SANDBOX_MODE === "true"/);
  assert.match(worker, /env\.PI_MAINNET_APP_ENABLED !== "true"/);
  assert.match(worker, /WORKER_SELF_REFERENCE/);
  assert.match(worker, /["']\/api\/news["']/);
  assert.match(worker, /["']\/api\/global-sense["']/);
  assert.doesNotMatch(worker, /SUPABASE_SECRET_KEY|PI_APP_SESSION_SECRET|GEMINI_API_KEY/);
});

test('scheduled Mainnet indexing is gated away from Preview and the backup Worker', async () => {
  const source = await readFile(new URL('../cloudflare-worker.ts', import.meta.url), 'utf8');
  const primary = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const backup = await readFile(new URL('../wrangler.mainnet-backup.jsonc', import.meta.url), 'utf8');

  assert.match(source, /PI_HORIZON_D1_INDEXER_ENABLED !== "true"/);
  assert.match(source, /PI_NETWORK !== "Pi Network"/);
  assert.match(source, /refreshPiMainnetD1Index\(env, controller\)/);
  const primaryConfig = JSON.parse(primary);
  const backupConfig = JSON.parse(backup);
  assert.deepEqual(primaryConfig.triggers?.crons, ['*/30 * * * *']);
  assert.equal(primaryConfig.vars.PI_HORIZON_D1_INDEXER_ENABLED, 'true');
  assert.equal(primaryConfig.previews.vars.PI_HORIZON_D1_INDEXER_ENABLED, 'false');
  assert.equal(backupConfig.vars.PI_HORIZON_D1_INDEXER_ENABLED, 'false');
});


test('public data is served only through the dedicated PUBLIC_DB binding', () => {
  assert.match(worker, /url\.pathname === "\/api\/public-data"/);
  assert.match(worker, /handlePublicDataRequest\(request, env\.PUBLIC_DB\)/);
  assert.match(worker, /return handler\.fetch\(request, env, context\)/);
  assert.match(worker, /PI_HORIZON_D1_INDEXER_ENABLED/);
  assert.match(worker, /refreshPiMainnetD1Index\(env, controller\)/);
});

test('public-cache auto-refresh is enabled on the scheduled Primary Mainnet Worker only', async () => {
  const source = await readFile(new URL('../cloudflare-worker.ts', import.meta.url), 'utf8');
  const config = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  const backup = JSON.parse(await readFile(new URL('../wrangler.mainnet-backup.jsonc', import.meta.url), 'utf8'));
  const refresh = await readFile(new URL('../lib/public-data-refresh.mjs', import.meta.url), 'utf8');
  assert.match(source, /PUBLIC_CACHE_AUTO_REFRESH_ENABLED === "true"/);
  assert.match(source, /await isPublicCacheSchemaReady\(env\.PUBLIC_DB\)/);
  assert.match(source, /scheduled-public-cache.*schema is not ready/);
  assert.match(source, /refreshPublicCache\(env\.PUBLIC_DB/);
  assert.equal(config.vars.PUBLIC_CACHE_AUTO_REFRESH_ENABLED, 'true');
  assert.equal(config.previews.vars.PUBLIC_CACHE_AUTO_REFRESH_ENABLED, 'false');
  assert.deepEqual(config.triggers?.crons, ['*/30 * * * *']);
  assert.equal(backup.triggers?.crons, undefined);
  assert.notEqual(backup.vars?.PUBLIC_CACHE_AUTO_REFRESH_ENABLED, 'true');
  assert.match(refresh, /MAX_NEWS_ROWS = 100/);
  assert.match(refresh, /MAX_D1_BATCH_ROWS = 49/);
  assert.doesNotMatch(refresh, /\bDELETE\s+FROM\b|\bTRUNCATE\b|\bDROP\s+TABLE\b/i);
});
