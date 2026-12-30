import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import {
  PiPaymentError,
  piPlatformRequest,
  readPiPayment,
} from '@/lib/pi-mainnet-payments.mjs';
import {
  getLinkInspectionPaymentGateway,
  isPiServiceUsageLedgerReady,
  PI_LINK_INSPECTION,
  getLinkInspectionProductForAmount,
  readPiServicePaymentIntent,
  recordPiServicePaymentIntent,
  validateLinkInspectionPayment,
} from '@/lib/pi-service-payments.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';

// Payment reconciliation chains several bounded upstream calls; give the
// function an explicit budget so the platform never cuts it mid-sequence.
export const maxDuration = 30;

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
}

async function getReadyPaymentGateway() {
  const gateway = getLinkInspectionPaymentGateway();
  if (!gateway.ready || !(await isPiServiceUsageLedgerReady(gateway.env))) {
    throw new PiPaymentError('The Link Sentinel payment service is not ready. No scan credit was issued.', 503);
  }
  return gateway;
}

export async function POST(request: NextRequest) {
  const parsed = await readBoundedJsonObject(request, 2048);
  if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);
  const paymentId = typeof parsed.value.paymentId === 'string' ? parsed.value.paymentId.trim() : '';
  const txid = typeof parsed.value.txid === 'string' ? parsed.value.txid.trim() : '';
  if (!/^[A-Za-z0-9_-]{8,160}$/.test(paymentId) || !/^[A-Za-z0-9a-fA-F]{32,160}$/.test(txid)) {
    return reply({ ok: false, error: 'A valid payment identifier and blockchain transaction ID are required.' }, 400);
  }

  try {
    const gateway = await getReadyPaymentGateway();
    const config = gateway.config;
    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ ok: false, error: 'Sign in with Pi to continue.' }, 401);
    if (!identity.scopes.includes('payments')) {
      return reply({ ok: false, error: 'The Pi payments permission is required to complete Link Sentinel checkout.' }, 403);
    }

    const storedIntent = await readPiServicePaymentIntent({ uid: identity.user.uid, paymentId, env: gateway.env, product: gateway.product });
    if (!storedIntent) {
      return reply({ ok: false, error: 'No server-approved Link Sentinel payment intent was found. Completion is blocked.' }, 409);
    }
    const validationProduct = getLinkInspectionProductForAmount(storedIntent.amountStroops, gateway.product);
    const expectedWalletAddress = storedIntent.receivingWalletAddress;
    let payment = await readPiPayment(paymentId, config);
    const validation = validateLinkInspectionPayment(payment, identity.user.uid, expectedWalletAddress, paymentId, gateway.network, validationProduct);
    if (!validation.ok) return reply({ ok: false, error: validation.error }, 422);

    const existingTxid = payment.transaction?.txid;
    if (typeof existingTxid === 'string' && existingTxid !== txid) {
      return reply({ ok: false, error: 'The transaction ID does not match the Pi payment record.' }, 422);
    }

    if (payment.status?.developer_completed !== true) {
      await piPlatformRequest(
        '/payments/' + encodeURIComponent(paymentId) + '/complete',
        { apiKey: config.apiKey, method: 'POST', body: { txid } },
      );
      payment = await readPiPayment(paymentId, config);
    }

    const finalValidation = validateLinkInspectionPayment(payment, identity.user.uid, expectedWalletAddress, paymentId, gateway.network, validationProduct);
    if (!finalValidation.ok) return reply({ ok: false, error: finalValidation.error }, 422);
    if (
      payment.status?.developer_completed !== true ||
      payment.status?.transaction_verified !== true ||
      payment.transaction?.verified !== true ||
      payment.transaction?.txid !== txid ||
      payment.to_address !== expectedWalletAddress
    ) {
      throw new PiPaymentError('Pi has not confirmed the completed transaction on the selected network. No inspection credit was issued.', 409);
    }

    const intent = await recordPiServicePaymentIntent({
      uid: identity.user.uid,
      paymentId,
      status: 'completed',
      txid,
      walletAddress: expectedWalletAddress,
      metadata: payment.metadata,
      senderWalletAddress: payment.from_address,
      direction: payment.direction,
      amountStroops: Number(validationProduct.amountStroops),
      memo: payment.memo,
      developerApproved: payment.status?.developer_approved === true,
      developerCompleted: payment.status?.developer_completed === true,
      transactionVerified: payment.status?.transaction_verified === true,
      transactionObjectVerified: payment.transaction?.verified === true,
      completedAt: new Date().toISOString(),
      verifiedAt: new Date().toISOString(),
      env: gateway.env,
      product: validationProduct,
      network: gateway.network,
    });

    return reply({
      ok: true,
      paymentCompleted: true,
      creditAvailable: true,
      serviceKey: PI_LINK_INSPECTION.serviceKey,
      amountPi: validationProduct.amountPi,
      paymentId,
      txid,
      intent,
    });
  } catch (error) {
    const status = error instanceof PiPaymentError
      ? error.status
      : error instanceof Error && 'status' in error && typeof error.status === 'number' ? error.status : 502;
    return reply({ ok: false, error: error instanceof Error ? error.message : 'Link-inspection payment completion failed.' }, status);
  }
}
