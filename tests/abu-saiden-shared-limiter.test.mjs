import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  ABU_SAIDEN_LIMITER_ORIGIN,
  ABU_SAIDEN_LIMITER_PATH,
  consumeSharedAbuSaidenRateLimit,
} from '../lib/abu-saiden-shared-limiter.mjs';

const secret = '0123456789abcdef'.repeat(8);
const uid = 'pi-user-sensitive-id-should-not-leave-server';
const endpoint = ABU_SAIDEN_LIMITER_ORIGIN + ABU_SAIDEN_LIMITER_PATH;
const nowMs = Date.UTC(2026, 11, 18, 12, 0, 0);

test('signs only a pseudonymous HMAC identity and sends no raw Pi UID', async () => {
  let captured;
  const result = await consumeSharedAbuSaidenRateLimit({
    uid, secret, url: endpoint, nowMs,
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return new Response(JSON.stringify({
        allowed: true, minuteRemaining: 2, dailyRemaining: 9, globalRemaining: 4999,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });
  assert.equal(result.available, true);
  assert.equal(result.allowed, true);
  assert.equal(captured.url, endpoint);
  assert.equal(captured.init.method, 'POST');
  assert.doesNotMatch(captured.init.body, new RegExp(uid));
  assert.equal(captured.init.headers['X-Abu-Timestamp'], String(Math.floor(nowMs / 1000)));
  assert.match(captured.init.headers['X-Abu-Signature'], /^[a-f0-9]{64}$/);
  const body = JSON.parse(captured.init.body);
  const expectedHash = createHmac('sha256', secret).update('abu-saiden-user:v1:' + uid).digest('hex');
  assert.equal(body.userHash, expectedHash);
  const expectedSignature = createHmac('sha256', secret)
    .update('abu-saiden-request:v1\n' + captured.init.headers['X-Abu-Timestamp'] + '\n' + expectedHash)
    .digest('hex');
  assert.equal(captured.init.headers['X-Abu-Signature'], expectedSignature);
});

test('rejects unexpected limiter origins, paths, query strings and credentials before network access', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return new Response('{}'); };
  for (const url of [
    'https://attacker.example/v1/consume',
    ABU_SAIDEN_LIMITER_ORIGIN + '/admin',
    endpoint + '?debug=1',
    'https://user:pass@' + new URL(endpoint).host + ABU_SAIDEN_LIMITER_PATH,
    'http://' + new URL(endpoint).host + ABU_SAIDEN_LIMITER_PATH,
  ]) {
    const result = await consumeSharedAbuSaidenRateLimit({ uid, secret, url, fetchImpl, nowMs });
    assert.equal(result.available, false);
    assert.equal(result.allowed, false);
  }
  assert.equal(calls, 0);
});

test('uses fail-closed decisions for global and per-user quota responses', async () => {
  const result = await consumeSharedAbuSaidenRateLimit({
    uid, secret, url: endpoint, nowMs,
    fetchImpl: async () => new Response(JSON.stringify({
      allowed: false, reason: 'global_daily_limit', retryAfterSeconds: 300,
    }), { status: 429 }),
  });
  assert.equal(result.available, true);
  assert.equal(result.allowed, false);
  assert.equal(result.reason, 'global_daily_limit');
  assert.equal(result.retryAfterSeconds, 300);
});

test('fails closed on unavailable limiter, malformed response, invalid identity or secret', async () => {
  const unavailable = await consumeSharedAbuSaidenRateLimit({
    uid, secret, url: endpoint, nowMs, fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.equal(unavailable.available, false);
  assert.equal(unavailable.allowed, false);
  const malformed = await consumeSharedAbuSaidenRateLimit({
    uid, secret, url: endpoint, nowMs, fetchImpl: async () => new Response('not-json', { status: 200 }),
  });
  assert.equal(malformed.reason, 'limiter_response_invalid');
  assert.equal((await consumeSharedAbuSaidenRateLimit({ uid: '', secret, url: endpoint })).allowed, false);
  assert.equal((await consumeSharedAbuSaidenRateLimit({ uid, secret: 'short', url: endpoint })).allowed, false);
});
