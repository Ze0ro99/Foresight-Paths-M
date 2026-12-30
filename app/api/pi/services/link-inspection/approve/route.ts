import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import {
  PiPaymentError,
  piPlatformRequest,
  readPiPayment,
} from '@/lib/pi-mainnet-payments.mjs';
import {
  isLinkInspectionPaymentEnabled,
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
  if (!isLinkInspectionPaymentEnabled() || !gateway.ready || !(await isPiServiceUsageLedgerReady(gateway.env))) {
    throw new PiPaymentError('The Link Sentinel payment service is not ready. No payment was approved.', 503);
  }
  return gateway;
}

export async function POST(request: NextRequest) {
  const parsed = await readBoundedJsonObject(request, 2048);
  if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);
  const paymentId = typeof parsed.value.paymentId === 'string' ? parsed.value.paymentId.trim() : '';
  if (!/^[A-Za-z0-9_-]{8,160}$/.test(paymentId)) {
    return reply({ ok: false, error: 'A valid Pi payment identifier is required.' }, 400);
  }

  try {
    const gateway = await getReadyPaymentGateway();
    const config = gateway.config;
    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ ok: false, error: 'Sign in with Pi to continue.' }, 401);
    if (!identity.scopes.includes('payments')) {
      return reply({ ok: false, error: 'The Pi payments permission is required for Link Sentinel.' }, 403);
    }

    const storedIntent = await readPiServicePaymentIntent({ uid: identity.user.uid, paymentId, env: gateway.env, product: gateway.product });
    const validationProduct = getLinkInspectionProductForAmount(storedIntent?.amountStroops, gateway.product);
    if (storedIntent?.status === 'completed') {
      return reply({ ok: false, error: 'This link-inspection payment is already completed. Start a new inspection payment.' }, 409);
    }

    let payment = await readPiPayment(paymentId, config);
    if (payment.identifier !== paymentId) {
      return reply({ ok: false, error: 'The Pi payment identifier did not match the requested payment.' }, 422);
    }
    const validation = validateLinkInspectionPayment(payment, identity.user.uid, config.walletAddress, paymentId, gateway.network, validationProduct);
    if (!validation.ok) return reply({ ok: false, error: validation.error }, 422);
    if (payment.status?.developer_completed === true) {
      return reply({ ok: false, error: 'The payment is already completed. Reconcile its existing receipt before starting another inspection.' }, 409);
    }

    if (payment.status?.developer_approved !== true) {
      await piPlatformRequest(
        '/payments/' + encodeURIComponent(paymentId) + '/approve',
        { apiKey: config.apiKey, method: 'POST' },
      );
      // Read the PaymentDTO back from Pi after approval, exactly as the
      // subscription approve route does: the approve response alone is never
      // trusted to record the intent. A retry after a lost response lands
      // here with developer_approved already true and skips the POST, so
      // approval stays idempotent and no second entitlement can be created.
      payment = await readPiPayment(paymentId, config);
      if (payment.identifier !== paymentId) {
        return reply({ ok: false, error: 'The Pi approval read-back returned a different payment identifier.' }, 422);
      }
    }
    const finalValidation = validateLinkInspectionPayment(payment, identity.user.uid, config.walletAddress, paymentId, gateway.network, validationProduct);
    if (!finalValidation.ok) return reply({ ok: false, error: finalValidation.error }, 422);
    if (payment.status?.developer_approved !== true || payment.status?.developer_completed === true) {
      throw new PiPaymentError('Pi did not confirm the approved, incomplete link-inspection payment on read-back.', 409);
    }

    const intent = await recordPiServicePaymentIntent({
      uid: identity.user.uid,
      paymentId,
      status: 'approved',
      walletAddress: config.walletAddress,
      metadata: payment.metadata,
      senderWalletAddress: payment.from_address,
      direction: payment.direction,
      amountStroops: Number(validationProduct.amountStroops),
      memo: payment.memo,
      developerApproved: payment.status?.developer_approved === true,
      developerCompleted: false,
      transactionVerified: false,
      transactionObjectVerified: false,
      env: gateway.env,
      product: validationProduct,
      network: gateway.network,
    });
    return reply({
      ok: true,
      approved: true,
      idempotent: intent.idempotent === true,
      paymentId,
      serviceKey: PI_LINK_INSPECTION.serviceKey,
      amountPi: validationProduct.amountPi,
      intent,
    });
  } catch (error) {
    const status = error instanceof PiPaymentError
      ? error.status
      : error instanceof Error && 'status' in error && typeof error.status === 'number' ? error.status : 502;
    return reply({ ok: false, error: error instanceof Error ? error.message : 'Link-inspection payment approval failed.' }, status);
  }
}
