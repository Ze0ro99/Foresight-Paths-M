const PI_STROOPS_PER_PI = 10_000_000n;
const ACCOUNT_RE = /^G[A-Z2-7]{55}$/;
const TX_HASH_RE = /^[0-9a-f]{64}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;

function safeInteger(value, minimum = 0) {
  const number = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value)
      ? Number(value)
      : NaN;
  return Number.isSafeInteger(number) && number >= minimum ? number : null;
}

function safeIsoTimestamp(value) {
  if (typeof value !== 'string' || value.length > 40) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

/** Normalize the bounded operational heartbeat for the D1 Horizon indexer. */
export function normalizeD1WorkerIndexerStatus(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;

  // Accept both the raw SQLite row and this function's own normalized output.
  // The Vercel proxy normalizes a Worker response before passing it to the
  // activity route, which normalizes it again at the presentation boundary.
  const hasNormalizedShape = Object.prototype.hasOwnProperty.call(input, 'status');
  const source = hasNormalizedShape
    ? {
        last_status: input.status,
        last_attempted_at: input.lastAttemptedAtUtc,
        last_successful_at: input.lastSuccessfulAtUtc,
        last_records_scanned: input.recordsScanned,
        last_records_verified: input.recordsVerified,
        last_ledger_sequence: input.lastLedgerSequence,
        last_error_code: input.lastErrorCode,
      }
    : input;
  const status = ['idle', 'healthy', 'partial', 'error'].includes(source.last_status)
    ? source.last_status
    : null;
  const lastAttemptedAtUtc = safeIsoTimestamp(source.last_attempted_at);
  const lastSuccessfulAtUtc = safeIsoTimestamp(source.last_successful_at);
  const recordsScanned = safeInteger(source.last_records_scanned);
  const recordsVerified = safeInteger(source.last_records_verified);
  const lastLedgerSequence = safeInteger(source.last_ledger_sequence);
  const lastErrorCode = source.last_error_code === null || source.last_error_code === undefined
    ? null
    : typeof source.last_error_code === 'string' && /^[A-Z0-9_]{1,80}$/.test(source.last_error_code)
      ? source.last_error_code
      : null;
  if (status === null || recordsScanned === null || recordsVerified === null || lastLedgerSequence === null) return null;
  if (source.last_error_code != null && lastErrorCode === null) return null;
  return { status, lastAttemptedAtUtc, lastSuccessfulAtUtc, recordsScanned, recordsVerified, lastLedgerSequence, lastErrorCode };
}

export function formatD1StroopsAsPi(value) {
  const stroops = safeInteger(value);
  if (stroops === null) return null;
  const integer = BigInt(stroops);
  const whole = integer / PI_STROOPS_PER_PI;
  const fraction = (integer % PI_STROOPS_PER_PI).toString().padStart(7, '0');
  return whole.toString() + '.' + fraction;
}

/**
 * Convert one independently verified D1/Horizon chain record into the
 * activity API's public shape. This intentionally carries no Pioneer UID,
 * Pi Platform payment ID, or entitlement claim.
 */
export function normalizeD1VerifiedChainActivity(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;

  const txid = typeof input.txid === 'string' ? input.txid.toLowerCase() : '';
  const operationId = typeof input.operation_id === 'string' ? input.operation_id : '';
  const ledgerSequence = safeInteger(input.ledger_seq, 1);
  const sourceAccount = typeof input.source_account === 'string' ? input.source_account : '';
  const destinationAccount = typeof input.destination_account === 'string' ? input.destination_account : '';
  const amountStroops = safeInteger(input.amount_stroops);
  const feeStroops = safeInteger(input.fee_stroops);
  const createdAt = safeIsoTimestamp(input.created_at);
  const verifiedAt = safeIsoTimestamp(input.verified_at);
  const evidenceUrl = typeof input.verification_reference === 'string' ? input.verification_reference : '';
  const evidenceHash = typeof input.evidence_sha256 === 'string' ? input.evidence_sha256 : '';

  if (
    !TX_HASH_RE.test(txid) ||
    !/^[A-Za-z0-9][A-Za-z0-9:._/-]{0,159}$/.test(operationId) ||
    ledgerSequence === null ||
    !ACCOUNT_RE.test(sourceAccount) ||
    !ACCOUNT_RE.test(destinationAccount) ||
    amountStroops === null ||
    feeStroops === null ||
    !createdAt ||
    !verifiedAt ||
    input.provider !== 'pi_horizon_mainnet' ||
    input.network !== 'Pi Network' ||
    evidenceUrl !== 'https://api.mainnet.minepi.com/transactions/' + txid ||
    !SHA256_RE.test(evidenceHash)
  ) return null;

  const amount = formatD1StroopsAsPi(amountStroops);
  if (amount === null) return null;

  return {
    id: 'pi-horizon:' + operationId,
    transaction_hash: txid,
    ledger_sequence: ledgerSequence,
    operation_type: 'payment',
    created_at: createdAt,
    transaction_successful: true,
    source_account: sourceAccount,
    from_account: sourceAccount,
    to_account: destinationAccount,
    asset_type: 'native',
    asset_code: null,
    amount,
    fee_charged_stroops: feeStroops,
    data_source: 'cloudflare_d1_horizon_verified_evidence',
    evidence_provider: 'pi_horizon_mainnet',
    evidence_reference: evidenceUrl,
    evidence_sha256: evidenceHash,
    evidence_verified_at: verifiedAt,
    is_self_transfer: sourceAccount === destinationAccount,
    pioneer_uid_mapped: false,
    entitlement_verified: false,
  };
}

/**
 * Upper bound for a direct D1 activity read. The caller falls back to the
 * fixed read-only Worker endpoint when the runtime binding is missing or slow.
 */
export const D1_DIRECT_READ_TIMEOUT_MS = 2500;

/**
 * Resolve a promise only within a bounded wait. This limits how long a request
 * waits for a D1 runtime-binding path that does not expose cancellation here.
 * The caller ignores the result when the deadline is reached.
 */
export async function resolveWithin(promise, timeoutMs, fallbackValue) {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1) {
    throw new RangeError('A positive finite timeout is required.');
  }

  let timeoutId;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise((resolve) => {
        timeoutId = setTimeout(() => resolve(fallbackValue), Math.floor(timeoutMs));
      }),
    ]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

