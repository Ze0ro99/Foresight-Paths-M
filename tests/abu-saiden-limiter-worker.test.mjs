import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import gateway, {
  buildLimiterSignaturePayload,
  isFreshTimestamp,
  isValidUserHash,
  verifyLimiterSignature,
} from '../workers/abu-saiden-limiter/src/index.mjs';

const secret = 'abcdef0123456789'.repeat(8);
const userHash = 'a'.repeat(64);
const nowSeconds = 1_797_000_000;

test('validates opaque user hashes and short-lived timestamps', () => {
  assert.equal(isValidUserHash(userHash), true);
  assert.equal(isValidUserHash('a'.repeat(63)), false);
  assert.equal(isValidUserHash('A'.repeat(64)), false);
  assert.equal(isFreshTimestamp(String(nowSeconds), nowSeconds), true);
  assert.equal(isFreshTimestamp(String(nowSeconds - 31), nowSeconds), false);
  assert.equal(isFreshTimestamp(String(nowSeconds + 31), nowSeconds), false);
  assert.equal(isFreshTimestamp('not-a-timestamp', nowSeconds), false);
});

test('verifies request HMAC and rejects altered identities or signatures', async () => {
  const timestamp = String(nowSeconds);
  const payload = buildLimiterSignaturePayload(timestamp, userHash);
  const signature = createHmac('sha256', secret).update(payload).digest('hex');
  assert.equal(await verifyLimiterSignature(secret, timestamp, userHash, signature), true);
  assert.equal(await verifyLimiterSignature(secret, timestamp, 'b'.repeat(64), signature), false);
  assert.equal(await verifyLimiterSignature('wrong-secret'.padEnd(64, 'x'), timestamp, userHash, signature), false);
  assert.equal(await verifyLimiterSignature(secret, timestamp, userHash, 'invalid'), false);
});

test('health is public but does not touch the Durable Object', async () => {
  let accessed = false;
  const response = await gateway.fetch(
    new Request('https://limiter.example/health'),
    { RATE_LIMITER: { idFromName() { accessed = true; return 'id'; }, get() { accessed = true; } } },
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
  assert.equal(accessed, false);
});

test('rejects unsigned requests before touching Durable Object storage', async () => {
  let accessed = false;
  const response = await gateway.fetch(
    new Request('https://limiter.example/v1/consume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userHash }),
    }),
    {
      ABU_SAIDEN_LIMITER_SECRET: secret,
      RATE_LIMITER: { idFromName() { accessed = true; return 'id'; }, get() { accessed = true; } },
    },
  );
  assert.equal(response.status, 401);
  assert.equal(accessed, false);
});

test('signed requests reach the single global Durable Object and return its decision', async () => {
  const timestamp = String(nowSeconds);
  const signature = createHmac('sha256', secret)
    .update(buildLimiterSignaturePayload(timestamp, userHash))
    .digest('hex');
  let objectName;
  let forwarded;
  const response = await gateway.fetch(
    new Request('https://limiter.example/v1/consume', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Abu-Timestamp': timestamp,
        'X-Abu-Signature': signature,
      },
      body: JSON.stringify({ userHash }),
    }),
    {
      ABU_SAIDEN_LIMITER_SECRET: secret,
      RATE_LIMITER: {
        idFromName(name) { objectName = name; return 'global-object-id'; },
        get(id) {
          assert.equal(id, 'global-object-id');
          return { async fetch(url, init) {
            forwarded = { url, body: init.body };
            return new Response(JSON.stringify({ allowed: true, minuteRemaining: 2 }), { status: 200 });
          } };
        },
      },
    },
  );
  assert.equal(response.status, 200);
  assert.equal(objectName, 'abu-saiden-mainnet-global-v1');
  assert.equal(forwarded.url, 'https://abu-saiden-rate-limiter.internal/consume');
  assert.equal(forwarded.body, JSON.stringify({ userHash }));
});

test('configuration declares a SQLite Durable Object and conservative ceilings', async () => {
  const configText = await readFile(new URL('../workers/abu-saiden-limiter/wrangler.jsonc', import.meta.url), 'utf8');
  const config = JSON.parse(configText);
  assert.equal(config.name, 'foresight-abu-saiden-limiter');
  assert.equal(config.durable_objects.bindings[0].class_name, 'AbuSaidenRateLimiter');
  assert.deepEqual(config.migrations[0].new_sqlite_classes, ['AbuSaidenRateLimiter']);
  const source = await readFile(new URL('../workers/abu-saiden-limiter/src/index.mjs', import.meta.url), 'utf8');
  assert.match(source, /GLOBAL_DAILY_LIMIT = 5_000/);
  assert.match(source, /USER_PER_MINUTE_LIMIT = 3/);
  assert.match(source, /USER_PER_DAY_LIMIT = 10/);
  assert.match(source, /transactionSync/);
  assert.match(source, /DELETE FROM user_usage/);
});
