/**
 * Keep browser refreshes infrequent so open workspaces do not repeatedly invoke
 * global-source ingestion while Mainnet PostgreSQL is under recovery.
 */
export const GLOBAL_SENSE_POLL_INTERVAL_MS = 300_000;
