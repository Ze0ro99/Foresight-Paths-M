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
  assert.match(route, /loadFourDSnapshot\(network, cloudflareEnv\)/);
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
  assert.doesNotMatch(route, new RegExp('\\b(?:insert|update|delete)\\s*\\(', 'i'));
});

test('assistant route never uses process-local counters or mutates data', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  const helper = await read('../lib/abu-saiden-assistant.mjs');
  assert.doesNotMatch(route + helper, /RATE_WINDOWS|consumeAbuSaidenRateLimit/);
  assert.doesNotMatch(route, new RegExp('\\b(?:insert|update|delete)\\s*\\(', 'i'));
});

test('Workers AI is the preferred keyless provider and consumes a shared neuron reservation before inference', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  const helper = await read('../lib/abu-saiden-ai-budget.mjs');
  assert.match(route, /ABU_SAIDEN_WORKERS_AI_ENABLED/);
  assert.match(route, /cloudflareEnv\.AI/);
  assert.match(route, /workersAi\.run\(WORKERS_AI_MODEL/);
  assert.match(route, /chat_template_kwargs: \{ enable_thinking: false \}/);
  assert.match(route, /extractWorkersAiAnswer\(result\)/);
  assert.match(route, /reserveAbuSaidenAiBudget\(namespace\)/);
  const reserve = route.indexOf('const budget = workersAiReady ? await reserveAbuSaidenAiBudget(namespace) : null');
  const modelRun = route.indexOf('workersAi.run(WORKERS_AI_MODEL', reserve);
  assert.ok(reserve >= 0 && modelRun > reserve);
  assert.match(helper, /AI_BUDGET_OBJECT_NAME|OBJECT_NAME/);
  assert.match(helper, /stub\.reserveAiBudget\(\)/);
  assert.match(helper, /shared_ai_budget_unavailable/);
});

test('Workers AI uses no function tools, is bounded, and preserves the local fail-closed path', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  assert.match(route, /max_tokens: 360/);
  assert.match(route, /stream: false/);
  assert.match(route, /enable_thinking: false/);
  assert.doesNotMatch(route, /tools:\s*\[/);
  assert.match(route, /daily_neuron_budget_exhausted/);
  assert.match(route, /mode: 'local_fallback'/);
  assert.match(route, /ABU_SAIDEN_AI_ENABLED/);
});


test('local 4D handoff requires an explicit request, same-origin, and a verified Pi cookie session', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  const localGate = route.indexOf('if (!enabled || !sharedLimiterReady || !providerReady)');
  const localSnapshot = route.indexOf('parsed.value.include4DSnapshot === true', localGate);
  const origin = route.indexOf("request.headers.get('origin') === request.nextUrl.origin", localSnapshot);
  const readyGate = route.indexOf('if (!sharedLimiterReady)', origin);
  const activeNetwork = route.indexOf('const activeNetwork = resolveAbuSaidenNetwork(cloudflareEnv)', readyGate);
  const namespace = route.indexOf('resolveAbuSaidenLimiterNamespace(cloudflareEnv, activeNetwork)', activeNetwork);
  const open = route.indexOf('openPiAppStudioSession(localCookie, localSessionSecret)', namespace);
  const verify = route.indexOf('exchangePiAccessToken(localSession.sessionToken)', open);
  const uidMatch = route.indexOf('localIdentity.user.uid === localSession.uid', verify);
  const quota = route.indexOf('consumeAbuSaidenSharedRateLimit(localNamespace, localIdentity.user.uid)', uidMatch);
  const quotaAllowed = route.indexOf('if (localQuota.allowed)', quota);
  const readSnapshot = route.indexOf('loadFourDSnapshot(activeNetwork, cloudflareEnv)', quotaAllowed);
  const compose = route.indexOf('buildAbuSaidenLocal4DSnapshotAnswer', readSnapshot);
  assert.ok(localGate >= 0);
  assert.ok(localSnapshot > localGate);
  assert.ok(origin > localSnapshot);
  assert.ok(readyGate > origin);
  assert.ok(activeNetwork > readyGate);
  assert.ok(namespace > activeNetwork);
  assert.ok(open > namespace);
  assert.ok(verify > open);
  assert.ok(uidMatch > verify);
  assert.ok(quota > uidMatch);
  assert.ok(quotaAllowed > quota);
  assert.ok(readSnapshot > quotaAllowed);
  assert.ok(compose > readSnapshot);
  assert.match(route, /fourDSnapshotStatus,/);
  assert.match(route, /provider: null/);
});
