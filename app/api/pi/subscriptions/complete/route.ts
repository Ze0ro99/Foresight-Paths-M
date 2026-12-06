import { NextRequest, NextResponse } from 'next/server';
import { exchangePiAccessToken } from '@/lib/pi-appstudio-auth.mjs';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import {
  amountToStroops,
  getPiPaymentConfiguration,
  grantMonthlySubscription,
  PiPaymentError,
  piPlatformRequest,
  readPiPayment,
  recordPiSubscriptionPaymentIntent,
  validateMonthlyPayment,
} from '@/lib/pi-mainnet-payments.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
}

export async function POST(request: NextRequest) {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S{20,8192})$/i)?.[1];
  if (!token) return reply({ ok: false, error: 'Sign in with Pi and grant the payments permission first.' }, 401);

  const parsed = await readBoundedJsonObject(request, 2048);
  if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);
  const paymentId = typeof parsed.value.paymentId === 'string' ? parsed.value.paymentId.trim() : '';
  const txid = typeof parsed.value.txid === 'string' ? parsed.value.txid.trim() : '';
  if (!/^[A-Za-z0-9_-]{8,160}$/.test(paymentId) || !/^[A-Za-z0-9a-fA-F]{32,160}$/.test(txid)) {
    return reply({ ok: false, error: 'A valid payment identifier and blockchain transaction ID are required.' }, 400);
  }

  try {
    const readiness = getPiGatewayReadiness();
    const config = getPiPaymentConfiguration();
    if (!readiness.paymentsEnabled || !config.configured) {
      return reply({ ok: false, error: 'Mainnet payment completion is not enabled for this app.' }, 503);
    }

    const identity = await exchangePiAccessToken(token);
    if (!identity.scopes.includes('payments')) {
      return reply({ ok: false, error: 'The Pi payments permission is required to complete this purchase.' }, 403);
    }
    let payment = await readPiPayment(paymentId, config);
    const validation = validateMonthlyPayment(payment, identity.user.uid, config.walletAddress);
    if (!validation.ok) return reply({ ok: false, error: validation.error }, 422);

    const existingTxid = payment.transaction?.txid;
    if (typeof existingTxid === 'string' && existingTxid !== txid) {
      return reply({ ok: false, error: 'The transaction ID does not match the Pi payment record.' }, 422);
    }

    if (payment.status?.developer_completed !== true) {
      await piPlatformRequest(
        `/payments/${encodeURIComponent(paymentId)}/complete`,
        { apiKey: config.apiKey, method: 'POST', body: { txid } },
      );
      payment = await readPiPayment(paymentId, config);
    }

    const finalValidation = validateMonthlyPayment(payment, identity.user.uid, config.walletAddress);
    if (!finalValidation.ok) return reply({ ok: false, error: finalValidation.error }, 422);
    if (
      payment.status?.developer_completed !== true ||
      payment.status?.transaction_verified !== true ||
      payment.transaction?.verified !== true ||
      payment.transaction?.txid !== txid ||
      payment.to_address !== config.walletAddress
    ) {
      throw new PiPaymentError('Pi has not yet confirmed the completed Mainnet transaction. No subscription time has been granted.', 409);
    }

    const paymentIntent = await recordPiSubscriptionPaymentIntent({
      uid: identity.user.uid,
      paymentId,
      status: 'completed',
      txid,
      walletAddress: config.walletAddress,
      metadata: payment.metadata,
      amountStroops: Number(amountToStroops(payment.amount)),
    });

    const entitlement = await grantMonthlySubscription({
      uid: identity.user.uid,
      paymentId,
      txid,
      network: payment.network,
      amountStroops: Number(amountToStroops(payment.amount)),
    });

    return reply({ ok: true, paymentCompleted: true, paymentIntent, entitlement });
  } catch (error) {
    const status = error instanceof PiPaymentError
      ? error.status
      : error instanceof Error && 'status' in error && typeof error.status === 'number' ? error.status : 502;
    return reply({ ok: false, error: error instanceof Error ? error.message : 'Payment completion failed.' }, status);
  }
}
