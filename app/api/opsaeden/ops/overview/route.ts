import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import { createD1ServiceUsageLedger } from '@/lib/db/d1-service-usage-ledger.mjs';
import { probeAbuSaidenAiBudgetHealth } from '@/lib/abu-saiden-ai-budget.mjs';
import { resolveAbuSaidenLimiterNamespace, resolveAbuSaidenNetwork } from '@/lib/abu-saiden-shared-limiter.mjs';
import {
  getSupabaseServerHeaders,
  getSupabaseServerKey,
  getSupabaseServerKeyKind,
  getSupabaseServerUrl,
} from '@/lib/supabase-server-headers.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type SignalState = 'healthy' | 'degraded' | 'offline' | 'disabled' | 'unknown';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store, private', Vary: 'Cookie' },
  });
}

function isAuthorizedOpsaedenAdmin(identity: unknown, env: Record<string, unknown>) {
  if (!identity || typeof identity !== 'object') return false;
  const user = (identity as { user?: { uid?: unknown } }).user;
  const uid = typeof user?.uid === 'string' ? user.uid.trim() : '';
  if (!uid) return false;

  // A missing or empty allowlist intentionally denies every caller.
  // Values are configured server-side only and are never returned to clients.
  const configured = [
    typeof env.OPSAEDEN_ADMIN_PI_UIDS === 'string' ? env.OPSAEDEN_ADMIN_PI_UIDS : '',
    typeof process.env.OPSAEDEN_ADMIN_PI_UIDS === 'string' ? process.env.OPSAEDEN_ADMIN_PI_UIDS : '',
  ].join(',');
  const allowlist = new Set(configured.split(/[\s,]+/).map((value) => value.trim()).filter(Boolean));
  return allowlist.has(uid);
}

async function probePiHorizon() {
  const url = 'https://api.mainnet.minepi.com/ledgers?order=desc&limit=1';
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/hal+json, application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return { state: 'offline' as SignalState, httpStatus: response.status, latestLedger: null, closedAt: null };
    const payload = await response.json().catch(() => null) as { _embedded?: { records?: Array<{ sequence?: number; closed_at?: string }> } } | null;
    const latest = payload?._embedded?.records?.[0];
    if (!latest || !Number.isSafeInteger(Number(latest.sequence)) || typeof latest.closed_at !== 'string') {
      return { state: 'degraded' as SignalState, httpStatus: response.status, latestLedger: null, closedAt: null };
    }
    const ageSeconds = Math.max(0, Math.floor((Date.now() - Date.parse(latest.closed_at)) / 1000));
    return {
      state: ageSeconds <= 180 ? 'healthy' as SignalState : 'degraded' as SignalState,
      httpStatus: response.status,
      latestLedger: Number(latest.sequence),
      closedAt: latest.closed_at,
      ageSeconds,
    };
  } catch {
    return { state: 'offline' as SignalState, httpStatus: null, latestLedger: null, closedAt: null };
  }
}

async function probeSupabaseDataPlane() {
  const url = getSupabaseServerUrl();
  const key = getSupabaseServerKey();
  if (!url || !key || !['secret_key','legacy_service_role_jwt'].includes(getSupabaseServerKeyKind(key))) {
    return { state: 'unknown' as SignalState, httpStatus: null };
  }
  try {
    const response = await fetch(url.replace(/\/$/, '') + '/rest/v1/', {
      method: 'GET',
      headers: { ...getSupabaseServerHeaders(key), Accept: 'application/openapi+json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
    });
    return {
      state: response.ok ? 'healthy' as SignalState : response.status === 503 || response.status >= 500 ? 'offline' as SignalState : 'degraded' as SignalState,
      httpStatus: response.status,
    };
  } catch {
    return { state: 'offline' as SignalState, httpStatus: null };
  }
}

async function readD1Overview(binding: unknown) {
  const db = binding as {
    prepare?: (sql: string) => { first?: () => Promise<Record<string, unknown> | null>; all?: () => Promise<{ results?: Array<Record<string, unknown>> }> };
  } | null;
  if (!db || typeof db.prepare !== 'function') return { state: 'unknown' as SignalState, chainEvidenceRows: null, serviceLedger: null };
  try {
    const tableRows = await db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('pi_verified_chain_records','pi_service_usage_credits','pi_service_promotion_campaigns')",
    ).all?.();
    const names = new Set((tableRows?.results ?? []).map((row) => String(row.name)));
    const chain = names.has('pi_verified_chain_records')
      ? await db.prepare('SELECT COUNT(*) AS rows FROM pi_verified_chain_records').first?.()
      : null;
    const ledger = names.has('pi_service_usage_credits') && names.has('pi_service_promotion_campaigns')
      ? createD1ServiceUsageLedger(db as never, { promotionEnabled: false })
      : null;
    const ledgerReady = ledger ? await ledger.isReady() : false;
    return {
      state: 'healthy' as SignalState,
      chainEvidenceRows: chain ? Number(chain.rows ?? 0) : null,
      serviceLedger: { schemaPresent: Boolean(ledger), ready: ledgerReady },
    };
  } catch {
    return { state: 'degraded' as SignalState, chainEvidenceRows: null, serviceLedger: null };
  }
}

