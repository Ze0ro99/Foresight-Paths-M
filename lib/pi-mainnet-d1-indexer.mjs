import { createD1Client } from './db/d1-client.mjs';

const HORIZON_MAINNET = 'https://api.mainnet.minepi.com';
const MAX_OPERATIONS_PER_RUN = 25;
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_CONCURRENCY = 4;
const MAX_HORIZON_RESPONSE_BYTES = 128 * 1024;
const PI_STROOPS = 10_000_000n;
const ACCOUNT_RE = /^G[A-Z2-7]{55}$/;
const HASH_RE = /^[a-f0-9]{64}$/i;

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function numericToken(value) {
  if (typeof value !== 'string' || !/^\d{1,32}$/.test(value)) return null;
  try {
    return BigInt(value) >= 0n ? value : null;
  } catch {
    return null;
  }
}

export function parsePiAmountToStroops(value) {
  if (typeof value !== 'string' || !/^\d+(?:\.\d{1,7})?$/.test(value)) return null;
  const [whole, fractional = ''] = value.split('.');
  try {
    const stroops = BigInt(whole) * PI_STROOPS + BigInt((fractional + '0000000').slice(0, 7));
    if (stroops < 0n || stroops > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    return Number(stroops);
  } catch {
    return null;
  }
}

function parseNonNegativeInteger(value) {
  const normalized = typeof value === 'number' && Number.isSafeInteger(value)
    ? String(value)
    : typeof value === 'string' ? value : '';
  if (!/^\d{1,16}$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function isoTimestamp(value) {
  if (typeof value !== 'string') return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function stableEvidenceHash(record) {
  const fields = [
    'pi_horizon_mainnet',
    'Pi Network',
    record.txid,
    record.operationId,
    String(record.ledgerSeq),
    record.sourceAccount,
    record.destinationAccount,
    String(record.amountStroops),
    String(record.feeStroops),
    record.createdAt,
    'payment',
    'native',
  ];
  return createHashSha256(fields.join('|'));
}

function createHashSha256(value) {
  // Web Crypto is available in Cloudflare Workers and Node.js 20+.
  const encoder = new TextEncoder();
  return crypto.subtle.digest('SHA-256', encoder.encode(value)).then((bytes) =>
    Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join(''),
  );
}

async function readBoundedResponseText(response, maximumBytes) {
  const contentLength = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maximumBytes) {
    try { await response.body?.cancel(); } catch {}
    throw new Error('HORIZON_RESPONSE_TOO_LARGE');
  }

  const reader = response.body?.getReader?.();
  if (!reader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maximumBytes) {
      throw new Error('HORIZON_RESPONSE_TOO_LARGE');
    }
    return text;
  }

  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) {
        try { await reader.cancel(); } catch {}
        throw new Error('HORIZON_RESPONSE_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

async function fetchHorizonJson(fetchImpl, url, timeoutMs) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'error',
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new Error('HORIZON_TIMEOUT');
    }
    throw new Error('HORIZON_NETWORK_ERROR', { cause: error });
  }

  if (!response?.ok) throw new Error(`HORIZON_HTTP_${Number(response?.status) || 0}`);

  let bodyText;
  try {
    bodyText = await readBoundedResponseText(response, MAX_HORIZON_RESPONSE_BYTES);
  } catch (error) {
    if (error instanceof Error && error.message === 'HORIZON_RESPONSE_TOO_LARGE') throw error;
    throw new Error('HORIZON_RESPONSE_READ_FAILED');
  }

  let payload;
  try {
    payload = JSON.parse(bodyText);
  } catch {
    throw new Error('HORIZON_INVALID_JSON');
  }
  if (!isRecord(payload)) throw new Error('HORIZON_INVALID_RESPONSE');
  return payload;
}

async function mapWithConcurrency(items, concurrency, callback) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await callback(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

function getOperationCandidate(operation, walletAddress) {
  if (!isRecord(operation)) return null;
  if (operation.type !== 'payment' || operation.asset_type !== 'native') return null;
  if (operation.transaction_successful !== true) return null;

  const sourceAccount = typeof operation.from === 'string' ? operation.from : operation.source_account;
  const destinationAccount = operation.to;
  if (!ACCOUNT_RE.test(sourceAccount || '') || !ACCOUNT_RE.test(destinationAccount || '')) return null;
  if (sourceAccount !== walletAddress && destinationAccount !== walletAddress) return null;

  const operationId = numericToken(operation.id);
  const pagingToken = numericToken(operation.paging_token);
  const txid = typeof operation.transaction_hash === 'string'
    ? operation.transaction_hash.toLowerCase()
    : '';
  const amountStroops = parsePiAmountToStroops(operation.amount);
  const createdAt = isoTimestamp(operation.created_at);

  if (!operationId || !pagingToken || !HASH_RE.test(txid) ||
      amountStroops === null || amountStroops === 0 || !createdAt) {
    throw new Error('HORIZON_OPERATION_MALFORMED');
  }

  return {
    operationId,
    pagingToken,
    txid,
    sourceAccount,
    destinationAccount,
    amountStroops,
    createdAt,
  };
}

async function readCursor(db) {
  const state = await db.prepare(
    'SELECT last_paging_token, last_ledger_sequence FROM pi_horizon_indexer_state WHERE id = 1',
  ).first();

  const stateCursor = numericToken(state?.last_paging_token);
  const stateLedgerSequence = parseNonNegativeInteger(state?.last_ledger_sequence) || 0;
  if (stateCursor && stateLedgerSequence > 0) {
    return { cursor: stateCursor, ledgerSeq: stateLedgerSequence };
  }

  // Older checkpoints may already hold a paging cursor but still have a zero
  // ledger sequence. Hydrate the sequence from the preserved verified evidence
  // without moving the current cursor backwards or re-fetching old operations.
  const latest = await db.prepare(
    'SELECT CAST(operation_id AS TEXT) AS paging_token, ledger_seq FROM pi_verified_chain_records ORDER BY ledger_seq DESC, length(CAST(operation_id AS TEXT)) DESC, CAST(operation_id AS TEXT) DESC LIMIT 1',
  ).first();
  const verifiedCursor = numericToken(latest?.paging_token);
  const verifiedLedgerSequence = parseNonNegativeInteger(latest?.ledger_seq) || 0;

  return {
    cursor: stateCursor || verifiedCursor,
    ledgerSeq: Math.max(stateLedgerSequence, verifiedLedgerSequence),
  };
}

function safeErrorCode(error) {
  const message = error instanceof Error ? error.message : '';
  return /^[A-Z0-9_]{1,80}$/.test(message) ? message : 'PI_HORIZON_INDEXER_FAILED';
}

async function saveFailure(db, now, errorCode) {
  try {
    await db.prepare(
      "UPDATE pi_horizon_indexer_state SET last_attempted_at = ?, last_status = 'error', last_error_code = ?, updated_at = ? WHERE id = 1",
    ).bind(now, errorCode, now).run();
  } catch {
    // Keep the original indexer error. A later scheduled run will retry.
  }
}

async function saveSuccess(db, values) {
  const result = await db.prepare(
    "UPDATE pi_horizon_indexer_state SET last_paging_token = COALESCE(?, last_paging_token), last_ledger_sequence = ?, last_attempted_at = ?, last_successful_at = ?, last_status = ?, last_records_scanned = ?, last_records_verified = ?, last_error_code = NULL, updated_at = ? WHERE id = 1",
  ).bind(
    values.lastPagingToken,
    values.lastLedgerSequence,
    values.now,
    values.now,
    values.status,
    values.recordsScanned,
    values.recordsVerified,
    values.now,
  ).run();
  if (result?.success === false) throw new Error('PI_HORIZON_STATE_WRITE_FAILED');
}

/**
 * @typedef {Object} D1PreparedStatement
 * @property {(...values: unknown[]) => D1PreparedStatement} bind
 * @property {() => Promise<any>} first
 * @property {() => Promise<any>} run
 *
 * @typedef {Object} D1Database
 * @property {(sql: string) => D1PreparedStatement} prepare
 * @property {(statements: D1PreparedStatement[]) => Promise<any[]>} batch
 *
 * @typedef {Object} IndexerOptions
 * @property {D1Database} db
 * @property {string} walletAddress
 * @property {typeof fetch} [fetchImpl]
 * @property {string} [now]
 * @property {number} [maxOperations]
 * @property {number} [timeoutMs]
 * @property {number} [concurrency]
 */

/** @param {IndexerOptions} options */
export async function indexPiMainnetOperationsToD1(options) {
  const {
    db,
    walletAddress,
    fetchImpl = fetch,
    now = new Date().toISOString(),
    maxOperations = MAX_OPERATIONS_PER_RUN,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    concurrency = DEFAULT_CONCURRENCY,
  } = options ?? {};
  if (!db || typeof db.prepare !== 'function' || typeof db.batch !== 'function') {
    throw new TypeError('A D1 database binding is required.');
  }
  if (!ACCOUNT_RE.test(walletAddress || '')) throw new Error('PI_APP_WALLET_ADDRESS_INVALID');
  if (typeof fetchImpl !== 'function') throw new TypeError('A fetch implementation is required.');

  const pageLimit = Number.isInteger(maxOperations)
    ? Math.max(1, Math.min(maxOperations, MAX_OPERATIONS_PER_RUN))
    : MAX_OPERATIONS_PER_RUN;
  const timeout = Number.isFinite(timeoutMs) ? Math.max(1000, Math.min(timeoutMs, 8000)) : DEFAULT_TIMEOUT_MS;
  const parallelism = Number.isInteger(concurrency) ? Math.max(1, Math.min(concurrency, 4)) : DEFAULT_CONCURRENCY;
  const attemptedAt = isoTimestamp(now) || new Date().toISOString();

  try {
    const state = await readCursor(db);
    const url = new URL(`/accounts/${encodeURIComponent(walletAddress)}/operations`, HORIZON_MAINNET);
    url.searchParams.set('limit', String(pageLimit));
    url.searchParams.set('order', state.cursor ? 'asc' : 'desc');
    if (state.cursor) url.searchParams.set('cursor', state.cursor);

    const page = await fetchHorizonJson(fetchImpl, url.toString(), timeout);
    const rawRecords = page?._embedded?.records;
    if (!Array.isArray(rawRecords)) throw new Error('HORIZON_OPERATIONS_PAGE_INVALID');

    const operations = rawRecords
      .map((operation) => ({ operation, token: numericToken(operation?.paging_token) }))
      .filter((entry) => entry.token && (!state.cursor || BigInt(entry.token) > BigInt(state.cursor)))
      .sort((left, right) => {
        const a = BigInt(left.token);
        const b = BigInt(right.token);
        return a < b ? -1 : a > b ? 1 : 0;
      });

    const candidates = [];
    for (const entry of operations) {
      const candidate = getOperationCandidate(entry.operation, walletAddress);
      if (candidate) candidates.push(candidate);
    }

    const byTxid = new Map();
    for (const candidate of candidates) {
      const group = byTxid.get(candidate.txid) || [];
      group.push(candidate);
      byTxid.set(candidate.txid, group);
    }
    const duplicateOperationGroups = [...byTxid.values()].filter((group) => group.length > 1);
    const uniqueCandidates = [...byTxid.values()].filter((group) => group.length === 1).map((group) => group[0]);

    const verifiedResults = await mapWithConcurrency(uniqueCandidates, parallelism, async (candidate) => {
      const transactionUrl = new URL(`/transactions/${candidate.txid}`, HORIZON_MAINNET);
      const transaction = await fetchHorizonJson(fetchImpl, transactionUrl.toString(), timeout);
      const returnedHash = typeof transaction.hash === 'string' ? transaction.hash.toLowerCase() : '';
      if (transaction.successful !== true || returnedHash !== candidate.txid) {
        throw new Error('HORIZON_TRANSACTION_VERIFICATION_FAILED');
      }

      const operationCount = parseNonNegativeInteger(transaction.operation_count);
      if (operationCount === null) throw new Error('HORIZON_TRANSACTION_FIELDS_INVALID');
      if (operationCount !== 1) return null;

      const feeStroops = parseNonNegativeInteger(transaction.fee_charged);
      const ledgerSeq = parseNonNegativeInteger(transaction.ledger);
      const createdAt = isoTimestamp(transaction.created_at);
      if (feeStroops === null || ledgerSeq === null || ledgerSeq < 1 || !createdAt) {
        throw new Error('HORIZON_TRANSACTION_FIELDS_INVALID');
      }

      const record = {
        txid: candidate.txid,
        operationId: candidate.operationId,
        ledgerSeq,
        sourceAccount: candidate.sourceAccount,
        destinationAccount: candidate.destinationAccount,
        amountStroops: candidate.amountStroops,
        feeStroops,
        createdAt,
      };
      const evidenceSha256 = await stableEvidenceHash(record);
      return {
        record,
        evidence: {
          provider: 'pi_horizon_mainnet',
          network: 'Pi Network',
          confirmed: true,
          transactionSuccessful: true,
          txid: candidate.txid,
          ledgerSeq,
          reference: `https://api.mainnet.minepi.com/operations/${candidate.operationId}`,
          evidenceSha256,
          verifiedAt: attemptedAt,
        },
      };
    });

    const verifiedRecords = verifiedResults.filter(Boolean);
    const horizonMultiOperationTransactions = verifiedResults.length - verifiedRecords.length;
    const skippedMultiOperationTransactions = duplicateOperationGroups.length + horizonMultiOperationTransactions;

    const evidenceByTxid = new Map(verifiedRecords.map((entry) => [entry.record.txid, entry.evidence]));
    const client = createD1Client(db, {
      verifyChainRecord: async (candidate) => evidenceByTxid.get(candidate?.txid) || null,
    });
    const writeResult = verifiedRecords.length
      ? await client.upsertVerifiedChainRecords(verifiedRecords.map((entry) => entry.record))
      : { accepted: 0, rejected: 0, truncated: false };

    if (writeResult.rejected > 0 || writeResult.truncated) {
      throw new Error('D1_VERIFIED_CHAIN_WRITE_REJECTED');
    }

    const lastPagingToken = operations.length ? operations[operations.length - 1].token : state.cursor;
    const lastLedgerSequence = verifiedRecords.reduce(
      (maximum, entry) => Math.max(maximum, entry.record.ledgerSeq),
      state.ledgerSeq,
    );
    const resultStatus = skippedMultiOperationTransactions > 0 ? 'partial' : 'healthy';

    await saveSuccess(db, {
      lastPagingToken,
      lastLedgerSequence,
      now: attemptedAt,
      status: resultStatus,
      recordsScanned: operations.length,
      recordsVerified: writeResult.accepted,
    });

    return {
      status: resultStatus,
      recordsScanned: operations.length,
      recordsVerified: writeResult.accepted,
      skippedMultiOperationTransactions,
      lastLedgerSequence,
      lastSuccessfulAt: attemptedAt,
    };
  } catch (error) {
    await saveFailure(db, attemptedAt, safeErrorCode(error));
    throw error;
  }
}
