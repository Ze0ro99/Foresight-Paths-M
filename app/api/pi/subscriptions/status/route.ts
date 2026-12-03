import { NextRequest, NextResponse } from 'next/server';
import { openPiAppStudioSession, PI_APP_SESSION_COOKIE } from '@/lib/pi-appstudio-session.mjs';
import { exchangePiAccessToken } from '@/lib/pi-appstudio-auth.mjs';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import { getPiPaymentConfiguration, isPiSubscriptionLedgerReady, PI_MONTHLY_PASS } from '@/lib/pi-mainnet-payments.mjs';
import { getSupabaseServerHeaders, getSupabaseServerKey, getSupabaseServerKeyKind, getSupabaseServerUrl } from '@/lib/supabase-server-headers.mjs';

export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
}

export async function GET(request: NextRequest) {
  const secret = process.env.PI_APP_SESSION_SECRET;
  const cookie = request.cookies.get(PI_APP_SESSION_COOKIE)?.value;
  const session = secret && cookie ? openPiAppStudioSession(cookie, secret) : null;
  const paymentsReady = getPiGatewayReadiness().paymentsEnabled &&
    getPiPaymentConfiguration().configured &&
    await isPiSubscriptionLedgerReady();
  if (!session) {
    return reply({
      authenticated: false,
      active: false,
      status: 'signed_out',
      paymentsReady,
      plan: { amountPi: PI_MONTHLY_PASS.amountPi, durationDays: PI_MONTHLY_PASS.durationDays },
    }, 401);
  }

  try {
    const identity = await exchangePiAccessToken(session.sessionToken);
    if (identity.user.uid !== session.uid) {
      return reply({ authenticated: false, active: false, status: 'identity_mismatch' }, 401);
    }

    const base = getSupabaseServerUrl();
    const key = getSupabaseServerKey();
    const kind = getSupabaseServerKeyKind(key);
    if (!base || !key || (kind !== 'secret_key' && kind !== 'legacy_service_role_jwt')) {
      return reply({ authenticated: true, active: false, status: 'ledger_unavailable' }, 503);
    }

    const query = new URLSearchParams({
      select: 'plan_key,status,started_at,expires_at,last_payment_id',
      owner_pi_uid: `eq.${identity.user.uid}`,
      limit: '1',
    });
    const response = await fetch(`${base.replace(/\/$/, '')}/rest/v1/pi_subscription_entitlements?${query.toString()}`, {
      headers: { ...getSupabaseServerHeaders(key), Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) return reply({ authenticated: true, active: false, status: 'ledger_unavailable' }, 503);
    const rows = await response.json() as Array<{
      plan_key?: string; status?: string; started_at?: string; expires_at?: string; last_payment_id?: string;
    }>;
    const row = Array.isArray(rows) ? rows[0] : undefined;
    const expires = row?.expires_at ? Date.parse(row.expires_at) : 0;
    const active = Boolean(row && row.plan_key === PI_MONTHLY_PASS.planKey && row.status === 'active' && Number.isFinite(expires) && expires > Date.now());

    return reply({
      authenticated: true,
      active,
      status: active ? 'active' : row ? 'expired' : 'not_subscribed',
      planKey: row?.plan_key ?? null,
      startedAt: row?.started_at ?? null,
      expiresAt: row?.expires_at ?? null,
      paymentsReady,
      plan: { amountPi: PI_MONTHLY_PASS.amountPi, durationDays: PI_MONTHLY_PASS.durationDays },
      features: active ? [
        'live_map_analytics',
        'application_improvement_recommendations',
        'agent_marketplace_and_rental_previews',
        'smart_contract_draft_studio',
      ] : [],
    });
  } catch {
    return reply({ authenticated: false, active: false, status: 'identity_unavailable' }, 503);
  }
}
