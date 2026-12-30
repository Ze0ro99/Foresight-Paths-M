import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import {
  amountToStroops,
  getPiPaymentConfiguration,
  isPiSubscriptionLedgerReady,
  PI_MONTHLY_PASS,
  PiPaymentError,
  piPlatformRequest,
  readPiPayment,
  recordPiSubscriptionPaymentIntent,
  readPiSubscriptionPaymentIntent,
  recordPiSubscriptionNetworkFeeSnapshot,
  validateMonthlyPayment,
} from '@/lib/pi-mainnet-payments.mjs';
import { resolveD1SubscriptionLedger } from '@/lib/db/pi-d1-subscription-runtime.mjs';
import { isPiSubscriptionsMaintenance } from '@/lib/pi-subscription-maintenance.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';
import { fetchMainnetHorizonFeeStats } from '@/lib/pi-horizon-fees.mjs';

// Payment reconciliation chains several bounded upstream calls; give the
// function an explicit budget so the platform never cuts it mid-sequence.
export const maxDuration = 30;

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type PiPaymentDTO = {
  identifier: string;
  from_address: string;
  amount: number;
  memo: string;
  metadata: typeof PI_MONTHLY_PASS.metadata;
  network: string;
  direction: string;
  status?: {
    developer_approved?: boolean;
    developer_completed?: boolean;
    cancelled?: boolean;
    user_cancelled?: boolean;
    developer_cancelled?: boolean;
  };
};

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
}

async function captureNetworkFeeEstimate(uid: string, paymentId: string) {
  try {
    const feeStats = await fetchMainnetHorizonFeeStats();
    if (!feeStats) return { status: 'unavailable' as const, estimate: null };
    const recorded = await recordPiSubscriptionNetworkFeeSnapshot({ uid, paymentId, feeStats });
    return {
      status: recorded.status,
      estimate: recorded.snapshot ? {
        estimatePi: recorded.snapshot.estimatePi,
        baseFeePi: recorded.snapshot.baseFeePi,
        estimateBasis: recorded.snapshot.estimateBasis,
        lastLedger: recorded.snapshot.lastLedger,
        quotedAt: recorded.snapshot.quotedAt,
      } : null,
    };
  } catch {
    return { status: 'unavailable' as const, estimate: null };
  }
}

async function persistApprovedPayment({
  d1,
  uid,
  paymentId,
  payment,
  walletAddress,
}: {
  d1: Awaited<ReturnType<typeof resolveD1SubscriptionLedger>>;
  uid: string;
  paymentId: string;
  payment: PiPaymentDTO;
  walletAddress: string;
}) {
  if (d1.enabled) {
    const stroops = amountToStroops(payment.amount);
    if (stroops !== PI_MONTHLY_PASS.amountStroops) {
      throw new PiPaymentError('The Pi payment amount does not match the monthly Premium pass.', 422);
    }
    return d1.ledger!.recordApprovedIntent({
      paymentId,
      piUid: uid,
      senderWalletAddress: payment.from_address,
      receivingWalletAddress: walletAddress,
      network: payment.network,
      direction: payment.direction,
      planKey: PI_MONTHLY_PASS.planKey,
      amountStroops: Number(stroops),
      memo: payment.memo,
      developerApproved: payment.status?.developer_approved === true,
      cancelled: payment.status?.cancelled === true ||
        payment.status?.user_cancelled === true ||
        payment.status?.developer_cancelled === true,
      metadata: payment.metadata,
    });
  }
  return recordPiSubscriptionPaymentIntent({
    uid,
    paymentId,
    status: 'approved',
    walletAddress,
    metadata: payment.metadata,
  });
}

