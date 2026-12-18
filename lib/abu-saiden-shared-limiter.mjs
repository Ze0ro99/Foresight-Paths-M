import { createHash } from 'node:crypto';

export const ABU_SAIDEN_LIMITER_BINDINGS = Object.freeze({
  mainnet: 'ABU_SAIDEN_MAINNET_LIMITER',
  testnet: 'ABU_SAIDEN_TESTNET_LIMITER',
});

const UNAVAILABLE = Object.freeze({
  allowed: false,
  reason: 'shared_limiter_unavailable',
  retryAfterSeconds: 5,
});

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

/**
 * Resolve the network only from an explicit deployment configuration.
 * Conflicting PI_NETWORK / PI_SANDBOX_MODE values fail closed.
 */
export function resolveAbuSaidenNetwork(env = {}) {
  const raw = typeof env.PI_NETWORK === 'string'
    ? env.PI_NETWORK.trim().toLowerCase()
    : '';
  const sandbox = typeof env.PI_SANDBOX_MODE === 'string'
    ? env.PI_SANDBOX_MODE.trim().toLowerCase()
    : '';

  const isTestnet = raw.includes('testnet');
  const isMainnet = raw === 'pi network' || raw.includes('mainnet');

  if (!isTestnet && !isMainnet) return null;
  if (sandbox && !['true', 'false'].includes(sandbox)) return null;
  if (isTestnet && sandbox === 'false') return null;
  if (isMainnet && sandbox === 'true') return null;

  return isTestnet ? 'Pi Testnet' : 'Pi Mainnet';
}

/**
 * Selects only the namespace for the active network. There is intentionally
 * no cross-network fallback if the requested namespace is missing.
 */
export function resolveAbuSaidenLimiterNamespace(env, network) {
  if (!isRecord(env)) return null;
  const bindingName = network === 'Pi Mainnet'
    ? ABU_SAIDEN_LIMITER_BINDINGS.mainnet
    : network === 'Pi Testnet'
      ? ABU_SAIDEN_LIMITER_BINDINGS.testnet
      : null;
  if (!bindingName) return null;

  const namespace = env[bindingName];
  if (!namespace || typeof namespace.idFromName !== 'function'
    || typeof namespace.get !== 'function') return null;
  return namespace;
}

/**
 * Produce a stable, one-way object name. The raw Pi UID is never supplied as
 * an RPC parameter and is never written to the Durable Object's SQLite row.
 */
export function hashAbuSaidenPiSubject(piUid) {
  if (typeof piUid !== 'string' || piUid.trim().length < 3 || piUid.length > 256) {
    return null;
  }
  return createHash('sha256')
    .update('foresight-paths:abu-saiden:quota:v1\0', 'utf8')
    .update(piUid.trim(), 'utf8')
    .digest('hex');
}

/**
 * Consumes quota using the bound Durable Object namespace.
 *
 * Any missing binding, timeout, malformed RPC reply or storage error fails
 * closed. A local in-memory counter is deliberately not accepted as a
 * substitute for a shared Mainnet/Backup quota.
 */
export async function consumeAbuSaidenSharedRateLimit(
  namespace,
  verifiedPiUid,
  { timeoutMs = 1500 } = {},
) {
  const subjectHash = hashAbuSaidenPiSubject(verifiedPiUid);
  if (!subjectHash || !namespace || typeof namespace.idFromName !== 'function'
    || typeof namespace.get !== 'function'
    || !Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 5000) {
    return { ...UNAVAILABLE };
  }

  let timeout;
  try {
    const id = namespace.idFromName(subjectHash);
    const stub = namespace.get(id);
    if (!stub || typeof stub.consume !== 'function') return { ...UNAVAILABLE };

    const result = await Promise.race([
      Promise.resolve().then(() => stub.consume()),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('ABU_SAIDEN_LIMITER_TIMEOUT')), timeoutMs);
      }),
    ]);

    if (!isRecord(result) || typeof result.allowed !== 'boolean') return { ...UNAVAILABLE };

    if (result.allowed === true) {
      if (!Number.isSafeInteger(result.minuteRemaining) || result.minuteRemaining < 0
        || result.minuteRemaining > 3
        || !Number.isSafeInteger(result.dailyRemaining) || result.dailyRemaining < 0
        || result.dailyRemaining > 10) return { ...UNAVAILABLE };
      return {
        allowed: true,
        minuteRemaining: result.minuteRemaining,
        dailyRemaining: result.dailyRemaining,
      };
    }

    if (!['minute_limit', 'daily_limit'].includes(result.reason)
      || !Number.isSafeInteger(result.retryAfterSeconds)
      || result.retryAfterSeconds < 1
      || result.retryAfterSeconds > 86_400) return { ...UNAVAILABLE };

    return {
      allowed: false,
      reason: 'rate_limited',
      limitReason: result.reason,
      retryAfterSeconds: result.retryAfterSeconds,
    };
  } catch {
    return { ...UNAVAILABLE };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
