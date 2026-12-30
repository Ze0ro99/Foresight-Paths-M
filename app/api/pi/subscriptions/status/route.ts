import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import { getPiPaymentConfiguration, PI_MONTHLY_PASS } from '@/lib/pi-mainnet-payments.mjs';
import { getStoredPremiumEntitlement } from '@/lib/pi-monthly-entitlement.mjs';
import { resolveD1SubscriptionLedger } from '@/lib/db/pi-d1-subscription-runtime.mjs';
import { getPiSubscriptionSalesState } from '@/lib/pi-subscription-maintenance.mjs';

// Payment reconciliation chains several bounded upstream calls; give the
// function an explicit budget so the platform never cuts it mid-sequence.
export const maxDuration = 30;

export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
}

export async function GET(request: NextRequest) {
  const sales = getPiSubscriptionSalesState(process.env);
  const d1 = await resolveD1SubscriptionLedger();
  if (d1.enabled && !d1.ready) {
    return reply({
      authenticated: false,
      active: false,
      status: 'ledger_unavailable',
      paymentsReady: false,
      subscriptionsMaintenance: sales.maintenance,
      subscriptionSalesState: sales.state,
      plan: { amountPi: PI_MONTHLY_PASS.amountPi, durationDays: PI_MONTHLY_PASS.durationDays },
    }, 503);
  }

  const readiness = getPiGatewayReadiness();
  const config = getPiPaymentConfiguration(process.env, {
    ledgerReadyOverride: d1.enabled ? d1.ready : null,
  });
  // Configuration-only state is safe to show while signed out. Do not make a
  // second private-ledger readiness RPC; the authenticated entitlement read
  // below is the authoritative per-request ledger check.
  const paymentsConfigured = !sales.maintenance && (d1.enabled
    ? readiness.mainnetIdentityReady && config.configured
    : readiness.paymentsEnabled && config.configured);

  try {
    const identity = await getPiRequestIdentity(request);
    if (!identity) {
      return reply({
        authenticated: false,
        active: false,
        status: 'signed_out',
        paymentsReady: paymentsConfigured,
        subscriptionsMaintenance: sales.maintenance,
        subscriptionSalesState: sales.state,
        plan: { amountPi: PI_MONTHLY_PASS.amountPi, durationDays: PI_MONTHLY_PASS.durationDays },
      }, 401);
    }

    const resolved = d1.enabled
      ? await d1.ledger!.getSubscriptionStatus(identity.user.uid)
      : await getStoredPremiumEntitlement(identity.user.uid);
    if (resolved.status === 'ledger_unavailable') {
      return reply({
        authenticated: true,
        active: false,
        status: 'ledger_unavailable',
        paymentsReady: false,
        subscriptionsMaintenance: sales.maintenance,
        subscriptionSalesState: sales.state,
      }, 503);
    }
    const paymentsReady = paymentsConfigured &&
      ['active', 'expired', 'not_subscribed'].includes(resolved.status);
    if (resolved.status === 'invalid_identity') {
      return reply({ authenticated: false, active: false, status: 'identity_mismatch' }, 401);
    }

    const entitlement = resolved.entitlement;
    const active = resolved.active === true;
    const source = entitlement?.source ?? null;
    return reply({
      authenticated: true,
      active,
      status: resolved.status,
      source,
      planKey: entitlement?.plan_key ?? null,
      startedAt: entitlement?.started_at ?? null,
      expiresAt: entitlement?.expires_at ?? null,
      paymentsReady,
      subscriptionsMaintenance: sales.maintenance,
      subscriptionSalesState: sales.state,
      ledger: d1.enabled ? 'cloudflare_d1' : 'supabase',
      plan: { amountPi: PI_MONTHLY_PASS.amountPi, durationDays: PI_MONTHLY_PASS.durationDays },
      features: active ? [
        'advanced_event_and_map_ai_analysis',
        'application_improvement_recommendations',
        'agent_workbench',
      ] : [],
    });
  } catch {
    return reply({ authenticated: false, active: false, status: 'identity_unavailable' }, 503);
  }
}
