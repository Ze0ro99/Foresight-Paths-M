import { createHash } from 'node:crypto';

export const ABU_SAIDEN_LIMITER_BINDING = 'ABU_SAIDEN_RATE_LIMITER';

const UNAVAILABLE = Object.freeze({
  allowed: false,
  reason: 'shared_limiter_unavailable',
  retryAfterSeconds: 5,
});

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

/**
 * Only accept an explicit, internally consistent deployment network.
 * The Wrangler Preview environment must set Pi Testnet + sandbox=true;
 * Mainnet primary/backup must set Pi Network + sandbox=false.
 */
export function resolveAbuSaidenNetwork(env = {}) {
  const raw = typeof env.PI_NETWORK === 'string'
    ? env.PI_NETWORK.trim().toLowerCase()
    : '';
  const sandbox = typeof env.PI_SANDBOX_MODE === 'string'
    ? env.PI_SANDBOX_MODE.trim().toLowerCase()
    : '';

  const testnet = raw === 'pi testnet' || raw === 'pi testnet network';
  const mainnet = raw === 'pi network' || raw === 'pi mainnet';

  if (!testnet && !mainnet) return null;
  if (sandbox !== 'true' && sandbox !== 'false') return null;
  if (testnet && sandbox !== 'true') return null;
  if (mainnet && sandbox !== 'false') return null;

  return testnet ? 'Pi Testnet' : 'Pi Mainnet';
}

/**
 * Wrangler resolves the single binding name to a different exported class in
 * the Mainnet and Preview configurations. The route validates the explicit
 * network first, then consumes only this binding; there is no fallback.
 */
export function resolveAbuSaidenLimiterNamespace(env, network) {
  if (!isRecord(env) || !['Pi Mainnet', 'Pi Testnet'].includes(network)) return null;
  const namespace = env[ABU_SAIDEN_LIMITER_BINDING];
  if (!namespace || typeof namespace.idFromName !== 'function'
    || typeof namespace.get !== 'function') return null;
  return namespace;
}

/** Return a stable, domain-separated pseudonym for the Durable Object name. */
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
 * Consumes the shared quota. The raw Pi UID is not passed through RPC and is
 * never written to SQLite. Missing bindings, invalid results, exceptions and
 * RPC timeouts fail closed; local per-isolate counters are never substituted.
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
    const objectId = namespace.idFromName(subjectHash);
    const stub = namespace.get(objectId);
    if (!stub || typeof stub.consume !== 'function') return { ...UNAVAILABLE };

    const result = await Promise.race([
      Promise.resolve().then(() => stub.consume()),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('ABU_SAIDEN_LIMITER_TIMEOUT')), timeoutMs);
      }),
    ]);

    if (!isRecord(result) || typeof result.allowed !== 'boolean') return { ...UNAVAILABLE };

    if (result.allowed) {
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
