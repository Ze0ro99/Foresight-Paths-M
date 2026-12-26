# Pi Mainnet Horizon Indexer for Cloudflare D1

## Purpose

Keep the Observatory's verified Pi activity evidence fresh while Supabase PostgreSQL is unavailable. The scheduled **primary** Cloudflare Worker reads public Pi Mainnet Horizon operations and writes only normalized, independently verified chain evidence to the existing D1 database.

This is an activity-indexing fallback only. It does not replace Supabase Auth/PostgreSQL, and it does not create Pi Platform U2A payment receipts, subscription entitlements, wallet balances, financial journal entries or agent permissions.

## Safety and limits

- Mainnet only: runtime execution requires `PI_MAINNET_APP_ENABLED=true`, `PI_SANDBOX_MODE=false`, `PI_NETWORK=Pi Network`, and `PI_HORIZON_D1_INDEXER_ENABLED=true`. On 2026-12-26, after a Production D1 Time Travel bookmark and isolated Preview verification, only the additive `0006_pi_horizon_indexer_state.sql` migration was applied to the private Mainnet D1. The primary Worker enables the indexer; backup and Testnet Preview remain disabled.
- The backup Worker and Testnet Preview explicitly keep the indexer disabled. Only the existing primary Worker Cron runs it, avoiding duplicate schedules.
- One Horizon account-operations page per run, at most 25 operations. Every Horizon response is capped at 128 KiB; parent transactions are fetched with concurrency capped at 4 and a 5-second timeout.
- Amounts are converted to stroops with BigInt arithmetic (1 Pi = 10,000,000 stroops).
- Only successful native `payment` operations involving the configured receiving account are candidates. The parent transaction must independently confirm the same hash, success, ledger, fee and timestamp.
- A transaction with multiple payment operations is skipped because the D1 evidence table uses one transaction hash per row. The cursor still advances and the run is marked `partial`; this must remain visible in the indexer state.
- Writes use the existing D1 verifier and atomic chain-record + verification-proof batch. Conflicts are ignored idempotently.
- The indexer stores no Memo, user UID, envelope XDR, transaction signatures or raw Horizon payload. It never writes to payment intents, subscription payments, entitlements, wallet balances or financial journals.
- No retention deletion or data compaction is performed. Existing verified records are preserved.

## Cursor and failure behaviour

The cursor is the Horizon operation paging token. It is initialized from the latest existing verified operation id when the state row is first used, and then advanced only after the page has been validated and the D1 evidence batch has completed. If Horizon or the D1 write fails, the cursor is not advanced; the next Cron run retries the same page. Error state contains a bounded error code only, never a response body or private data.

## Monitoring

Read `pi_horizon_indexer_state` for the last cursor, ledger sequence, last attempted/successful timestamp, status, scanned/verified counts and bounded error code. A `partial` status means at least one multi-operation transaction was skipped; `error` means the page was not committed and the cursor was retained.

## Recovery boundary

When Supabase is available again, reconcile D1 evidence against Supabase's authoritative chain, payment and entitlement ledgers. Do not infer subscriptions from these chain rows. Official U2A activation still requires the Pi Platform PaymentDTO, matching owner UID/metadata and successful completion read-back.


## Current rollout gate — Production additive state migration verified

The private Mainnet D1 migration 0006_pi_horizon_indexer_state.sql was
reviewed against the isolated Preview result and applied additively after a
Cloudflare Time Travel bookmark. Read-back confirmed one idle state row,
17 existing verified chain records, 17 verification proofs, and no change to
payment, wallet, entitlement or financial row counts. The migration was
recorded in d1_migrations; migrations 0004 and 0005 were not applied.

The primary Worker now uses a single */30 * * * * Cron trigger. It refreshes
/api/news and /api/global-sense, and runs the bounded Mainnet Horizon indexer
because PI_HORIZON_D1_INDEXER_ENABLED=true on the primary only. Backup and
Testnet Preview remain disabled and unscheduled, preventing duplicate
indexing or network mixing. The indexer writes verified chain-evidence records
only; it cannot create Pi Platform receipts, payment intents, entitlements,
wallet balances or financial journal entries. All U2A payment, subscription,
service-payment, signing, transfer and payout gates remain disabled.

Automatic code promotions still do not apply pending Production D1 migrations.
Future private-ledger migrations require a separate manual dispatch and a
reviewed backup/recovery check. The first scheduled execution must be verified
from pi_horizon_indexer_state; an error state must retain its cursor for retry
and must not be reported as a successful index.
