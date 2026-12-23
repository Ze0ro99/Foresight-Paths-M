import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import { getPiServicePromotionStatus, PiPaymentError } from '@/lib/pi-service-payments.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store, private', Vary: 'Cookie' },
  });
}

export async function GET(request: NextRequest) {
  try {
    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ ok: false, error: 'Sign in with Pi to view service-promotion progress.' }, 401);
    const promotion = await getPiServicePromotionStatus({ uid: identity.user.uid });
    return reply({ ok: true, promotion });
  } catch (error) {
    const status = error instanceof PiPaymentError ? error.status : 503;
    return reply({
      ok: false,
      error: error instanceof Error ? error.message : 'The service-promotion status is unavailable.',
    }, status);
  }
}
