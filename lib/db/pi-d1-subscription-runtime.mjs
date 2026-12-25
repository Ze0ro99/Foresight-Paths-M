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

  // D1's subscription schema starts empty. Never replace the existing
  // Supabase entitlement read path until a separately reviewed, one-time
  // import/reconciliation has proven that every currently active legacy
  // Premium entitlement is represented in D1. This gate is independent
  // from the Link Sentinel service ledger.
  const legacyEntitlementsVerified =
    runtimeEnv.PI_D1_SUBSCRIPTION_LEGACY_IMPORT_VERIFIED === 'true';
  if (!legacyEntitlementsVerified) {
    // D1 is not yet authorized to replace Supabase as the subscription
    // source of truth. Leave the selector disabled so existing entitlement
    // reads/writes continue through Supabase until the owner verifies the
    // one-time legacy import. Once this gate is true, later binding/schema
    // failures remain enabled-but-not-ready and callers fail closed.
    return {
      enabled: false,
      ready: false,
      ledger: null,
      reason: 'legacy_subscription_entitlements_not_verified',
    };
  }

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
