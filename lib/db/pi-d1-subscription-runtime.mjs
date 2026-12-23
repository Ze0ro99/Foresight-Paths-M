import { getCloudflareContext } from '@opennextjs/cloudflare';
import { createD1SubscriptionLedger } from './d1-subscription-ledger.mjs';

/**
 * Select Cloudflare D1 only behind an explicit Worker environment gate.
 * Do not read process.env as a fallback: Vercel/local configuration must
 * never be able to select a database it does not bind.
 *
 * If the flag is on but the binding or required schema is unavailable, return
 * enabled-but-not-ready so callers fail closed instead of switching ledgers.
 */
export async function resolveD1SubscriptionLedger({ contextResolver = getCloudflareContext } = {}) {
  let runtimeEnv = {};
  try {
    const context = await contextResolver({ async: true });
    runtimeEnv = context.env && typeof context.env === 'object' ? context.env : {};
  } catch {
    // Vercel and local Node runtimes do not expose Cloudflare's D1 binding.
    return { enabled: false, ready: false, ledger: null };
  }

  const enabled = runtimeEnv.PI_D1_PAYMENT_LEDGER_ENABLED === 'true';
  if (!enabled) return { enabled: false, ready: false, ledger: null };

  const binding = runtimeEnv.DB;
  if (!binding || typeof binding !== 'object') {
    return { enabled: true, ready: false, ledger: null };
  }

  try {
    const ledger = createD1SubscriptionLedger(binding);
    const ready = await ledger.isReady();
    return { enabled: true, ready, ledger };
  } catch {
    return { enabled: true, ready: false, ledger: null };
  }
}
