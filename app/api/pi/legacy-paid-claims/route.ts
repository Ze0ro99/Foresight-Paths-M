import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import {
  getPiPaymentConfiguration,
  readPiPayment,
  PI_MONTHLY_PASS,
  amountToStroops,
} from '@/lib/pi-mainnet-payments.mjs';
import { claimPiLegacyPaidAccount, getPiLegacyPaidImportStatus, importPiLegacyPaidAccounts } from '@/lib/pi-legacy-paid-claims.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
}

function isLegacyPaidClaimsEnabled() {
  return process.env.PI_LEGACY_PAID_CLAIMS_ENABLED === 'true';
}

function isLegacyPaidImportEnabled() {
  return process.env.PI_LEGACY_PAID_IMPORT_ENABLED === 'true';
}

function isLegacyPaidAdmin(uid: string) {
  const allowed = (process.env.PI_LEGACY_PAID_ADMIN_UIDS || '')
    .split(/[\s,;]+/)
    .map((value) => value.trim())
    .filter(Boolean);
  return allowed.includes(uid);
}

function validWalletAddress(value: unknown): value is string {
  return typeof value === 'string' && /^G[A-Z2-7]{55}$/.test(value.trim());
}

function validUid(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length >= 3 && value.trim().length <= 160;
}

export async function GET(request: NextRequest) {
  if (!isLegacyPaidClaimsEnabled() && !isLegacyPaidImportEnabled()) {
    return reply({ authenticated: false, enabled: false, importEnabled: false, admin: false, status: 'disabled' });
  }
  try {
    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ authenticated: false }, 401);
    if (isLegacyPaidAdmin(identity.user.uid) && isLegacyPaidImportEnabled()) {
      const status = await getPiLegacyPaidImportStatus();
      return reply({ authenticated: true, enabled: isLegacyPaidClaimsEnabled(), importEnabled: true, admin: true, ...status });
    }
    return reply({ authenticated: true, enabled: isLegacyPaidClaimsEnabled(), importEnabled: false, admin: false });
  } catch {
    return reply({ authenticated: false, error: 'Legacy payment entitlement status is temporarily unavailable.' }, 503);
  }
}

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return reply({ ok: false, error: 'Same-origin admin import is required.' }, 403);
  }
  const parsed = await readBoundedJsonObject(request, 24_000);
  if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);
  try {
    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ ok: false, error: 'A verified Pi sign-in session is required.' }, 401);

    if (parsed.value.action === 'claim') {
      if (!isLegacyPaidClaimsEnabled()) {
        return reply({ ok: true, enabled: false, claim: { status: 'disabled', reason: 'feature_disabled' } });
      }
      const claim = await claimPiLegacyPaidAccount(identity.user.uid);
      return reply({ ok: true, enabled: true, claim });
    }

    if (!isLegacyPaidImportEnabled()) {
      return reply({ ok: false, enabled: false, error: 'Legacy paid import is not enabled on this network.' }, 503);
    }
    if (!isLegacyPaidAdmin(identity.user.uid)) {
      return reply({ ok: false, error: 'This Pi account is not authorized to import legacy payment claims.' }, 403);
    }
    if (!Array.isArray(parsed.value.records) || parsed.value.records.length !== 18) {
      return reply({ ok: false, error: 'Exactly 18 verified account/payment records are required.' }, 400);
    }

    const records = parsed.value.records as Array<Record<string, unknown>>;
    const seenUids = new Set<string>();
    const seenWallets = new Set<string>();
    const seenPaymentIds = new Set<string>();
    const config = getPiPaymentConfiguration();
    if (!config.apiKey || !/^G[A-Z2-7]{55}$/.test(config.walletAddress)) {
      return reply({ ok: false, error: 'Read-only Pi payment verification is not configured.' }, 503);
    }

    const verified = [];
    for (const record of records) {
      const walletAddress = record.walletAddress;
      const paymentId = record.paymentId;
      if (!validWalletAddress(walletAddress) ||
          typeof paymentId !== 'string' || !/^[A-Za-z0-9_-]{8,160}$/.test(paymentId.trim())) {
        return reply({ ok: false, error: 'Each row needs the sender wallet address and original Pi payment ID.' }, 400);
      }
      const cleanWallet = walletAddress.trim();
      const cleanPaymentId = paymentId.trim();
      if (seenWallets.has(cleanWallet) || seenPaymentIds.has(cleanPaymentId)) {
        return reply({ ok: false, error: 'Wallet addresses and payment IDs must be unique across the 18 rows.' }, 400);
      }
      seenWallets.add(cleanWallet);
      seenPaymentIds.add(cleanPaymentId);

      const payment = await readPiPayment(cleanPaymentId, { apiKey: config.apiKey });
      const piUid = payment?.user_uid;
      if (!validUid(piUid) || piUid.trim() !== piUid || seenUids.has(piUid)) {
        return reply({ ok: false, error: 'The official Pi payment receipt did not return a unique, valid Pi UID. No claims were imported.' }, 422);
      }
      const cleanUid = piUid;
      seenUids.add(cleanUid);
      const amountStroops = amountToStroops(payment.amount);
      const metadata = payment.metadata && typeof payment.metadata === 'object' ? payment.metadata : {};
      const validReceipt =
        payment.identifier === cleanPaymentId &&
        payment.user_uid === cleanUid &&
        payment.direction === 'user_to_app' &&
        payment.network === 'Pi Network' &&
        payment.from_address === cleanWallet &&
        payment.to_address === config.walletAddress &&
        payment.memo === PI_MONTHLY_PASS.memo &&
        metadata.app === PI_MONTHLY_PASS.metadata.app &&
        metadata.planKey === PI_MONTHLY_PASS.planKey &&
        Number(metadata.durationDays) === PI_MONTHLY_PASS.durationDays &&
        Number(metadata.schemaVersion) === PI_MONTHLY_PASS.metadata.schemaVersion &&
        amountStroops === PI_MONTHLY_PASS.amountStroops &&
        payment.status?.developer_approved === true &&
        payment.status?.developer_completed === true &&
        payment.status?.transaction_verified === true &&
        payment.transaction?.verified === true &&
        typeof payment.transaction?.txid === 'string' &&
        /^[A-Fa-f0-9]{32,160}$/.test(payment.transaction.txid);
      if (!validReceipt) {
        return reply({ ok: false, error: 'A row did not match a verified, completed Mainnet Premium U2A receipt. No claims were imported.' }, 422);
      }
      verified.push({
        pi_uid: cleanUid,
        wallet_address: cleanWallet,
        payment_id: cleanPaymentId,
        txid: payment.transaction.txid,
        amount_stroops: amountStroops.toString(),
        payment_memo: payment.memo,
      });
    }

    const result = await importPiLegacyPaidAccounts({ adminUid: identity.user.uid, records: verified });
    return reply(result, result.ok === true ? 200 : 422);
  } catch {
    return reply({ ok: false, error: 'The 18 original payment receipts could not all be verified or imported. No partial grant was made.' }, 503);
  }
}
