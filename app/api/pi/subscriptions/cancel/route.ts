import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import {
  getPiPaymentConfiguration,
  PI_MONTHLY_PASS,
  PiPaymentError,
  piPlatformRequest,
  readPiPayment,
  readPiSubscriptionPaymentIntent,
  recordPiSubscriptionPaymentIntent,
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
    cancelled?: boolean;
    user_cancelled?: boolean;
    developer_cancelled?: boolean;
  };
  transaction?: null | { txid?: string; verified?: boolean };
};

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
}

function paymentIsCancelled(payment: PiPaymentDTO) {
  return payment.status?.cancelled === true ||
    payment.status?.user_cancelled === true ||
    payment.status?.developer_cancelled === true;
}

/**
 * Reconcile the Pi SDK onCancel callback with Pi Platform and the private
 * intent ledger. Cancellation is allowed only before a blockchain transaction
 * has been submitted; it never creates or grants an entitlement.
 */
export async function POST(request: NextRequest) {
  const parsed = await readBoundedJsonObject(request, 2048);
  if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);
  const paymentId = typeof parsed.value.paymentId === 'string' ? parsed.value.paymentId.trim() : '';
  if (!/^[A-Za-z0-9_-]{8,160}$/.test(paymentId)) {
    return reply({ ok: false, error: 'A valid Pi payment identifier is required.' }, 400);
  }

  try {
    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ ok: false, error: 'Sign in with Pi to cancel this payment.' }, 401);
    if (!identity.scopes.includes('payments')) {
      return reply({ ok: false, error: 'The Pi payments permission is required to cancel this payment.' }, 403);
    }

    // Cancellation must remain available after new-checkout flags are disabled.
    // It still requires the server API key and the app's configured receiving wallet.
    const config = getPiPaymentConfiguration(process.env);
    if (!config.apiKey || !/^G[A-Z2-7]{55}$/.test(config.walletAddress)) {
      return reply({ ok: false, error: 'Pi payment cancellation is not configured on this server.' }, 503);
    }

    const d1 = await resolveD1SubscriptionLedger();
    let storedIntent: Awaited<ReturnType<typeof readPiSubscriptionPaymentIntent>> = null;
    let ledgerReadAvailable = false;
    if (d1.enabled && d1.ready) {
      storedIntent = await d1.ledger!.readPaymentIntent(paymentId, identity.user.uid);
      ledgerReadAvailable = true;
    } else if (!d1.enabled) {
      try {
        storedIntent = await readPiSubscriptionPaymentIntent({
          uid: identity.user.uid,
          paymentId,
        });
        ledgerReadAvailable = true;
      } catch {
        // Do not block an already-cancelled Pi transaction solely because the
        // private ledger is unreachable. The response will flag reconciliation.
        ledgerReadAvailable = false;
      }
    }

    if (storedIntent?.status === 'completed') {
      return reply({ ok: false, error: 'A completed payment cannot be cancelled. Refresh the subscription status instead.' }, 409);
    }

    const expectedWalletAddress = storedIntent?.receivingWalletAddress ?? config.walletAddress;
    let payment = await readPiPayment(paymentId, config) as PiPaymentDTO;
    if (payment.identifier !== paymentId) {
      return reply({ ok: false, error: 'The Pi payment identifier did not match the requested payment.' }, 422);
    }

    const validation = validateMonthlyPayment(
      payment,
      identity.user.uid,
      expectedWalletAddress,
      { allowCancelled: true },
    );
    if (!validation.ok) return reply({ ok: false, error: validation.error }, 422);

    const hasSubmittedTransaction = typeof payment.transaction?.txid === 'string' &&
      payment.transaction.txid.trim().length > 0;
    if (payment.status?.developer_completed === true || hasSubmittedTransaction) {
      return reply({
        ok: false,
        error: 'A blockchain transaction has already been submitted. Complete or reconcile that payment instead of cancelling it.',
      }, 409);
    }

    if (!paymentIsCancelled(payment)) {
      await piPlatformRequest(
        `/payments/${encodeURIComponent(paymentId)}/cancel`,
        { apiKey: config.apiKey, method: 'POST' },
      );
      payment = await readPiPayment(paymentId, config) as PiPaymentDTO;
      if (payment.identifier !== paymentId) {
        return reply({ ok: false, error: 'The Pi cancellation read-back returned a different payment identifier.' }, 422);
      }
    }

    const finalValidation = validateMonthlyPayment(
      payment,
      identity.user.uid,
      expectedWalletAddress,
      { allowCancelled: true },
    );
    if (!finalValidation.ok) return reply({ ok: false, error: finalValidation.error }, 422);
    if (!paymentIsCancelled(payment)) {
      throw new PiPaymentError('Pi did not confirm the cancelled payment on read-back.', 409);
    }
    if (payment.status?.developer_completed === true ||
        (typeof payment.transaction?.txid === 'string' && payment.transaction.txid.trim())) {
      throw new PiPaymentError('Pi reports a submitted transaction for this payment. Cancellation was not recorded locally.', 409);
    }

    let intentRecorded = false;
    if (storedIntent && ledgerReadAvailable) {
      if (d1.enabled) {
        const result = await d1.ledger!.recordCancelledIntent({
          paymentId,
          piUid: identity.user.uid,
        });
        if (result.status !== 'cancelled') {
          throw new PiPaymentError('Pi confirmed cancellation, but the D1 intent could not be reconciled.', 503);
        }
      } else {
        const result = await recordPiSubscriptionPaymentIntent({
          uid: identity.user.uid,
          paymentId,
          status: 'cancelled',
          walletAddress: expectedWalletAddress,
          metadata: payment.metadata,
        });
        if (result.status !== 'cancelled') {
          throw new PiPaymentError('Pi confirmed cancellation, but the private intent ledger could not be reconciled.', 503);
        }
      }
      intentRecorded = true;
    }

    return reply({
      ok: true,
      cancelled: true,
      paymentId,
      intentRecorded,
      reconciliationRequired: !ledgerReadAvailable,
      ledger: d1.enabled ? 'cloudflare_d1' : 'supabase',
    });
  } catch (error) {
    const status = error instanceof PiPaymentError
      ? error.status
      : error instanceof Error && 'status' in error && typeof error.status === 'number' ? error.status : 503;
    return reply({ ok: false, error: error instanceof Error ? error.message : 'Payment cancellation failed.' }, status);
  }
}