const D1_WORKER_ORIGIN = 'https://foresight-paths-m.kamelkadah910.workers.dev';
const D1_WORKER_ACTIVITY_URL = D1_WORKER_ORIGIN + '/api/pi/verified-chain-evidence';
const MAX_D1_WORKER_ACTIVITY_RESPONSE_BYTES = 256 * 1024;
export const D1_WORKER_ACTIVITY_PROXY_TIMEOUT_MS = 5000;

function piAmountToStroops(value) {
  if (typeof value !== 'string' || value.length > 32) return null;
  const match = /^(0|[1-9][0-9]{0,11})(?:\.([0-9]{1,7}))?$/.exec(value);
  if (!match) return null;
  try {
    const whole = BigInt(match[1]);
    const fraction = BigInt((match[2] ?? '').padEnd(7, '0') || '0');
    const stroops = whole * PI_STROOPS_PER_PI + fraction;
    return stroops <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(stroops) : null;
  } catch {
    return null;
  }
}

function normalizeD1WorkerActivityRow(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  if (
    row.data_source !== 'cloudflare_d1_horizon_verified_evidence' ||
    row.evidence_provider !== 'pi_horizon_mainnet' ||
    row.transaction_successful !== true ||
    row.operation_type !== 'payment' ||
    row.asset_type !== 'native' ||
    row.pioneer_uid_mapped !== false ||
    row.entitlement_verified !== false
  ) return null;

  const id = typeof row.id === 'string' && row.id.startsWith('pi-horizon:')
    ? row.id.slice('pi-horizon:'.length)
    : '';
  const sourceAccount = typeof row.source_account === 'string'
    ? row.source_account
    : typeof row.from_account === 'string' ? row.from_account : '';

  return {
    txid: row.transaction_hash,
    operation_id: id,
    ledger_seq: row.ledger_sequence,
    source_account: sourceAccount,
    destination_account: row.to_account,
    amount_stroops: piAmountToStroops(row.amount),
    fee_stroops: row.fee_charged_stroops,
    created_at: row.created_at,
    provider: 'pi_horizon_mainnet',
    network: 'Pi Network',
    verification_reference: row.evidence_reference,
    evidence_sha256: row.evidence_sha256,
    verified_at: row.evidence_verified_at,
  };
}

