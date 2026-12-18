import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('model-backed assistant path requires a same-origin request and a verified Pi identity', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  assert.match(route, /request\.headers\.get\('origin'\) !== request\.nextUrl\.origin/);
  assert.match(route, /openPiAppStudioSession\(cookieValue, sessionSecret\)/);
  assert.match(route, /exchangePiAccessToken\(session\.sessionToken\)/);
  assert.match(route, /identity\.user\.uid !== session\.uid/);
});

test('AI activation gates and provider key are read from the live Worker environment', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  assert.match(route, /await getCloudflareContext\(\{ async: true \}\)/);
  assert.match(route, /getRuntimeSetting\(cloudflareEnv, 'ABU_SAIDEN_AI_ENABLED', cloudflareContextAvailable\)/);
  assert.match(route, /getRuntimeSetting\(cloudflareEnv, 'GEMINI_FREE_TIER_CONFIRMED', cloudflareContextAvailable\)/);
  assert.match(route, /getRuntimeSetting\(cloudflareEnv, 'ABU_SAIDEN_SHARED_LIMITER_READY', cloudflareContextAvailable\)/);
  assert.match(route, /getRuntimeSetting\(cloudflareEnv, 'GEMINI_API_KEY', cloudflareContextAvailable\)/);
});

test('shared quota and network checks happen before Gemini construction', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  const networkStart = route.indexOf('const network = resolveAbuSaidenNetwork');
  const quotaStart = route.indexOf('const quota = await consumeAbuSaidenSharedRateLimit');
  const gateStart = route.indexOf('if (!quota.allowed)', quotaStart);
  const providerStart = route.indexOf('new GoogleGenAI({ apiKey })');
  assert.ok(networkStart >= 0);
  assert.ok(quotaStart > networkStart);
  assert.ok(gateStart > quotaStart);
  assert.ok(providerStart > gateStart);
  assert.match(route, /quota\.reason === 'rate_limited' \? 429 : 503/);
  assert.match(route, /network_configuration_invalid/);
});

test('4D data is selected by validated network and contains bounded aggregate metadata only', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  const helper = await read('../lib/abu-saiden-assistant.mjs');
  assert.match(route, /loadFourDSnapshot\(network\)/);
  assert.match(route, /expectedHost/);
  assert.match(route, /zbnhrfndkonltgvwsiev\.supabase\.co/);
  assert.match(route, /mlrbbnjoczpfmbgewgrm\.supabase\.co/);
  assert.match(route, /successful_transaction_count/);
  assert.match(route, /failed_transaction_count/);
  assert.match(route, /last_record_count/);
  assert.match(route, /initial_window_seeded/);
  assert.match(route, /enabledSourceSampleCount: sourceRows\.length/);
  assert.match(route, /sampled and capped at 30/);
  assert.match(helper, /foresight\.neural4d\.snapshot\.v1/);
  assert.match(helper, /successfulTransactions: safeCount\(ledger\.successfulTransactions\)/);
  assert.match(helper, /failedTransactions: safeCount\(ledger\.failedTransactions\)/);
  assert.doesNotMatch(route, /owner_pi_uid|payment_id|receiving_wallet_address|wallet_seed/i);
});

test('assistant route never uses process-local counters or mutates data', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  const helper = await read('../lib/abu-saiden-assistant.mjs');
  assert.doesNotMatch(route + helper, /RATE_WINDOWS|consumeAbuSaidenRateLimit/);
  assert.doesNotMatch(route, /insert\\(|update\\(|delete\\(|payment|wallet signing|entitlement write/i);
});
