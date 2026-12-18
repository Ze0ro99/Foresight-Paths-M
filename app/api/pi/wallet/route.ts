import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import { getStoredPremiumEntitlement } from '@/lib/pi-monthly-entitlement.mjs';
import {
  getSupabaseServerHeaders,
  getSupabaseServerKey,
  getSupabaseServerKeyKind,
  getSupabaseServerUrl,
} from '@/lib/supabase-server-headers.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 15;

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store, private', Vary: 'Cookie' },
  });
}

function validDecimal(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value)) return value;
  return '0';
}

function stroopsToPi(value: unknown): string | null {
  const raw = typeof value === 'number' && Number.isSafeInteger(value)
    ? String(value)
    : typeof value === 'string' && /^\d{1,18}$/.test(value)
      ? value
      : '';
  if (!raw) return null;
  const amount = BigInt(raw);
  const whole = amount / 10_000_000n;
  const fraction = (amount % 10_000_000n).toString().padStart(7, '0').replace(/0+$/, '');
  return fraction ? whole.toString() + '.' + fraction : whole.toString();
}


type FinancialJournalRpcReceipt = {
  paymentId?: unknown;
  network?: unknown;
  sourceKind?: unknown;
  sourceReference?: unknown;
  amountStroops?: unknown;
  txid?: unknown;
  completedAt?: unknown;
  entries?: unknown;
};

async function readPiFinancialJournalReceipts(
  base: string,
  headers: Record<string, string>,
  uid: string,
): Promise<{ ready: boolean; receipts: Array<Record<string, unknown>> }> {
  try {
    const response = await fetch(new URL('/rest/v1/rpc/get_pi_financial_journal_receipts', base), {
      method: 'POST',
      headers: {
        ...headers,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_pi_uid: uid,
        p_network: 'Pi Network',
        p_limit: 25,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) return { ready: false, receipts: [] };
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ready: false, receipts: [] };
    }
    const result = payload as { ready?: unknown; network?: unknown; receipts?: unknown };
    if (result.ready !== true || result.network !== 'Pi Network' || !Array.isArray(result.receipts)) {
      return { ready: false, receipts: [] };
    }

    const receipts = result.receipts.flatMap((value) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
      const receipt = value as FinancialJournalRpcReceipt;
      const amountStroops = typeof receipt.amountStroops === 'string'
        && /^\d{1,18}$/.test(receipt.amountStroops) ? receipt.amountStroops : null;
      const amountPi = amountStroops ? stroopsToPi(amountStroops) : null;
      const sourceKind = receipt.sourceKind === 'premium_subscription' || receipt.sourceKind === 'link_inspection'
        ? receipt.sourceKind : null;
      const sourceReference = receipt.sourceReference === 'monthly-30d' || receipt.sourceReference === 'link-inspection'
        ? receipt.sourceReference : null;
      const entries = Array.isArray(receipt.entries) ? receipt.entries.flatMap((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
        const entry = item as Record<string, unknown>;
        if (
          !['pi_u2a_incoming_control', 'premium_subscription_revenue', 'link_inspection_revenue'].includes(String(entry.accountCode))
          || !['debit', 'credit'].includes(String(entry.side))
          || typeof entry.amountStroops !== 'string'
          || !/^\d{1,18}$/.test(entry.amountStroops)
        ) return [];
        return [{
          accountCode: entry.accountCode,
          side: entry.side,
          amountStroops: entry.amountStroops,
        }];
      }) : [];
      if (
        typeof receipt.paymentId !== 'string'
        || !/^[A-Za-z0-9_-]{8,160}$/.test(receipt.paymentId)
        || receipt.network !== 'Pi Network'
        || !sourceKind
        || sourceReference !== (sourceKind === 'premium_subscription' ? 'monthly-30d' : 'link-inspection')
        || !amountPi
        || typeof receipt.txid !== 'string'
        || !/^[A-Za-z0-9a-fA-F]{32,160}$/.test(receipt.txid)
        || typeof receipt.completedAt !== 'string'
        || !Number.isFinite(Date.parse(receipt.completedAt))
        || entries.length !== 2
      ) return [];
      const debit = entries.find((entry) => entry.side === 'debit');
      const credit = entries.find((entry) => entry.side === 'credit');
      if (
        !debit || !credit
        || debit.amountStroops !== amountStroops
        || credit.amountStroops !== amountStroops
        || debit.accountCode !== 'pi_u2a_incoming_control'
        || (sourceKind === 'premium_subscription' && credit.accountCode !== 'premium_subscription_revenue')
        || (sourceKind === 'link_inspection' && credit.accountCode !== 'link_inspection_revenue')
      ) return [];
      return [{
        paymentId: receipt.paymentId,
        network: 'Pi Network',
        sourceKind,
        sourceReference,
        amountStroops,
        amountPi,
        txid: receipt.txid,
        completedAt: new Date(receipt.completedAt).toISOString(),
        entries,
        balanced: true,
      }];
    });

    return { ready: true, receipts };
  } catch {
    // The wallet remains available when the additive financial journal has not yet been migrated.
    return { ready: false, receipts: [] };
  }
}

