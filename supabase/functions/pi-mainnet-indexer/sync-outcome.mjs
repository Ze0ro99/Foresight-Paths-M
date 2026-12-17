const SAFE_ERROR_CODE = /^(?:SUPABASE_(?:REQUEST_TIMEOUT:[A-Z0-9_]+|INVALID_JSON|[1-5][0-9]{2})|HORIZON_(?:REQUEST_TIMEOUT:[A-Z0-9_]+|HTTP_[1-5][0-9]{2}|INVALID_RESPONSE|INVALID_RECORD|URL_REJECTED)|INDEXER_FAILURE)$/;

function safeErrorCode(reason) {
  const candidate = reason instanceof Error ? reason.message : "";
  return SAFE_ERROR_CODE.test(candidate) ? candidate : "INDEXER_FAILURE";
}

/**
 * Transactions and operations are the required index streams. The latest-ledger
 * snapshot is supplemental: a transient ledger write must not invalidate two
 * successfully persisted cursor streams. allSettled also prevents the caller
 * from releasing the distributed lease while another stream is still running.
 */
export async function runIndexerSync({ transactions, operations, ledgers }) {
  const [transactionResult, operationResult, ledgerResult] = await Promise.allSettled([
    Promise.resolve().then(transactions),
    Promise.resolve().then(operations),
    Promise.resolve().then(ledgers),
  ]);

  if (transactionResult.status === "rejected") throw transactionResult.reason;
  if (operationResult.status === "rejected") throw operationResult.reason;

  return {
    transactions: transactionResult.value,
    operations: operationResult.value,
    latestLedgerSequence: ledgerResult.status === "fulfilled" ? ledgerResult.value : null,
    ledgerSyncStatus: ledgerResult.status === "fulfilled" ? "healthy" : "degraded",
    ledgerSyncErrorCode: ledgerResult.status === "rejected" ? safeErrorCode(ledgerResult.reason) : null,
  };
}
