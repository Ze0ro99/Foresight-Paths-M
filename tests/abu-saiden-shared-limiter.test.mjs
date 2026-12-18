import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ABU_SAIDEN_LIMITER_BINDING,
  consumeAbuSaidenSharedRateLimit,
  hashAbuSaidenPiSubject,
  resolveAbuSaidenLimiterNamespace,
  resolveAbuSaidenNetwork,
} from '../lib/abu-saiden-shared-limiter.mjs';

test('resolves only explicit, internally consistent Mainnet and Testnet environment values', () => {
  assert.equal(resolveAbuSaidenNetwork({ PI_NETWORK: 'Pi Network', PI_SANDBOX_MODE: 'false' }), 'Pi Mainnet');
  assert.equal(resolveAbuSaidenNetwork({ PI_NETWORK: 'Pi Testnet', PI_SANDBOX_MODE: 'true' }), 'Pi Testnet');
  assert.equal(resolveAbuSaidenNetwork({ PI_NETWORK: 'Pi Testnet', PI_SANDBOX_MODE: 'false' }), null);
  assert.equal(resolveAbuSaidenNetwork({ PI_NETWORK: 'Pi Network', PI_SANDBOX_MODE: 'true' }), null);
  assert.equal(resolveAbuSaidenNetwork({ PI_NETWORK: 'unknown', PI_SANDBOX_MODE: 'false' }), null);
  assert.equal(resolveAbuSaidenNetwork({ PI_NETWORK: 'Pi Network' }), null);
  assert.equal(resolveAbuSaidenNetwork({}), null);
});

test('selects the configured external binding only for a validated network', () => {
  const namespace = { idFromName() {}, get() {} };
  assert.equal(resolveAbuSaidenLimiterNamespace({ [ABU_SAIDEN_LIMITER_BINDING]: namespace }, 'Pi Mainnet'), namespace);
  assert.equal(resolveAbuSaidenLimiterNamespace({ [ABU_SAIDEN_LIMITER_BINDING]: namespace }, 'Pi Testnet'), namespace);
  assert.equal(resolveAbuSaidenLimiterNamespace({ [ABU_SAIDEN_LIMITER_BINDING]: namespace }, null), null);
  assert.equal(resolveAbuSaidenLimiterNamespace({}, 'Pi Mainnet'), null);
});

test('derives a stable domain-separated pseudonym without returning the raw UID', () => {
  const uid = 'pi-pioneer-verified-123';
  const first = hashAbuSaidenPiSubject(uid);
  assert.equal(first, hashAbuSaidenPiSubject(uid));
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, uid);
  assert.equal(hashAbuSaidenPiSubject('x'), null);
  assert.equal(hashAbuSaidenPiSubject('x'.repeat(257)), null);
});

test('consumes quota with a no-argument RPC and a hashed object name', async () => {
  const uid = 'pi-pioneer-private-123';
  let objectName = '';
  let rpcArgs;
  const namespace = {
    idFromName(name) {
      objectName = name;
      return { name };
    },
    get() {
      return { consume: async (...args) => {
        rpcArgs = args;
        return { allowed: true, minuteRemaining: 2, dailyRemaining: 9 };
      } };
    },
  };
  assert.deepEqual(await consumeAbuSaidenSharedRateLimit(namespace, uid), {
    allowed: true, minuteRemaining: 2, dailyRemaining: 9,
  });
  assert.equal(objectName, hashAbuSaidenPiSubject(uid));
  assert.deepEqual(rpcArgs, []);
  assert.equal(objectName.includes(uid), false);
});

test('returns only validated per-user rate-limit decisions', async () => {
  const namespace = {
    idFromName: (name) => name,
    get: () => ({ consume: async () => ({
      allowed: false, reason: 'daily_limit', retryAfterSeconds: 1800,
    }) }),
  };
  assert.deepEqual(await consumeAbuSaidenSharedRateLimit(namespace, 'pi-user-789'), {
    allowed: false, reason: 'rate_limited', limitReason: 'daily_limit', retryAfterSeconds: 1800,
  });
});

test('fails closed on missing binding, storage error, malformed response and timeout', async () => {
  const uid = 'pi-user-789';
  assert.equal((await consumeAbuSaidenSharedRateLimit(null, uid)).reason, 'shared_limiter_unavailable');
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
  assert.deepEqual(await consumeAbuSaidenSharedRateLimit(slow, uid, { timeoutMs: 100 }), {
    allowed: false, reason: 'shared_limiter_unavailable', retryAfterSeconds: 5,
  });
});
