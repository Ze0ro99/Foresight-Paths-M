import { createHash } from 'node:crypto';
import { ABU_SAIDEN_AI_BUDGET } from './abu-saiden-rate-limit-core.mjs';

export const ABU_SAIDEN_AI_BUDGET_BINDING = 'ABU_SAIDEN_RATE_LIMITER';

const OBJECT_NAME = createHash('sha256')
  .update('foresight-paths:abu-saiden:workers-ai-budget:v1', 'utf8')
  .digest('hex');

const UNAVAILABLE = Object.freeze({
  allowed: false,
  reason: 'shared_ai_budget_unavailable',
  reservedNeurons: 0,
  remainingNeurons: 0,
});

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

/**
 * Reserves a fixed, conservative neuron allowance in one network-scoped
 * Durable Object. Mainnet Primary/Backup share one namespace and Testnet
 * Preview is bound to its own namespace. No identity or prompt is persisted.
 */
export async function reserveAbuSaidenAiBudget(namespace, { timeoutMs = 1500 } = {}) {
  if (!namespace || typeof namespace.idFromName !== 'function'
    || typeof namespace.get !== 'function'
    || !Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 5000) {
    return { ...UNAVAILABLE };
  }

  let timeout;
  try {
    const id = namespace.idFromName(OBJECT_NAME);
    const stub = namespace.get(id);
    if (!stub || typeof stub.reserveAiBudget !== 'function') return { ...UNAVAILABLE };

    const result = await Promise.race([
      Promise.resolve().then(() => stub.reserveAiBudget()),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('ABU_SAIDEN_AI_BUDGET_TIMEOUT')), timeoutMs);
      }),
    ]);

    if (!isRecord(result) || typeof result.allowed !== 'boolean'
      || !Number.isSafeInteger(result.reservedNeurons)
      || !Number.isSafeInteger(result.remainingNeurons)
      || result.reservedNeurons < 0 || result.reservedNeurons > ABU_SAIDEN_AI_BUDGET.reservePerRequest
      || result.remainingNeurons < 0 || result.remainingNeurons > ABU_SAIDEN_AI_BUDGET.dailyNeurons) {
      return { ...UNAVAILABLE };
    }

    if (!result.allowed) {
      if (result.reason !== 'daily_neuron_budget_exhausted') return { ...UNAVAILABLE };
      return {
        allowed: false,
        reason: result.reason,
        reservedNeurons: 0,
        remainingNeurons: result.remainingNeurons,
      };
    }

    if (result.reservedNeurons !== ABU_SAIDEN_AI_BUDGET.reservePerRequest) return { ...UNAVAILABLE };
    return {
      allowed: true,
      reason: 'reserved',
      reservedNeurons: result.reservedNeurons,
      remainingNeurons: result.remainingNeurons,
    };
  } catch {
    return { ...UNAVAILABLE };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