async function readPublicCache(binding: unknown) {
  const db = binding as {
    prepare?: (sql: string) => { all?: () => Promise<{ results?: Array<Record<string, unknown>> }>; first?: () => Promise<Record<string, unknown> | null> };
  } | null;
  if (!db || typeof db.prepare !== 'function') return { state: 'unknown' as SignalState, datasets: [] as Array<Record<string, unknown>> };
  try {
    const tables = await db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('public_news_items','public_hazard_events','public_cisa_kev_items','public_source_registry')",
    ).all?.();
    const names = new Set((tables?.results ?? []).map((row) => String(row.name)));
    const specs = [
      { key: 'news', table: 'public_news_items' },
      { key: 'hazards', table: 'public_hazard_events' },
      { key: 'kev', table: 'public_cisa_kev_items' },
      { key: 'sources', table: 'public_source_registry' },
    ];
    const datasets: Array<Record<string, unknown>> = [];
    for (const spec of specs) {
      if (!names.has(spec.table)) {
        datasets.push({ key: spec.key, state: 'schema_missing', rows: null, latestObservedAt: null });
        continue;
      }
      const row = await db.prepare('SELECT COUNT(*) AS rows, MAX(observed_at) AS latest_observed_at FROM ' + spec.table).first?.();
      const latest = typeof row?.latest_observed_at === 'string' ? row.latest_observed_at : null;
      const age = latest ? Math.max(0, Math.floor((Date.now() - Date.parse(latest)) / 1000)) : null;
      datasets.push({
        key: spec.key,
        rows: Number(row?.rows ?? 0),
        latestObservedAt: latest,
        ageSeconds: age,
        state: age === null ? 'empty' : age <= 3600 ? 'fresh' : 'stale',
      });
    }
    const ready = datasets.every((item) => item.state !== 'schema_missing');
    return { state: ready ? 'healthy' as SignalState : 'degraded' as SignalState, datasets };
  } catch {
    return { state: 'degraded' as SignalState, datasets: [] as Array<Record<string, unknown>> };
  }
}