/**
 * Accept only the public, read-only Horizon evidence envelope served by the
 * known Cloudflare Mainnet Worker. Every row is converted back to the D1
 * contract and passed through the same strict validator as direct D1 reads.
 */
export function normalizeD1WorkerActivityEnvelope(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return [];
  const evidence = payload.chainEvidence;
  const rows = payload.data?.chainEvidence;
  if (
    payload.network !== 'Pi Mainnet' ||
    !['partial', 'connected'].includes(payload.status) ||
    typeof payload.source !== 'string' ||
    !payload.source.includes('Cloudflare D1 Horizon evidence fallback') ||
    !evidence ||
    evidence.source !== 'Cloudflare D1 / independently verified Pi Mainnet Horizon records' ||
    evidence.pioneerUidMapped !== false ||
    evidence.subscriptionEntitlementVerified !== false ||
    !Number.isSafeInteger(evidence.recordCount) ||
    evidence.recordCount < 1 ||
    evidence.recordCount > 100 ||
    !Array.isArray(rows) ||
    rows.length !== evidence.recordCount ||
    rows.length > 100
  ) return [];

  return rows.flatMap((row) => {
    const converted = normalizeD1WorkerActivityRow(row);
    if (!converted || !normalizeD1VerifiedChainActivity(converted)) return [];
    return [converted];
  });
}

/**
 * Accept only the deliberately empty 503 envelope emitted by the fixed Mainnet
 * Worker when no verified chain records exist. The heartbeat is operational
 * metadata, not transaction evidence, a Pi Platform receipt, or an entitlement.
 */
export function normalizeD1WorkerIndexerHeartbeatEnvelope(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const evidence = payload.chainEvidence;
  if (
    payload.status !== 'unavailable' ||
    payload.network !== 'Pi Mainnet' ||
    payload.source !== 'Cloudflare D1 verified chain evidence' ||
    !evidence ||
    evidence.source !== 'Cloudflare D1 / independently verified Pi Mainnet Horizon records' ||
    evidence.recordCount !== 0 ||
    evidence.pioneerUidMapped !== false ||
    evidence.subscriptionEntitlementVerified !== false ||
    Object.prototype.hasOwnProperty.call(payload, 'data')
  ) return null;
  return normalizeD1WorkerIndexerStatus(evidence.indexerStatus);
}

/**
 * Vercel has no Cloudflare D1 binding. When used by the Vercel-hosted route,
 * request the validated public evidence envelope from the Mainnet Worker.
 * No credentials, writes, wallet operations, or subscription claims are sent.
 *
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number, onDiagnostic?: (diagnostic: Record<string, unknown>) => void }} [options]
 * @returns {Promise<Array<Record<string, unknown>>>}
 */
