/**
 * Horizon-first reader for the Pi Mainnet observatory (storage plan
 * 2027-01-02, option A). Horizon is the source of truth for chain data;
 * Supabase keeps only a bounded recent window plus small aggregates.
 * When Horizon is unreachable the caller falls back to the Supabase
 * window and MUST label it stale — old indexed rows are never dressed
 * as live chain state.
 *
 * Pure and injectable: no env reads, no writes, fixed Horizon origin.
 */

export const PI_MAINNET_HORIZON_BASE = 'https://api.mainnet.minepi.com';
export const PI_MAINNET_HORIZON_TIMEOUT_MS = 5000;
export const PI_MAINNET_HORIZON_STALE_AFTER_SECONDS = 120;

const HASH_RE = /^[0-9a-f]{64}$/i;
const ACCOUNT_RE = /^G[A-Z2-7]{55}$/;
const TYPE_RE = /^[a-z_]{1,48}$/;
const DECIMAL_RE = /^\d{1,18}(?:\.\d{1,7})?$/;

function safeAccount(value) {
  return typeof value === 'string' && ACCOUNT_RE.test(value) ? value : null;
}

function safeTimestamp(value) {
  if (typeof value !== 'string' || value.length > 40) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function safeInteger(value, min = 0) {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(number) && number >= min ? number : null;
}

/**
 * Stellar paging tokens (TOIDs) pack the ledger sequence in the high
 * 32 bits. Horizon operation records carry no ledger field, so derive
 * it exactly instead of publishing nulls for every live row.
 */
export function ledgerSequenceFromPagingToken(pagingToken) {
  if (typeof pagingToken !== 'string' && typeof pagingToken !== 'number') return null;
  const raw = String(pagingToken);
  if (!/^\d{1,22}$/.test(raw)) return null;
  const ledger = BigInt(raw) >> 32n;
  if (ledger <= 0n || ledger > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(ledger);
}

export function normalizeHorizonLedgerRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  const sequence = safeInteger(record.sequence, 1);
  const closedAt = safeTimestamp(record.closed_at);
  if (sequence === null || !closedAt) return null;
  if (typeof record.hash !== 'string' || !HASH_RE.test(record.hash)) return null;
  return {
    sequence,
    protocol_version: safeInteger(record.protocol_version, 1),
    closed_at: closedAt,
    successful_transaction_count: safeInteger(record.successful_transaction_count) ?? 0,
    failed_transaction_count: safeInteger(record.failed_transaction_count) ?? 0,
  };
}

/** Shape matches the Supabase pi_chain_recent_activity rows the route consumes. */
export function normalizeHorizonOperationRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  const hash = typeof record.transaction_hash === 'string' ? record.transaction_hash : '';
  const createdAt = safeTimestamp(record.created_at);
  const operationType = typeof record.type === 'string' && TYPE_RE.test(record.type)
    ? record.type.toLowerCase()
    : null;
  if (!HASH_RE.test(hash) || !createdAt || !operationType) return null;
  if (typeof record.transaction_successful !== 'boolean') return null;
  const rawAmount = record.amount === null || record.amount === undefined
    ? null
    : String(record.amount);
  return {
    transaction_hash: hash.toLowerCase(),
    ledger_sequence: ledgerSequenceFromPagingToken(record.paging_token ?? record.id),
    operation_type: operationType,
    created_at: createdAt,
    transaction_successful: record.transaction_successful,
    source_account: safeAccount(record.source_account),
    from_account: safeAccount(record.from ?? record.sponsor),
    to_account: safeAccount(record.to ?? record.claimant),
    asset_type: record.asset_type === 'native' || record.asset === 'native' ? 'native' : 'other',
    amount: rawAmount !== null && DECIMAL_RE.test(rawAmount) ? rawAmount : null,
  };
}

async function fetchHorizonPage(fetchImpl, path, timeoutMs) {
  const response = await fetchImpl(PI_MAINNET_HORIZON_BASE + path, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response || !response.ok) {
    throw new Error('HORIZON_READ_' + (response?.status ?? 'NO_RESPONSE'));
  }
  const payload = await response.json();
  const records = payload?._embedded?.records;
  if (!Array.isArray(records)) throw new Error('HORIZON_INVALID_DATA');
  return records;
}

/**
 * One bounded live snapshot: latest ledger + newest 200 operations
 * (recent sample = first 30, native-payment flow = filtered subset).
 * Throws on any failure so the caller can take the labeled fallback.
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number, nowMs?: number }} [options]
 */
export async function fetchPiMainnetHorizonSnapshot({
  fetchImpl = fetch,
  timeoutMs = PI_MAINNET_HORIZON_TIMEOUT_MS,
  nowMs = Date.now(),
} = {}) {
  const [ledgerRecords, operationRecords] = await Promise.all([
    fetchHorizonPage(fetchImpl, '/ledgers?order=desc&limit=1', timeoutMs),
    fetchHorizonPage(fetchImpl, '/operations?order=desc&limit=200', timeoutMs),
  ]);
  const ledger = normalizeHorizonLedgerRecord(ledgerRecords[0]);
  if (!ledger) throw new Error('HORIZON_INVALID_LEDGER');
  const operations = operationRecords
    .map(normalizeHorizonOperationRecord)
    .filter((row) => row !== null);
  return {
    source: 'horizon',
    ledger,
    recentRows: operations.slice(0, 30),
    flowRows: operations
      .filter((row) => row.operation_type === 'payment'
        && row.asset_type === 'native'
        && row.transaction_successful === true)
      .slice(0, 150),
    fetchedAtUtc: new Date(nowMs).toISOString(),
  };
}

/**
 * Horizon-first selection with an honestly labeled fallback.
 * - Horizon snapshot present: it wins; stale only if its ledger is old.
 * - Horizon missing/failed: Supabase window wins and is ALWAYS stale
 *   (the indexer is paused under the storage plan, so the window ages).
 * @param {{ horizonSnapshot?: Awaited<ReturnType<typeof fetchPiMainnetHorizonSnapshot>> | null,
 *           supabase?: { ledger?: Record<string, unknown> | null, recentRows?: unknown[], flowRows?: unknown[] },
 *           nowMs?: number }} [options]
 */
export function selectObservatoryChainSource({ horizonSnapshot = null, supabase = {}, nowMs = Date.now() } = {}) {
  if (horizonSnapshot && horizonSnapshot.ledger) {
    const closedMs = Date.parse(horizonSnapshot.ledger.closed_at);
    const ledgerAgeSeconds = Number.isFinite(closedMs)
      ? Math.max(0, Math.floor((nowMs - closedMs) / 1000))
      : null;
    return {
      source: 'horizon',
      stale: ledgerAgeSeconds === null || ledgerAgeSeconds > PI_MAINNET_HORIZON_STALE_AFTER_SECONDS,
      ledgerAgeSeconds,
      ledger: horizonSnapshot.ledger,
      recentRows: horizonSnapshot.recentRows ?? [],
      flowRows: horizonSnapshot.flowRows ?? [],
    };
  }
  const ledger = supabase.ledger ?? null;
  const closedMs = Date.parse(String(ledger?.closed_at ?? ''));
  return {
    source: 'supabase-fallback',
    stale: true,
    ledgerAgeSeconds: Number.isFinite(closedMs)
      ? Math.max(0, Math.floor((nowMs - closedMs) / 1000))
      : null,
    ledger,
    recentRows: supabase.recentRows ?? [],
    flowRows: supabase.flowRows ?? [],
  };
}