export async function GET(request: NextRequest) {
  try {
    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ ok: false, error: 'Sign in with Pi to open the Opsaeden control room.' }, 401);

    const context = await getCloudflareContext({ async: true }).catch(() => null);
    const env = (context?.env ?? {}) as Record<string, unknown>;
    if (!isAuthorizedOpsaedenAdmin(identity, env)) {
      return reply({ ok: false, error: 'Opsaeden administrator access is required.' }, 403);
    }
    const network = resolveAbuSaidenNetwork(env);
    const limiterNamespace = network ? resolveAbuSaidenLimiterNamespace(env, network) : null;
    const [horizon, supabase, d1, publicCache, sharedLimiterHealth] = await Promise.all([
      probePiHorizon(),
      probeSupabaseDataPlane(),
      readD1Overview(env.DB),
      readPublicCache(env.PUBLIC_DB),
      probeAbuSaidenAiBudgetHealth(limiterNamespace),
    ]);

    const subscriptionsMaintenance = env.PI_SUBSCRIPTIONS_MAINTENANCE === 'true' || process.env.PI_SUBSCRIPTIONS_MAINTENANCE === 'true';
    const serviceLedgerEnabled = env.PI_D1_SERVICE_LEDGER_ENABLED === 'true' || process.env.PI_D1_SERVICE_LEDGER_ENABLED === 'true';
    const linkInspectionEnabled = env.PI_LINK_INSPECTION_PAYMENTS_ENABLED === 'true' || process.env.PI_LINK_INSPECTION_PAYMENTS_ENABLED === 'true';
    const promoEnabled = env.PI_SERVICE_FIVE_USE_PROMOTION_ENABLED === 'true' || process.env.PI_SERVICE_FIVE_USE_PROMOTION_ENABLED === 'true';
    const workersAiBinding = Boolean(env.AI);
    const limiterBinding = Boolean(env.ABU_SAIDEN_RATE_LIMITER);
    const aiEnabled = (env.ABU_SAIDEN_AI_ENABLED === 'true' || process.env.ABU_SAIDEN_AI_ENABLED === 'true') &&
      (env.ABU_SAIDEN_WORKERS_AI_ENABLED === 'true' || process.env.ABU_SAIDEN_WORKERS_AI_ENABLED === 'true') &&
      (env.ABU_SAIDEN_SHARED_LIMITER_READY === 'true' || process.env.ABU_SAIDEN_SHARED_LIMITER_READY === 'true') &&
      workersAiBinding && limiterBinding && sharedLimiterHealth.available;
    const appWalletConfigured = typeof env.PI_APP_WALLET_ADDRESS === 'string' && /^G[A-Z2-7]{55}$/.test(env.PI_APP_WALLET_ADDRESS.trim());
    const piApiKeyConfigured = [env.PI_API_KEY, env.PINETWORK_API_KEY].some(
      (value) => typeof value === 'string' && value.trim().length > 10,
    );

    const points = [
      horizon.state === 'healthy' ? 30 : 0,
      supabase.state === 'healthy' ? 20 : 0,
      d1.serviceLedger?.ready ? 20 : 0,
      publicCache.state === 'healthy' ? 10 : 0,
      aiEnabled ? 10 : 0,
      appWalletConfigured && piApiKeyConfigured ? 10 : 0,
    ];
    const readinessIndex = points.reduce((sum, value) => sum + value, 0);
    const recommendations: string[] = [];
    if (supabase.state !== 'healthy') recommendations.push('Keep Premium sales in maintenance. Do not run Supabase migrations or destructive cleanup while PostgreSQL is unavailable.');
    if (!d1.serviceLedger?.ready) recommendations.push('Keep Link Sentinel checkout closed until the D1 service-ledger migration, receipt read-back and balanced journal tests pass.');
    if (publicCache.state !== 'healthy') recommendations.push('Initialize the Production public-cache schema and import fresh public-only data before enabling public-data routes.');
    if (!sharedLimiterHealth.available) recommendations.push('The shared Durable Object health RPC or SQLite schema check did not pass from this Worker; keep model inference disabled and investigate the binding before activation.');
    else if (!aiEnabled) recommendations.push('The shared limiter health check passed from this Worker. Keep model inference on deterministic fallback until authenticated Pi Browser acceptance and the remaining provider gates are approved.');
    if (horizon.state !== 'healthy') recommendations.push('Verify Pi Horizon freshness before using chain activity as an intelligence signal.');
    if (subscriptionsMaintenance) recommendations.push('Monthly Premium sales are paused; preserve current entitlement expirations and reconcile already approved Pi payments.');

    return reply({
      ok: true,
      product: 'Opsaeden',
      role: 'read_only_operations_director',
      checkedAt: new Date().toISOString(),
      operatorPiUid: identity.user.uid,
      readiness: {
        index: readinessIndex,
        scale: 100,
        label: 'operational_readiness_index',
        note: 'A deterministic infrastructure checklist score, not a probability of network or economic collapse.',
      },
      network: { piMainnetHorizon: horizon },
      data: { supabase: supabase, privateD1: d1, publicCache: publicCache },
      services: {
        subscriptions: { maintenance: subscriptionsMaintenance, newSalesEnabled: !subscriptionsMaintenance },
        linkInspection: { paymentsEnabled: linkInspectionEnabled, d1LedgerEnabled: serviceLedgerEnabled, d1LedgerReady: d1.serviceLedger?.ready === true },
        fiveUsePromotion: { enabled: promoEnabled, windowDays: 7, requiredConsumedUses: 5, rewardDays: 30 },
        appWallet: { receivingAddressConfigured: appWalletConfigured, piPlatformApiKeyConfigured: piApiKeyConfigured },
      },
      ai: {
        provider: 'Cloudflare Workers AI',
        enabled: aiEnabled,
        bindingPresent: workersAiBinding,
        sharedLimiterPresent: limiterBinding,
        sharedLimiterHealth: {
          state: sharedLimiterHealth.available ? 'healthy' : 'degraded',
          available: sharedLimiterHealth.available,
          storage: sharedLimiterHealth.storage ?? null,
          schemaVersion: sharedLimiterHealth.schemaVersion ?? null,
          quotaTablePresent: sharedLimiterHealth.quotaTablePresent ?? null,
          aiBudgetTablePresent: sharedLimiterHealth.aiBudgetTablePresent ?? null,
          budgetTableState: sharedLimiterHealth.budgetTableState ?? null,
          reason: sharedLimiterHealth.reason ?? null,
        },
        perPioneerRequestsPerMinute: 3,
        perPioneerRequestsPerUtcDay: 10,
        fallback: 'deterministic',
      },
      agents: {
        cloudExecutionEnabled: false,
        mainnetMode: 'read_only_simulation',
        catalogMode: 'drafts_only',
        hermesRewardsEnabled: false,
      },
      economicRisk: {
        calibratedProbabilityAvailable: false,
        label: 'not_calibrated',
        note: 'No validated calibrated economic-collapse probability is available. The readiness index above is operational, not an economic forecast.',
      },
      recommendations,
    });
  } catch {
    return reply({ ok: false, error: 'The Opsaeden read-only overview is temporarily unavailable.' }, 503);
  }
}
