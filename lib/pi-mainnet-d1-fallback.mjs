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
