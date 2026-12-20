const HORIZON_ORIGIN = "https://api.mainnet.minepi.com";
const ACCOUNT_PATTERN = /^G[A-Z2-7]{55}$/;
const CURSOR_PATTERN = /^\d{1,22}$/;
const HASH_PATTERN = /^[0-9a-f]{64}$/i;
const AMOUNT_PATTERN = /^\d{1,20}(?:\.\d{1,7})?$/;
const MAX_CURSOR = 9999999999999999999999n;

export function isPiAccountAddress(value) {
  return typeof value === "string" && ACCOUNT_PATTERN.test(value);
}

export function parsePiWalletActivityCursor(value) {
  if (typeof value !== "string" || !CURSOR_PATTERN.test(value)) return null;
  try {
    const parsed = BigInt(value);
    return parsed >= 0n && parsed <= MAX_CURSOR ? value : null;
  } catch {
    return null;
  }
}

function isPositivePiAmount(value) {
  if (typeof value !== "string" || !AMOUNT_PATTERN.test(value)) return false;
  const parts = value.split(".");
  const whole = BigInt(parts[0]);
  const fraction = BigInt((parts[1] || "").padEnd(7, "0"));
  return whole * 10000000n + fraction > 0n;
}

function maskPiAccount(value) {
  return value.slice(0, 6) + "…" + value.slice(-5);
}

/**
 * @param {string} walletAddress
 * @param {string | null} [cursor]
 * @returns {string}
 */
export function buildPiPublicWalletPaymentsUrl(walletAddress, cursor = null) {
  if (!isPiAccountAddress(walletAddress)) throw new TypeError("Invalid Pi app wallet address.");
  const parsedCursor = cursor === null ? null : parsePiWalletActivityCursor(cursor);
  if (cursor !== null && parsedCursor === null) throw new TypeError("Invalid Pi Horizon cursor.");

  const url = new URL("/accounts/" + encodeURIComponent(walletAddress) + "/payments", HORIZON_ORIGIN);
  url.searchParams.set("order", "desc");
  url.searchParams.set("limit", "50");
  if (parsedCursor !== null) url.searchParams.set("cursor", parsedCursor);
  return url.toString();
}

export function normalizePiPublicIncomingPayment(record, walletAddress) {
  if (!isPiAccountAddress(walletAddress) || !record || typeof record !== "object" || Array.isArray(record)) {
    return null;
  }
  if (
    record.type !== "payment"
    || record.transaction_successful !== true
    || record.asset_type !== "native"
    || record.to !== walletAddress
  ) return null;

  const operationId = typeof record.id === "string" && CURSOR_PATTERN.test(record.id)
    ? record.id
    : null;
  const transactionHash = typeof record.transaction_hash === "string" && HASH_PATTERN.test(record.transaction_hash)
    ? record.transaction_hash.toLowerCase()
    : null;
  const createdAtMs = typeof record.created_at === "string" ? Date.parse(record.created_at) : Number.NaN;
  const amountPi = typeof record.amount === "string" && isPositivePiAmount(record.amount)
    ? record.amount
    : null;
  const sender = isPiAccountAddress(record.from) ? maskPiAccount(record.from) : null;

  if (!operationId || !transactionHash || !Number.isFinite(createdAtMs) || !amountPi || !sender) return null;

  return {
    operationId,
    transactionHash,
    createdAtUtc: new Date(createdAtMs).toISOString(),
    amountPi,
    senderMasked: sender,
    asset: "Pi",
    direction: "incoming",
    onChainSuccessful: true,
  };
}

export function extractPiPublicWalletNextCursor(nextHref, walletAddress) {
  if (typeof nextHref !== "string" || !isPiAccountAddress(walletAddress)) return null;
  try {
    const nextUrl = new URL(nextHref, HORIZON_ORIGIN);
    const expectedPath = "/accounts/" + encodeURIComponent(walletAddress) + "/payments";
    if (nextUrl.origin !== HORIZON_ORIGIN || nextUrl.pathname !== expectedPath) return null;
    return parsePiWalletActivityCursor(nextUrl.searchParams.get("cursor"));
  } catch {
    return null;
  }
}
