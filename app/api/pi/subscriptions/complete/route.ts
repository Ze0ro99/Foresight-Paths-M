import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import {
  amountToStroops,
  getPiPaymentConfiguration,
  grantMonthlySubscription,
  isPiSubscriptionLedgerReady,
  PI_MONTHLY_PASS,
  PiPaymentError,
  piPlatformRequest,
  readPiPayment,
  recordPiSubscriptionPaymentIntent,
  readPiSubscriptionPaymentIntent,
  validateMonthlyPayment,
} from '@/lib/pi-mainnet-payments.mjs';
import { resolveD1SubscriptionLedger } from '@/lib/db/pi-d1-subscription-runtime.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';

// Payment reconciliation chains several bounded upstream calls; give the
// function an explicit budget so the platform never cuts it mid-sequence.
export const maxDuration = 30;

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type PiPaymentDTO = {
  identifier: string;
  user_uid: string;
  amount: number;
  memo: string;
  metadata: typeof PI_MONTHLY_PASS.metadata;
  from_address: string;
  to_address: string;
  direction: string;
  network: string;
  status?: {
    developer_approved?: boolean;
    developer_completed?: boolean;
    transaction_verified?: boolean;
    cancelled?: boolean;
    user_cancelled?: boolean;
    developer_cancelled?: boolean;
  };
  transaction?: null | { txid?: string; verified?: boolean };
};

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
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
    const d1 = await resolveD1SubscriptionLedger();
    if (d1.enabled && !d1.ready) {
      return reply({ ok: false, error: 'The isolated D1 subscription ledger is enabled but not ready. No entitlement was granted.' }, 503);
    }

    const readiness = getPiGatewayReadiness();
    const config = getPiPaymentConfiguration(process.env, {
      ledgerReadyOverride: d1.enabled ? d1.ready : null,
    });
    const paymentsConfigured = d1.enabled
      ? readiness.mainnetIdentityReady && config.configured
      : readiness.paymentsEnabled && config.configured;
    if (!paymentsConfigured) {
      return reply({ ok: false, error: 'Mainnet payment completion is not enabled for this app.' }, 503);
    }
    if (!d1.enabled && !(await isPiSubscriptionLedgerReady())) {
      return reply({ ok: false, error: 'The secure monthly subscription ledger is unavailable. No entitlement was granted.' }, 503);
    }

    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ ok: false, error: 'Sign in with Pi to continue.' }, 401);
    if (!identity.scopes.includes('payments')) {
      return reply({ ok: false, error: 'The Pi payments permission is required to complete this purchase.' }, 403);
    }

    const storedIntent = d1.enabled
      ? await d1.ledger!.readPaymentIntent(paymentId, identity.user.uid)
      : await readPiSubscriptionPaymentIntent({ uid: identity.user.uid, paymentId });
    if (!storedIntent) {
      return reply({ ok: false, error: 'No server-approved payment intent was found. Completion is blocked until the original approval is reconciled.' }, 409);
    }
    if (storedIntent.status === 'cancelled') {
      return reply({ ok: false, error: 'This payment intent was cancelled and cannot be completed.' }, 409);
    }

    const expectedWalletAddress = storedIntent.receivingWalletAddress;
    let payment = await readPiPayment(paymentId, config);
    if (payment.identifier !== paymentId) {
      return reply({ ok: false, error: 'The Pi payment identifier did not match the requested payment.' }, 422);
    }
    const validation = validateMonthlyPayment(payment, identity.user.uid, expectedWalletAddress);
    if (!validation.ok) return reply({ ok: false, error: validation.error }, 422);
    if (payment.status?.developer_approved !== true) {
      return reply({ ok: false, error: 'Pi has not confirmed server-side approval of this payment.' }, 409);
    }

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
      if (payment.identifier !== paymentId) {
        return reply({ ok: false, error: 'The completed Pi payment read-back returned a different payment identifier.' }, 422);
      }
    }

    const finalValidation = validateMonthlyPayment(payment, identity.user.uid, expectedWalletAddress);
    if (!finalValidation.ok) return reply({ ok: false, error: finalValidation.error }, 422);
    if (
      payment.status?.developer_approved !== true ||
      payment.status?.developer_completed !== true ||
      payment.status?.transaction_verified !== true ||
      payment.transaction?.verified !== true ||
      payment.transaction?.txid !== txid ||
      payment.to_address !== expectedWalletAddress
    ) {
      throw new PiPaymentError('Pi has not yet confirmed the completed Mainnet transaction on read-back. No subscription time has been granted.', 409);
    }

    if (d1.enabled) {
      const stroops = amountToStroops(payment.amount);
      if (stroops !== PI_MONTHLY_PASS.amountStroops) {
        throw new PiPaymentError('The completed Pi receipt amount does not match the monthly pass.', 422);
      }
      const now = new Date().toISOString();
      const result = await d1.ledger!.recordCompletedPayment({
        paymentId,
        piUid: identity.user.uid,
        senderWalletAddress: payment.from_address,
        receivingWalletAddress: expectedWalletAddress,
        network: payment.network,
        direction: payment.direction,
        planKey: PI_MONTHLY_PASS.planKey,
        amountStroops: Number(stroops),
        metadata: payment.metadata,
        memo: payment.memo,
        txid,
        developerApproved: payment.status.developer_approved === true,
        developerCompleted: payment.status.developer_completed === true,
        transactionVerified: payment.status.transaction_verified === true,
        transactionObjectVerified: payment.transaction.verified === true,
        cancelled: payment.status.cancelled === true ||
          payment.status.user_cancelled === true ||
          payment.status.developer_cancelled === true,
        completedAt: now,
        verifiedAt: now,
      });
      return reply({
        ok: true,
        paymentCompleted: true,
        paymentIntent: { status: 'completed', paymentId, txid },
        entitlement: result.entitlement,
        journal: result.journal,
        ledger: 'cloudflare_d1',
      });
    }

    const paymentIntent = await recordPiSubscriptionPaymentIntent({
      uid: identity.user.uid,
      paymentId,
      status: 'completed',
      txid,
      walletAddress: expectedWalletAddress,
      metadata: payment.metadata,
    });
    const entitlement = await grantMonthlySubscription({
      uid: identity.user.uid,
      paymentId,
      txid,
      network: payment.network,
    });
    return reply({ ok: true, paymentCompleted: true, paymentIntent, entitlement, ledger: 'supabase' });
  } catch (error) {
    const status = error instanceof PiPaymentError
      ? error.status
      : error instanceof Error && 'status' in error && typeof error.status === 'number' ? error.status : 502;
    return reply({ ok: false, error: error instanceof Error ? error.message : 'Payment completion failed.' }, status);
  }
}
