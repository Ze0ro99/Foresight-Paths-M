import { NextRequest, NextResponse } from 'next/server';
import { exchangePiAccessToken } from '@/lib/pi-appstudio-auth.mjs';
import { PiPaymentError } from '@/lib/pi-mainnet-payments.mjs';
import {
  isLinkInspectionPaymentEnabled,
  isPiServiceUsageLedgerReady,
  listAvailablePiServiceUsageCredits,
  getLinkInspectionRuntimeConfig,
} from '@/lib/pi-service-payments.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
}

export async function GET(request: NextRequest) {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S{20,8192})$/i)?.[1];
  if (!token) return reply({ ok: false, error: 'Sign in with Pi to check available inspection credits.' }, 401);

  try {
    const runtimeConfig = getLinkInspectionRuntimeConfig();
    if (!(await isPiServiceUsageLedgerReady(runtimeConfig.env))) {
      throw new PiPaymentError('The Link Sentinel payment ledger is not ready.', 503);
    }
    const identity = await exchangePiAccessToken(token);
    const credits = await listAvailablePiServiceUsageCredits({ uid: identity.user.uid, env: runtimeConfig.env, product: runtimeConfig.product });
    return reply({
      ok: true,
      credits,
      purchaseEnabled: isLinkInspectionPaymentEnabled(),
    });
  } catch (error) {
    const status = error instanceof PiPaymentError
      ? error.status
      : error instanceof Error && 'status' in error && typeof error.status === 'number' ? error.status : 503;
    return reply({ ok: false, error: error instanceof Error ? error.message : 'The Link Sentinel credit ledger is unavailable.' }, status);
  }
}
