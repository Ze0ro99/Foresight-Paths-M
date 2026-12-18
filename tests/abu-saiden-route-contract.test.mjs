import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('model-backed Abu Saiden uses OpenNext Worker bindings and the shared Durable Object client', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  assert.match(route, /getCloudflareContext/);
  assert.match(route, /resolveAbuSaidenNetwork/);
  assert.match(route, /resolveAbuSaidenLimiterNamespace/);
  assert.match(route, /consumeAbuSaidenSharedRateLimit/);
  assert.doesNotMatch(route, /consumeAbuSaidenRateLimit/);
});

test('model-backed requests require a same-origin browser request and a verified Pi session', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  assert.match(route, /request\.headers\.get\('origin'\) !== request\.nextUrl\.origin/);
  assert.match(route, /openPiAppStudioSession\(cookieValue, sessionSecret\)/);
  assert.match(route, /identity\.user\.uid !== session\.uid/);
});

test('missing or failing shared limiter returns before Gemini is constructed', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  const quotaStart = route.indexOf('const quota = await consumeAbuSaidenSharedRateLimit');
  const quotaGate = route.indexOf('if (!quota.allowed)', quotaStart);
  const providerStart = route.indexOf('new GoogleGenAI({ apiKey })');
  assert.ok(quotaStart >= 0);
  assert.ok(quotaGate > quotaStart);
  assert.ok(providerStart > quotaGate);
  assert.match(route, /quota\.reason === 'rate_limited' \? 429 : 503/);
});

test('4D snapshot is network-specific and includes only aggregate indexer telemetry', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  assert.match(route, /loadFourDSnapshot\(network\)/);
  assert.match(route, /successful_transaction_count/);
  assert.match(route, /failed_transaction_count/);
  assert.match(route, /last_record_count/);
  assert.match(route, /initial_window_seeded/);
  assert.match(route, /enabledSourceSampleCount: sourceRows\.length/);
  assert.match(route, /sampled and capped at 30/);
});
