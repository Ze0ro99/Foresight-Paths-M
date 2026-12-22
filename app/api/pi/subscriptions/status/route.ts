import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import { getPiPaymentConfiguration, PI_MONTHLY_PASS } from '@/lib/pi-mainnet-payments.mjs';
import { getStoredPremiumEntitlement } from '@/lib/pi-monthly-entitlement.mjs';

export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
}

export async function GET(request: NextRequest) {
  const paymentsConfigured = getPiGatewayReadiness().paymentsEnabled &&
    getPiPaymentConfiguration().configured;
  try {
    const identity = await getPiRequestIdentity(request);
    if (!identity) {
      // An unauthenticated status check must not probe the private Supabase
      // ledger. The signed-in UI will recheck readiness after Pi Auth succeeds.
      return reply({
        authenticated: false,
        active: false,
        status: 'signed_out',
        paymentsReady: paymentsConfigured,
        plan: { amountPi: PI_MONTHLY_PASS.amountPi, durationDays: PI_MONTHLY_PASS.durationDays },
      }, 401);
    }

    // The entitlement read below already verifies both private ledgers.
    // Do not run a separate readiness RPC before repeating those same database reads.
    const resolved = await getStoredPremiumEntitlement(identity.user.uid);
    if (resolved.status === 'ledger_unavailable') {
      return reply({ authenticated: true, active: false, status: 'ledger_unavailable', paymentsReady: false }, 503);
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
