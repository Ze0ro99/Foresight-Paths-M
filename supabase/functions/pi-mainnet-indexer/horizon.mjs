const HASH_RE = /^[0-9a-f]{64}$/i;
const ACCOUNT_RE = /^G[A-Z2-7]{55}$/;
const INTEGER_RE = /^\d{1,22}$/;
const DECIMAL_RE = /^\d{1,24}(?:\.\d{1,7})?$/;

function safeString(value, max = 180) {
  return typeof value === "string" && value.length <= max && value.trim()
    ? value.trim()
    : null;
}

function safeInteger(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : null;
}

export function parsePagingToken(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value);
  if (!INTEGER_RE.test(raw)) return null;
  try {
    const parsed = BigInt(raw);
    return parsed >= 0n && parsed <= 9999999999999999999999n ? raw : null;
  } catch {
    return null;
  }
}

function safeAccount(value) {
  return typeof value === "string" && ACCOUNT_RE.test(value) ? value : null;
}

function safeDecimal(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value);
  return DECIMAL_RE.test(raw) ? raw : null;
}

function safeTimestamp(value) {
  if (typeof value !== "string" || value.length > 40) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

export function normalizeLedger(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
  const sequence = safeInteger(record.sequence, 1);
  const hash = safeString(record.hash, 64);
  const closedAt = safeTimestamp(record.closed_at);
  if (!sequence || !hash || !HASH_RE.test(hash) || !closedAt) return null;
  return {
    sequence,
    ledger_hash: hash.toLowerCase(),
    previous_ledger_hash: safeString(record.prev_hash, 64)?.toLowerCase() ?? null,
    closed_at: closedAt,
    successful_transaction_count: safeInteger(record.successful_transaction_count) ?? 0,
    failed_transaction_count: safeInteger(record.failed_transaction_count) ?? 0,
    operation_count: safeInteger(record.operation_count) ?? 0,
    total_coins: safeDecimal(record.total_coins),
    fee_pool: safeDecimal(record.fee_pool),
    base_fee_stroops: safeInteger(record.base_fee_in_stroops) ?? null,
    protocol_version: safeInteger(record.protocol_version, 1, 1000),
    updated_at: new Date().toISOString(),
  };
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function normalizeTransaction(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
  const hash = safeString(record.hash ?? record.id, 64);
  const pagingToken = parsePagingToken(record.paging_token);
  const createdAt = safeTimestamp(record.created_at);
  const ledgerSequence = safeInteger(record.ledger, 1);
  if (!hash || !HASH_RE.test(hash) || !pagingToken || !createdAt || ledgerSequence === null) return null;
  if (typeof record.successful !== "boolean") return null;

  const allowedMemoTypes = new Set(["none", "text", "id", "hash", "return"]);
  const rawMemoType = safeString(record.memo_type, 16)?.toLowerCase() ?? null;
  const memoType = rawMemoType && allowedMemoTypes.has(rawMemoType) ? rawMemoType : null;
  const memo = typeof record.memo === "string" && record.memo.length <= 128 ? record.memo : null;
  const memoSha256 = memoType && memoType !== "none" && memo !== null
    ? await sha256Hex(memoType + ":" + memo)
    : null;

  const rawSignatures = Array.isArray(record.signatures) ? record.signatures : [];
  const signaturesValid = rawSignatures.length > 0
    && rawSignatures.length <= 20
    && rawSignatures.every((signature) =>
      typeof signature === "string"
      && signature.length >= 40
      && signature.length <= 180
      && /^[A-Za-z0-9+/_=-]+$/.test(signature)
    );
  const canonicalSignatures = signaturesValid
    ? [...rawSignatures].sort()
    : [];
  const signaturesSha256 = canonicalSignatures.length > 0
    ? await sha256Hex(canonicalSignatures.join("\n"))
    : null;

  return {
    hash: hash.toLowerCase(),
    paging_token: pagingToken,
    ledger_sequence: ledgerSequence,
    created_at: createdAt,
    source_account: safeAccount(record.source_account),
    successful: record.successful,
    fee_charged_stroops: parsePagingToken(record.fee_charged),
    operation_count: safeInteger(record.operation_count) ?? 0,
    memo_type: memoType,
    memo_sha256: memoSha256,
    signature_count: signaturesSha256 ? canonicalSignatures.length : 0,
    signatures_sha256: signaturesSha256,
    provenance_checked_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

export function normalizeOperation(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
  const id = parsePagingToken(record.id);
  const pagingToken = parsePagingToken(record.paging_token ?? record.id);
  const transactionHash = safeString(record.transaction_hash, 64);
  const createdAt = safeTimestamp(record.created_at);
  const operationType = safeString(record.type, 80);
  const ledgerSequence = record.ledger === undefined || record.ledger === null ? null : safeInteger(record.ledger, 1);
  if (!id || !pagingToken || !transactionHash || !HASH_RE.test(transactionHash) || !createdAt || !operationType || (record.ledger !== undefined && record.ledger !== null && ledgerSequence === null)) return null;
  if (typeof record.transaction_successful !== "boolean") return null;

  const assetType = safeString(record.asset_type, 32)
    ?? (record.asset === "native" ? "native" : null);
  return {
    id,
    paging_token: pagingToken,
    transaction_hash: transactionHash.toLowerCase(),
    ledger_sequence: ledgerSequence,
    transaction_successful: record.transaction_successful,
    source_account: safeAccount(record.source_account),
    operation_type: operationType,
    operation_type_i: safeInteger(record.type_i, 0, 1000),
    created_at: createdAt,
    from_account: safeAccount(record.from ?? record.sponsor),
    to_account: safeAccount(record.to ?? record.claimant),
    asset_type: assetType,
    asset_code: safeString(record.asset_code, 12),
    asset_issuer: safeAccount(record.asset_issuer),
    amount: safeDecimal(record.amount),
    updated_at: new Date().toISOString(),
  };
}

export function buildHorizonPageUrl(resource, { cursor = null, order = "desc", limit = 100 } = {}) {
  if (!["transactions", "operations", "ledgers"].includes(resource)) {
    throw new TypeError("Unsupported Horizon resource.");
  }
  if (!["asc", "desc"].includes(order)) throw new TypeError("Unsupported Horizon order.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new RangeError("Invalid Horizon page size.");
  const parsedCursor = cursor === null ? null : parsePagingToken(cursor);
  if (cursor !== null && parsedCursor === null) throw new TypeError("Invalid Horizon cursor.");
  const url = new URL("https://api.mainnet.minepi.com/" + resource);
  url.searchParams.set("order", order);
  url.searchParams.set("limit", String(limit));
  if (parsedCursor !== null) url.searchParams.set("cursor", parsedCursor);
  return url.toString();
}


/**
 * Build a fixed, bounded transaction-scoped operations URL for receipt
 * provenance repair. This never accepts arbitrary origins, paths or hashes.
 */
export function buildHorizonTransactionOperationsUrl(hash, { limit = 20 } = {}) {
  if (typeof hash !== "string" || !HASH_RE.test(hash)) {
    throw new TypeError("Invalid Pi Mainnet transaction hash.");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw new RangeError("Invalid transaction operation page size.");
  }
  const url = new URL(
    "/transactions/" + hash.toLowerCase() + "/operations",
    "https://api.mainnet.minepi.com",
  );
  url.searchParams.set("order", "asc");
  url.searchParams.set("limit", String(limit));
  return url.toString();
}


/**
 * Accept only a complete, successful transaction operation set before an
 * idempotent upsert. Duplicate operation IDs are rejected because an upsert
 * would collapse them and otherwise make the refreshed count misleading.
 *
 * @param {Array<{ id: unknown, transaction_hash: unknown, transaction_successful: unknown }>} records
 * @param {{ transactionHash?: string, expectedOperationCount?: number, maxOperationCount?: number }} [options]
 * @returns {boolean}
 */
export function hasCompleteSuccessfulOperationSet(
  records,
  { transactionHash, expectedOperationCount, maxOperationCount = 20 } = {},
) {
  const hash = typeof transactionHash === "string" ? transactionHash.toLowerCase() : "";
  if (
    !HASH_RE.test(hash) ||
    !Number.isSafeInteger(expectedOperationCount) ||
    !Number.isSafeInteger(maxOperationCount) ||
    maxOperationCount < 1 ||
    maxOperationCount > 20 ||
    expectedOperationCount < 1 ||
    expectedOperationCount > maxOperationCount ||
    !Array.isArray(records) ||
    records.length !== expectedOperationCount
  ) {
    return false;
  }

  const seenOperationIds = new Set();
  for (const record of records) {
    if (!record || typeof record !== "object" || Array.isArray(record)) return false;
    const id = parsePagingToken(record.id);
    const recordHash = typeof record.transaction_hash === "string"
      ? record.transaction_hash.toLowerCase()
      : "";
    if (
      !id ||
      !HASH_RE.test(recordHash) ||
      recordHash !== hash ||
      record.transaction_successful !== true ||
      seenOperationIds.has(id)
    ) {
      return false;
    }
    seenOperationIds.add(id);
  }
  return true;
}
