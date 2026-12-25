import { getCloudflareContext } from '@opennextjs/cloudflare';
import { createD1ServiceUsageLedger } from './d1-service-usage-ledger.mjs';

/**
 * Select the dedicated D1 service ledger only from the Cloudflare Worker
 * runtime. Vercel and local Node runtimes never fall back to an unrelated DB.
 * If explicitly enabled but unavailable, callers fail closed.
 */
export async function resolveD1ServiceUsageLedger({ contextResolver = getCloudflareContext } = {}) {
  let runtimeEnv = {};
  try {
    const context = await contextResolver({ async: true });
    runtimeEnv = context.env && typeof context.env === 'object' ? context.env : {};
  } catch {
    // If the flag is present in the Node compatibility environment, preserve
    // fail-closed semantics rather than silently falling back to Supabase.
    const enabled = process.env.PI_D1_SERVICE_LEDGER_ENABLED === 'true';
    return { enabled, ready: false, ledger: null };
  }

  const enabled = runtimeEnv.PI_D1_SERVICE_LEDGER_ENABLED === 'true' ||
    process.env.PI_D1_SERVICE_LEDGER_ENABLED === 'true';
  if (!enabled) return { enabled: false, ready: false, ledger: null };

  const binding = runtimeEnv.DB;
  if (!binding || typeof binding !== 'object') {
    return { enabled: true, ready: false, ledger: null };
  }

  try {
    const ledger = createD1ServiceUsageLedger(binding, {
      promotionEnabled: runtimeEnv.PI_SERVICE_FIVE_USE_PROMOTION_ENABLED === 'true',
    });
    const ready = await ledger.isReady();
    return { enabled: true, ready, ledger };
  } catch {
    return { enabled: true, ready: false, ledger: null };
  }
}