async function readRows<T>(base: string, headers: Record<string, string>, table: string, params: URLSearchParams): Promise<T[] | null> {
  try {
    const url = new URL('/rest/v1/' + table, base);
    url.search = params.toString();
    const response = await fetch(url, {
      method: 'GET',
      headers: { ...headers, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    return Array.isArray(payload) ? payload as T[] : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  try {
    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ ok: false, authenticated: false, error: 'Sign in with Pi Browser to view your Foresight Wallet.' }, 401);

    const base = getSupabaseServerUrl();
    const key = getSupabaseServerKey();
    const kind = getSupabaseServerKeyKind(key);
    if (!base || (kind !== 'secret_key' && kind !== 'legacy_service_role_jwt')) {
      return reply({ ok: false, error: 'The private wallet ledger is not configured.' }, 503);
    }
    const headers = getSupabaseServerHeaders(key);
    const uid = identity.user.uid;
    const owner = 'eq.' + uid;

    const [walletRows, ledgerRows, paymentsRows, entitlement, financialJournal] = await Promise.all([
      readRows<Record<string, unknown>>(base, headers, 'user_wallets', new URLSearchParams({
        select: 'pfos_balance,approved_prizes_rewards,fpo_locked,pfo_accrued_earnings,updated_at',
        pi_uid: owner,
        limit: '1',
      })),
      readRows<Record<string, unknown>>(base, headers, 'pi_economy_ledger', new URLSearchParams({
        select: 'action_type,pfos_delta,approved_rewards_delta,pfo_accrued_delta,created_at',
        pi_uid: owner,
        order: 'created_at.desc',
        limit: '50',
      })),
      readRows<Record<string, unknown>>(base, headers, 'pi_subscription_payments', new URLSearchParams({
        select: 'network,plan_key,amount_stroops,completed_at,entitlement_expires_at',
        owner_pi_uid: owner,
        order: 'completed_at.desc',
        limit: '20',
      })),
      getStoredPremiumEntitlement(uid),
      readPiFinancialJournalReceipts(base, headers, uid),
    ]);

    if (!walletRows || !ledgerRows || !paymentsRows) {
      return reply({ ok: false, error: 'The private wallet or payment history ledger is temporarily unavailable.' }, 503);
    }
    if (entitlement.status === 'ledger_unavailable') {
      return reply({ ok: false, error: 'Premium entitlement status is temporarily unavailable.' }, 503);
    }

    const wallet = walletRows[0] || null;
    return reply({
      ok: true,
      authenticated: true,
      wallet: {
        accountExists: Boolean(wallet),
        pfosBalance: validDecimal(wallet?.pfos_balance),
        approvedRewards: validDecimal(wallet?.approved_prizes_rewards),
        lockedRewards: validDecimal(wallet?.fpo_locked),
        accruedPfo: validDecimal(wallet?.pfo_accrued_earnings),
        updatedAt: typeof wallet?.updated_at === 'string' ? wallet.updated_at : null,
      },
      membership: {
        active: entitlement.active === true,
        status: entitlement.status,
        source: entitlement.entitlement?.source ?? null,
        planKey: entitlement.entitlement?.plan_key ?? null,
        startedAt: entitlement.entitlement?.started_at ?? null,
        expiresAt: entitlement.entitlement?.expires_at ?? null,
      },
      ledger: ledgerRows.map((row) => ({
        actionType: typeof row.action_type === 'string' ? row.action_type : 'accounting_entry',
        pfosDelta: validDecimal(row.pfos_delta),
        approvedRewardsDelta: validDecimal(row.approved_rewards_delta),
        accruedPfoDelta: validDecimal(row.pfo_accrued_delta),
        createdAt: typeof row.created_at === 'string' ? row.created_at : null,
      })),
      payments: paymentsRows.map((row) => ({
        network: typeof row.network === 'string' ? row.network : 'Pi Network',
        planKey: typeof row.plan_key === 'string' ? row.plan_key : 'monthly-30d',
        amountPi: stroopsToPi(row.amount_stroops),
        completedAt: typeof row.completed_at === 'string' ? row.completed_at : null,
        expiresAt: typeof row.entitlement_expires_at === 'string' ? row.entitlement_expires_at : null,
      })),
      financialJournal,
      notices: {
        internalCreditsOnly: true,
        piWalletCustody: false,
        transfersEnabled: false,
        withdrawalsEnabled: false,
        signingEnabled: false,
        pfoSettlementEnabled: false,
      },
    });
  } catch {
    return reply({ ok: false, error: 'The secure Pi wallet session could not be verified.' }, 503);
  }
}
