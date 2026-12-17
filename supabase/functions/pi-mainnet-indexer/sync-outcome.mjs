const SAFE_ERROR_CODE = /^[A-Z0-9_:-]{1,80}$/;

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