export async function POST(request: NextRequest) {
  const parsed = await readBoundedJsonObject(request, 2048);
  if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);
  const paymentId = typeof parsed.value.paymentId === 'string' ? parsed.value.paymentId.trim() : '';
  if (!/^[A-Za-z0-9_-]{8,160}$/.test(paymentId)) {
    return reply({ ok: false, error: 'A valid Pi payment identifier is required.' }, 400);
  }

  try {
    const d1 = await resolveD1SubscriptionLedger();
    if (d1.enabled && !d1.ready) {
      return reply({ ok: false, error: 'The isolated D1 subscription ledger is enabled but not ready. No Pi payment was approved.' }, 503);
    }

    const readiness = getPiGatewayReadiness();
    const config = getPiPaymentConfiguration(process.env, {
      ledgerReadyOverride: d1.enabled ? d1.ready : null,
    });
    const paymentsConfigured = d1.enabled
      ? readiness.mainnetIdentityReady && config.configured
      : readiness.paymentsEnabled && config.configured;
    if (!paymentsConfigured) {
      return reply({ ok: false, error: 'Mainnet payments are not enabled for this app yet. Complete the required Pi identity, app wallet and Incoming Multisig setup first.' }, 503);
    }

    if (!d1.enabled && !(await isPiSubscriptionLedgerReady())) {
      return reply({ ok: false, error: 'The monthly subscription ledger migration is not applied or is unavailable. No Pi payment has been approved.' }, 503);
    }

    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ ok: false, error: 'Sign in with Pi to continue.' }, 401);
    if (!identity.scopes.includes('payments')) {
      return reply({ ok: false, error: 'The Pi payments permission was not granted. Authenticate again and approve the payments scope.' }, 403);
    }

    const storedIntent = d1.enabled
      ? await d1.ledger!.readPaymentIntent(paymentId, identity.user.uid)
      : await readPiSubscriptionPaymentIntent({ uid: identity.user.uid, paymentId });
    if (storedIntent?.status === 'cancelled') {
      return reply({ ok: false, error: 'This payment intent was cancelled and cannot be approved again.' }, 409);
    }

    const subscriptionsMaintenance = isPiSubscriptionsMaintenance(process.env);
    if (subscriptionsMaintenance && storedIntent?.status !== 'approved') {
      return reply({
        ok: false,
        code: 'PI_SUBSCRIPTIONS_MAINTENANCE',
        error: 'New Premium subscription approvals are temporarily paused. Existing approved payments can still be reconciled.',
      }, 503);
    }

    const expectedWalletAddress = storedIntent?.receivingWalletAddress ?? config.walletAddress;
    let payment = await readPiPayment(paymentId, config);
    if (payment.identifier !== paymentId) {
      return reply({ ok: false, error: 'The Pi payment identifier did not match the requested payment.' }, 422);
    }
    const validation = validateMonthlyPayment(payment, identity.user.uid, expectedWalletAddress);
    if (!validation.ok) return reply({ ok: false, error: validation.error }, 422);
    if (payment.status?.developer_completed === true) {
      return reply({ ok: false, error: 'This payment is already completed. Refresh your subscription status instead of approving it again.' }, 409);
    }

    if (subscriptionsMaintenance && payment.status?.developer_approved !== true) {
      return reply({
        ok: false,
        code: 'PI_SUBSCRIPTIONS_MAINTENANCE',
        error: 'New Premium subscription approvals are temporarily paused. An existing server-approved payment can still be reconciled.',
      }, 503);
    }

    if (payment.status?.developer_approved !== true) {
      await piPlatformRequest(
        `/payments/${encodeURIComponent(paymentId)}/approve`,
        { apiKey: config.apiKey, method: 'POST' },
      );
      payment = await readPiPayment(paymentId, config);
      if (payment.identifier !== paymentId) {
        return reply({ ok: false, error: 'The Pi approval read-back returned a different payment identifier.' }, 422);
      }
    }

    const finalValidation = validateMonthlyPayment(payment, identity.user.uid, expectedWalletAddress);
    if (!finalValidation.ok) return reply({ ok: false, error: finalValidation.error }, 422);
    if (payment.status?.developer_approved !== true || payment.status?.developer_completed === true) {
      throw new PiPaymentError('Pi did not confirm the approved, incomplete U2A payment on read-back.', 409);
    }

    const intent = await persistApprovedPayment({
      d1,
      uid: identity.user.uid,
      paymentId,
      payment: payment as PiPaymentDTO,
      walletAddress: expectedWalletAddress,
    });
    const networkFeeEstimate = d1.enabled
      ? { status: 'not_persisted_to_supabase', estimate: null }
      : await captureNetworkFeeEstimate(identity.user.uid, paymentId);
    return reply({
      ok: true,
      approved: true,
      paymentId,
      idempotent: intent.idempotent === true,
      intent,
      networkFeeEstimate,
      ledger: d1.enabled ? 'cloudflare_d1' : 'supabase',
    });
  } catch (error) {
    const status = error instanceof PiPaymentError
      ? error.status
      : error instanceof Error && 'status' in error && typeof error.status === 'number' ? error.status : 502;
    return reply({ ok: false, error: error instanceof Error ? error.message : 'Payment approval failed.' }, status);
  }
}
