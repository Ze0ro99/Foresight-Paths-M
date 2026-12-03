import { getSupabaseServerHeaders, getSupabaseServerKey, getSupabaseServerKeyKind, getSupabaseServerUrl } from './supabase-server-headers.mjs';

export const PI_MONTHLY_PLAN_KEY = 'monthly-30d';

export function isSubscriptionEnforcementEnabled(env = process.env) {
  return env.PI_MAINNET_PAYMENTS_ENABLED === 'true';
}

export function isActivePiMonthlyEntitlement(row, now = Date.now()) {
  if (!row || typeof row !== 'object') return false;
  if (row.plan_key !== PI_MONTHLY_PLAN_KEY || row.status !== 'active') return false;
  if (typeof row.expires_at !== 'string') return false;
  const expiresAt = Date.parse(row.expires_at);
  return Number.isFinite(expiresAt) && expiresAt > now;
}

/** Resolve premium entitlement from the private server credential; never trust a client flag. */
export async function getPiMonthlyEntitlement(uid, fetchImpl = fetch, now = Date.now(), env = process.env) {
  if (typeof uid !== 'string' || uid.trim().length < 1 || uid.length > 256) {
    return { status: 'invalid_identity', active: false, entitlement: null };
  }

  // Keep pre-subscription production behavior intact until the owner deliberately enables checkout.
  // Once enabled, every paid request must pass the private Supabase ledger check below.
  if (!isSubscriptionEnforcementEnabled(env)) {
    return { status: 'rollout_disabled', active: true, entitlement: null };
  }

  const base = getSupabaseServerUrl();
  const key = getSupabaseServerKey();
  const keyKind = getSupabaseServerKeyKind(key);
  if (!base || !key || (keyKind !== 'secret_key' && keyKind !== 'legacy_service_role_jwt')) {
    return { status: 'ledger_unavailable', active: false, entitlement: null };
  }

  const query = new URLSearchParams({
    select: 'plan_key,status,started_at,expires_at,last_payment_id',
    owner_pi_uid: `eq.${uid}`,
    limit: '1',
  });
  try {
    const response = await fetchImpl(`${base.replace(/\/$/, '')}/rest/v1/pi_subscription_entitlements?${query.toString()}`, {
      method: 'GET',
      headers: { ...getSupabaseServerHeaders(key), Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return { status: 'ledger_unavailable', active: false, entitlement: null };
    const rows = await response.json();
    if (!Array.isArray(rows)) return { status: 'ledger_unavailable', active: false, entitlement: null };
    const row = rows[0] ?? null;
    const active = isActivePiMonthlyEntitlement(row, now);
    return {
      status: active ? 'active' : row ? 'expired' : 'not_subscribed',
      active,
      entitlement: row,
    };
  } catch {
    return { status: 'ledger_unavailable', active: false, entitlement: null };
  }
}
