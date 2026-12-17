import test from "node:test";
import assert from "node:assert/strict";
import { runIndexerSync } from "../supabase/functions/pi-mainnet-indexer/sync-outcome.mjs";

test("keeps required transaction and operation streams healthy when ledger metadata times out", async () => {
  const result = await runIndexerSync({
    transactions: async () => ({ resource: "transactions", recordsStored: 4 }),
    operations: async () => ({ resource: "operations", recordsStored: 8 }),
    ledgers: async () => {
      throw new Error("SUPABASE_REQUEST_TIMEOUT:PI_CHAIN_LEDGERS");
    },
  });

  assert.equal(result.transactions.recordsStored, 4);
  assert.equal(result.operations.recordsStored, 8);
  assert.equal(result.latestLedgerSequence, null);
  assert.equal(result.ledgerSyncStatus, "degraded");
  assert.equal(result.ledgerSyncErrorCode, "SUPABASE_REQUEST_TIMEOUT:PI_CHAIN_LEDGERS");
});

test("returns a healthy ledger status when every index stream succeeds", async () => {
  const result = await runIndexerSync({
    transactions: async () => ({ recordsStored: 1 }),
    operations: async () => ({ recordsStored: 2 }),
    ledgers: async () => 30150000,
  });

  assert.equal(result.latestLedgerSequence, 30150000);
  assert.equal(result.ledgerSyncStatus, "healthy");
  assert.equal(result.ledgerSyncErrorCode, null);
});

test("waits for all streams to settle before propagating required stream failures", async () => {
  let operationsFinished = false;
  let ledgersFinished = false;

  await assert.rejects(
    runIndexerSync({
      transactions: async () => {
        throw new Error("SUPABASE_REQUEST_TIMEOUT:PI_CHAIN_TRANSACTIONS");
      },
      operations: async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        operationsFinished = true;
        return { recordsStored: 1 };
      },
      ledgers: async () => {
        ledgersFinished = true;
        return 30150000;
      },
    }),
    /SUPABASE_REQUEST_TIMEOUT:PI_CHAIN_TRANSACTIONS/,
  );

  assert.equal(operationsFinished, true);
  assert.equal(ledgersFinished, true);
});

test("does not expose arbitrary exception text as a ledger error code", async () => {
  const result = await runIndexerSync({
    transactions: async () => ({ recordsStored: 1 }),
    operations: async () => ({ recordsStored: 1 }),
    ledgers: async () => {
      throw new Error("unexpected message containing a private token");
    },
  });

  assert.equal(result.ledgerSyncStatus, "degraded");
  assert.equal(result.ledgerSyncErrorCode, "INDEXER_FAILURE");
});

test("does not expose uppercase secret-shaped text as a safe error code", async () => {
  const result = await runIndexerSync({
    transactions: async () => ({ recordsStored: 1 }),
    operations: async () => ({ recordsStored: 1 }),
    ledgers: async () => {
      throw new Error("SUPABASE_SECRET_TOKEN_DO_NOT_LOG");
    },
  });

  assert.equal(result.ledgerSyncStatus, "degraded");
  assert.equal(result.ledgerSyncErrorCode, "INDEXER_FAILURE");
});
