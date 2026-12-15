import { NextRequest, NextResponse } from 'next/server';
import { exchangePiAccessToken } from '@/lib/pi-appstudio-auth.mjs';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import { getPiPaymentConfiguration, PiPaymentError } from '@/lib/pi-mainnet-payments.mjs';
import {
  isLinkInspectionPaymentEnabled,
  isPiServiceUsageLedgerReady,
  listAvailablePiServiceUsageCredits,
} from '@/lib/pi-service-payments.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
}

export async function GET(request: NextRequest) {
  if (!isLinkInspectionPaymentEnabled()) {
    return reply({ ok: false, error: 'Paid link inspection is not enabled for this deployment.' }, 503);
  }
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S{20,8192})$/i)?.[1];
  if (!token) return reply({ ok: false, error: 'Sign in with Pi to check available inspection credits.' }, 401);

  try {
    const readiness = getPiGatewayReadiness();
    const config = getPiPaymentConfiguration();
    if (!readiness.paymentsEnabled || !config.configured || !(await isPiServiceUsageLedgerReady())) {
      throw new PiPaymentError('The Link Sentinel payment ledger is not ready.', 503);
    }
    const identity = await exchangePiAccessToken(token);
    if (!identity.scopes.includes('payments')) {
      return reply({ ok: false, error: 'The Pi payments permission is required to use Link Sentinel credits.' }, 403);
    }
    const credits = await listAvailablePiServiceUsageCredits({ uid: identity.user.uid });
    return reply({ ok: true, credits });
  } catch (error) {
    const status = error instanceof PiPaymentError
      ? error.status
      : error instanceof Error && 'status' in error && typeof error.status === 'number' ? error.status : 503;
    return reply({ ok: false, error: error instanceof Error ? error.message : 'The Link Sentinel credit ledger is unavailable.' }, status);
  }
}