export async function fetchD1WorkerProxyEvidence({
  fetchImpl = fetch,
  timeoutMs = D1_WORKER_ACTIVITY_PROXY_TIMEOUT_MS,
  onDiagnostic,
} = {}) {
  const report = (diagnostic) => {
    if (typeof onDiagnostic !== 'function') return;
    try {
      onDiagnostic(diagnostic);
    } catch {
      // Diagnostics must never affect the read-only fallback.
    }
  };

  if (typeof fetchImpl !== 'function') {
    report({ code: 'fetch_unavailable' });
    return [];
  }

  try {
    const response = await fetchImpl(D1_WORKER_ACTIVITY_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const httpStatus = Number.isInteger(response?.status) ? response.status : null;
    const hasUnavailableBody = httpStatus === 503 && typeof response?.text === 'function';
    if (!response?.ok && !hasUnavailableBody) {
      report({ code: 'http_error', httpStatus });
      return [];
    }

    const responseUrl = typeof response.url === 'string' && response.url ? response.url : '';
    if (responseUrl) {
      let responseOrigin = '';
      try {
        responseOrigin = new URL(responseUrl).origin;
      } catch {
        report({ code: 'invalid_response_url', httpStatus });
        return [];
      }
      if (responseOrigin !== D1_WORKER_ORIGIN) {
        report({ code: 'unexpected_origin', httpStatus });
        return [];
      }
    }

    const lengthHeader = response.headers?.get?.('content-length');
    const declaredLength = lengthHeader === null || lengthHeader === undefined || lengthHeader === ''
      ? null
      : Number(lengthHeader);
    if (
      declaredLength !== null &&
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_D1_WORKER_ACTIVITY_RESPONSE_BYTES
    ) {
      report({ code: 'declared_body_too_large', httpStatus, declaredBytes: declaredLength });
      return [];
    }

    const raw = await response.text();
    const responseBytes = new TextEncoder().encode(raw).byteLength;
    if (responseBytes > MAX_D1_WORKER_ACTIVITY_RESPONSE_BYTES) {
      report({ code: 'body_too_large', httpStatus, responseBytes });
      return [];
    }

    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      report({ code: 'invalid_json', httpStatus, responseBytes });
      return [];
    }

    const candidateRows = Array.isArray(payload?.data?.chainEvidence)
      ? payload.data.chainEvidence.length
      : 0;
    const reportedRecordCount = safeInteger(payload?.chainEvidence?.recordCount);

    if (httpStatus === 503) {
      const indexerStatus = normalizeD1WorkerIndexerHeartbeatEnvelope(payload);
      if (!indexerStatus) {
        report({
          code: 'invalid_unavailable_envelope',
          httpStatus,
          candidateRows,
          reportedRecordCount,
          acceptedRows: 0,
        });
        return [];
      }
      report({
        code: 'heartbeat_only',
        httpStatus,
        candidateRows: 0,
        reportedRecordCount: 0,
        acceptedRows: 0,
        indexerStatus,
      });
      return [];
    }

    const indexerStatus = normalizeD1WorkerIndexerStatus(payload?.chainEvidence?.indexerStatus);
    const rows = normalizeD1WorkerActivityEnvelope(payload);
    report({
      code: rows.length > 0 ? 'accepted' : 'invalid_envelope',
      httpStatus,
      candidateRows,
      reportedRecordCount,
      acceptedRows: rows.length,
      indexerStatus,
    });
    return rows;
  } catch (error) {
    const errorName = error && typeof error.name === 'string' ? error.name : 'UnknownError';
    report({
      code: errorName === 'TimeoutError' || errorName === 'AbortError' ? 'timeout' : 'fetch_failed',
      errorName,
    });
    return [];
  }
}

export const D1_FALLBACK_RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Bound D1 fallback rows merged into the "recent" activity sample.
 * Verified live 2027-01-01: 17 of 47 recent rows were payments from
 * 2026-12-06..18 merged solely because their txids were absent from the
 * fresh Supabase window, diluting the recent sample and skewing the
 * operation-family percentages. When primary (Supabase) rows exist, a
 * fallback row must fall within the window ending at the newest primary
 * row; when no primary rows exist the fallback is the only evidence and
 * is kept whole (freshness/partial labelling already covers that case).
 */
export function filterD1FallbackRowsForRecentWindow(
  fallbackRows,
  primaryRows,
  windowMs = D1_FALLBACK_RECENT_WINDOW_MS,
  nowMs = Date.now(),
) {
  if (!Array.isArray(fallbackRows)) return [];
  // A future-dated fallback row must never top the recent sample as the
  // newest activity: the window had a lower bound only, so one bad
  // clock row sorted first forever. Five minutes of skew is allowed.
  const futureBoundMs = (Number.isFinite(nowMs) ? nowMs : Date.now()) + 5 * 60 * 1000;
  const plausible = fallbackRows.filter((row) => {
    const createdMs = Date.parse(row?.created_at || '');
    return Number.isFinite(createdMs) && createdMs <= futureBoundMs;
  });
  const primaryTimes = (Array.isArray(primaryRows) ? primaryRows : [])
    .map((row) => Date.parse(row?.created_at || ''))
    .filter(Number.isFinite);
  if (primaryTimes.length === 0) return plausible;
  const newestPrimaryMs = Math.max(...primaryTimes);
  const cutoffMs = newestPrimaryMs - windowMs;
  return plausible.filter((row) => Date.parse(row.created_at) >= cutoffMs);
}
