import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ABU_SAIDEN_LIMITER_BINDINGS,
  consumeAbuSaidenSharedRateLimit,
  hashAbuSaidenPiSubject,
  resolveAbuSaidenLimiterNamespace,
  resolveAbuSaidenNetwork,
} from '../lib/abu-saiden-shared-limiter.mjs';

test('resolves Mainnet and Testnet only when PI_NETWORK and sandbox mode agree', () => {
  assert.equal(resolveAbuSaidenNetwork({ PI_NETWORK: 'Pi Network', PI_SANDBOX_MODE: 'false' }), 'Pi Mainnet');
  assert.equal(resolveAbuSaidenNetwork({ PI_NETWORK: 'Pi Testnet', PI_SANDBOX_MODE: 'true' }), 'Pi Testnet');
  assert.equal(resolveAbuSaidenNetwork({ PI_NETWORK: 'Pi Testnet', PI_SANDBOX_MODE: 'false' }), null);
  assert.equal(resolveAbuSaidenNetwork({ PI_NETWORK: 'Pi Network', PI_SANDBOX_MODE: 'true' }), null);
  assert.equal(resolveAbuSaidenNetwork({ PI_NETWORK: 'unknown', PI_SANDBOX_MODE: 'false' }), null);
  assert.equal(resolveAbuSaidenNetwork({}), null);
});

test('selects only the exact namespace for the active network', () => {
  const mainnet = { idFromName() {}, get() {} };
  const testnet = { idFromName() {}, get() {} };
  const env = {
    [ABU_SAIDEN_LIMITER_BINDINGS.mainnet]: mainnet,
    [ABU_SAIDEN_LIMITER_BINDINGS.testnet]: testnet,
  };
  assert.equal(resolveAbuSaidenLimiterNamespace(env, 'Pi Mainnet'), mainnet);
  assert.equal(resolveAbuSaidenLimiterNamespace(env, 'Pi Testnet'), testnet);
  assert.equal(resolveAbuSaidenLimiterNamespace(env, 'unknown'), null);
  assert.equal(resolveAbuSaidenLimiterNamespace({ [ABU_SAIDEN_LIMITER_BINDINGS.mainnet]: mainnet }, 'Pi Testnet'), null);
});

test('hashes the verified Pi UID before selecting a Durable Object', () => {
  const uid = 'pi-pioneer-verified-123';
  const first = hashAbuSaidenPiSubject(uid);
  const second = hashAbuSaidenPiSubject(uid);
  assert.equal(first, second);
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, uid);
  assert.equal(hashAbuSaidenPiSubject('x'), null);
  assert.equal(hashAbuSaidenPiSubject('x'.repeat(257)), null);
});

test('consumes quota through RPC without sending raw UID as an argument', async () => {
  const uid = 'pi-pioneer-private-123';
  let objectName = '';
  let rpcArguments;
  const namespace = {
    idFromName(name) {
      objectName = name;
      return { name };
    },
    get(id) {
      return {
        async consume(...args) {
          rpcArguments = args;
          return { allowed: true, minuteRemaining: 2, dailyRemaining: 9 };
        },
      };
    },
  };
  const result = await consumeAbuSaidenSharedRateLimit(namespace, uid);
  assert.deepEqual(result, { allowed: true, minuteRemaining: 2, dailyRemaining: 9 });
  assert.equal(objectName, hashAbuSaidenPiSubject(uid));
  assert.deepEqual(rpcArguments, []);
  assert.equal(objectName.includes(uid), false);
  assert.equal(JSON.stringify(result).includes(uid), false);
});

test('maps per-user minute and daily limits to a safe rate-limited response', async () => {
  const namespace = {
    idFromName: (name) => name,
    get: () => ({ consume: async () => ({
      allowed: false,
      reason: 'daily_limit',
      retryAfterSeconds: 1800,
    }) }),
  };
  assert.deepEqual(await consumeAbuSaidenSharedRateLimit(namespace, 'pi-user-789'), {
    allowed: false,
    reason: 'rate_limited',
    limitReason: 'daily_limit',
    retryAfterSeconds: 1800,
  });
});

test('fails closed when namespace, stub, RPC response or timeout is invalid', async () => {
  const uid = 'pi-user-789';
  assert.equal((await consumeAbuSaidenSharedRateLimit(null, uid)).reason, 'shared_limiter_unavailable');
  assert.equal((await consumeAbuSaidenSharedRateLimit({}, uid)).reason, 'shared_limiter_unavailable');

  const malformed = {
    idFromName: (name) => name,
    get: () => ({ consume: async () => ({ allowed: true, minuteRemaining: 999, dailyRemaining: 1 }) }),
  };
  assert.equal((await consumeAbuSaidenSharedRateLimit(malformed, uid)).reason, 'shared_limiter_unavailable');

  const throws = {
    idFromName: (name) => name,
    get: () => ({ consume: async () => { throw new Error('storage unavailable'); } }),
  };
  assert.equal((await consumeAbuSaidenSharedRateLimit(throws, uid)).reason, 'shared_limiter_unavailable');

  const slow = {
    idFromName: (name) => name,
    get: () => ({ consume: () => new Promise(() => {}) }),
  };
  const timeout = await consumeAbuSaidenSharedRateLimit(slow, uid, { timeoutMs: 100 });
  assert.deepEqual(timeout, {
    allowed: false,
    reason: 'shared_limiter_unavailable',
    retryAfterSeconds: 5,
  });
});
