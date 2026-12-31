// Read-only personal Pi wallet intelligence from the public Pi Mainnet
// Horizon API. This module only normalizes public on-chain data for an
// address the user explicitly connected in Pi Browser. It never signs,
// never transfers, never stores the address, and never invents a balance:
// when Horizon has no account (not yet created/funded on Mainnet) or is
// unavailable, callers must show that state honestly instead of a number.
//
// The on-chain native balance is what Horizon reports. Pi that is locked
// in a lockup or not yet migrated may not be reflected here; Pi Browser
// remains the authoritative view of the user's full wallet.

import { isPiAccountAddress } from './pi-public-wallet-activity.mjs';

const HORIZON_ORIGIN = 'https://api.mainnet.minepi.com';
const HASH_PATTERN = /^[0-9a-f]{64}$/i;
const OPERATION_ID_PATTERN = /^\d{1,22}$/;
// Horizon amounts are decimal strings with at most 7 fractional digits.
const AMOUNT_PATTERN = /^\d{1,20}(?:\.\d{1,7})?$/;
export const PERSONAL_WALLET_PAYMENTS_LIMIT = 20;

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function amountToStroops(value) {
  if (typeof value !== 'string' || !AMOUNT_PATTERN.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 10000000n + BigInt(fraction.padEnd(7, '0'));
}

function stroopsToAmount(stroops) {
  const whole = stroops / 10000000n;
  const fraction = (stroops % 10000000n).toString().padStart(7, '0');
  return `${whole.toString()}.${fraction}`;
}

function maskPiAccount(value) {
  return value.slice(0, 6) + '…' + value.slice(-5);
}

export function buildPiPersonalAccountUrl(walletAddress) {
  if (!isPiAccountAddress(walletAddress)) throw new TypeError('Invalid Pi wallet address.');
  return new URL('/accounts/' + encodeURIComponent(walletAddress), HORIZON_ORIGIN).toString();
}

export function buildPiPersonalPaymentsUrl(walletAddress) {
  if (!isPiAccountAddress(walletAddress)) throw new TypeError('Invalid Pi wallet address.');
  const url = new URL('/accounts/' + encodeURIComponent(walletAddress) + '/payments', HORIZON_ORIGIN);
  url.searchParams.set('order', 'desc');
  url.searchParams.set('limit', String(PERSONAL_WALLET_PAYMENTS_LIMIT));
  return url.toString();
}

/**
 * Normalize a Horizon account payload for exactly the connected address.
 * Returns null for anything malformed or for a different account, so a
 * confused upstream response can never be shown as the user's balance.
 */
export function normalizePiPersonalAccount(payload, walletAddress) {
  if (!isPiAccountAddress(walletAddress) || !isRecord(payload)) return null;
  if (payload.id !== walletAddress || payload.account_id !== walletAddress) return null;
  if (!Array.isArray(payload.balances)) return null;

  const native = payload.balances.find(
    (entry) => isRecord(entry) && entry.asset_type === 'native',
  );
  if (!native) return null;
  const balanceStroops = amountToStroops(native.balance);
  if (balanceStroops === null) return null;
  const buyingStroops = amountToStroops(native.buying_liabilities ?? '0.0000000');
  const sellingStroops = amountToStroops(native.selling_liabilities ?? '0.0000000');
  if (buyingStroops === null || sellingStroops === null) return null;

  const subentryCount = Number.isInteger(payload.subentry_count) && payload.subentry_count >= 0
    ? payload.subentry_count
    : null;
  const lastModifiedLedger = Number.isInteger(payload.last_modified_ledger)
    && payload.last_modified_ledger >= 0
    ? payload.last_modified_ledger
    : null;

  return {
    addressMasked: maskPiAccount(walletAddress),
    nativeBalancePi: stroopsToAmount(balanceStroops),
    buyingLiabilitiesPi: stroopsToAmount(buyingStroops),
    sellingLiabilitiesPi: stroopsToAmount(sellingStroops),
    subentryCount,
    lastModifiedLedger,
  };
}

/**
 * Normalize one Horizon payment operation touching the connected address.
 * Both directions are kept (this is the user's own recorded activity);
 * failed, non-native, zero-value or malformed operations are dropped.
 * Memos, signatures and envelopes never leave this normalizer.
 */
export function normalizePiPersonalPayment(record, walletAddress) {
  if (!isPiAccountAddress(walletAddress) || !isRecord(record)) return null;
  if (record.transaction_successful !== true) return null;

  const operationId = typeof record.id === 'string' && OPERATION_ID_PATTERN.test(record.id)
    ? record.id
    : null;
  const transactionHash = typeof record.transaction_hash === 'string'
    && HASH_PATTERN.test(record.transaction_hash)
    ? record.transaction_hash.toLowerCase()
    : null;
  const createdAtMs = typeof record.created_at === 'string'
    ? Date.parse(record.created_at)
    : Number.NaN;
  if (!operationId || !transactionHash || !Number.isFinite(createdAtMs)) return null;

  let direction = null;
  let counterparty = null;
  let amountValue = null;
  let kind = null;

  if (record.type === 'payment' && record.asset_type === 'native') {
    kind = 'payment';
    amountValue = record.amount;
    if (record.to === walletAddress && record.from === walletAddress) {
      direction = 'self';
      counterparty = walletAddress;
    } else if (record.to === walletAddress) {
      direction = 'incoming';
      counterparty = record.from;
    } else if (record.from === walletAddress) {
      direction = 'outgoing';
      counterparty = record.to;
    } else {
      return null;
    }
  } else if (record.type === 'create_account') {
    kind = 'create_account';
    amountValue = record.starting_balance;
    if (record.account === walletAddress) {
      direction = 'incoming';
      counterparty = record.funder;
    } else if (record.funder === walletAddress) {
      direction = 'outgoing';
      counterparty = record.account;
    } else {
      return null;
    }
  } else {
    return null;
  }

  const stroops = amountToStroops(amountValue);
  if (stroops === null || stroops <= 0n) return null;
  if (!isPiAccountAddress(counterparty)) return null;

  return {
    operationId,
    transactionHash,
    createdAtUtc: new Date(createdAtMs).toISOString(),
    amountPi: stroopsToAmount(stroops),
    direction,
    kind,
    counterpartyMasked: maskPiAccount(counterparty),
    asset: 'Pi',
    onChainSuccessful: true,
  };
}

/**
 * Exact page totals (stroop arithmetic, no floats) for the normalized
 * payments shown to the user. Self-transfers count in neither direction.
 */
export function summarizePiPersonalPayments(payments) {
  let incoming = 0n;
  let outgoing = 0n;
  let incomingCount = 0;
  let outgoingCount = 0;
  for (const payment of Array.isArray(payments) ? payments : []) {
    const stroops = amountToStroops(payment?.amountPi);
    if (stroops === null) continue;
    if (payment.direction === 'incoming') {
      incoming += stroops;
      incomingCount += 1;
    } else if (payment.direction === 'outgoing') {
      outgoing += stroops;
      outgoingCount += 1;
    }
  }
  return {
    incomingPi: stroopsToAmount(incoming),
    outgoingPi: stroopsToAmount(outgoing),
    incomingCount,
    outgoingCount,
    pageSize: PERSONAL_WALLET_PAYMENTS_LIMIT,
    completeHistoricalArchive: false,
  };
}
