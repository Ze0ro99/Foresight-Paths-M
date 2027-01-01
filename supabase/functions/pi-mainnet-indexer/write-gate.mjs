/**
 * Storage-plan write gate for the Pi Mainnet chain indexer
 * (2027-01-02, option A). Closed by default: unless the operator
 * explicitly sets PI_MAINNET_INDEXER_WRITES_ENABLED to exactly "true",
 * the indexer performs no writes at all — no chain rows, no sync
 * state, no lease, no proposals. Any other value (unset, "1", "yes",
 * "TRUE ") keeps the gate closed so a typo can never restart the
 * raw-chain ingestion that filled Supabase past the free-tier limit.
 *
 * Reversible: set the env var to "true" and redeploy/restart to resume;
 * the stored paging-token watermark is untouched while paused.
 */
export const INDEXER_WRITES_ENV = "PI_MAINNET_INDEXER_WRITES_ENABLED";

export function indexerWritesEnabled(envValue) {
  return envValue === "true";
}

export function indexerPausedResponseBody() {
  return {
    ok: true,
    status: "paused",
    network: "Pi Mainnet",
    writesEnabled: false,
    reason: "PI_MAINNET_INDEXER_WRITES_ENABLED is not 'true'; chain ingestion is paused under the storage plan. Observatory reads Horizon directly.",
  };
}
