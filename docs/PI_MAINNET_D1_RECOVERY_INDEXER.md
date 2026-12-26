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


## Production additive state migration and independent recovery copy — 2026-12-26

The private Mainnet D1 migration 0006_pi_horizon_indexer_state.sql was
reviewed against the isolated Preview result and applied additively after a
Cloudflare Time Travel bookmark. It created one state row without changing
the existing 17 verified chain records and 17 verification proofs. Migrations
0004 and 0005 remain unapplied; payment, subscription, entitlement, wallet and
financial tables remain empty in this separate D1.

A separate EU D1 recovery database was created:
- Name: foresight-paths-mainnet-d1-independent-backup-20261226
- ID: 21f95b0e-4895-482f-9977-1fb51e20ace5
- Snapshot cut: 2026-12-26T01:56:34Z
- Time Travel bookmark: 00000000-0000000d-0000514d-910406b1abe417fdaa08c66f771bfbf9

The snapshot was restored into the separate database, then its Obsidian
user-note table, FTS5 virtual index, indexes, triggers and views were rebuilt.
Read-back confirmed all 27 application tables have identical row counts,
all 17 chain records and 17 verification proofs are byte-for-byte equivalent,
and sqlite_master object counts match (28 tables, 13 indexes, 13 triggers,
2 views). The Obsidian note table was empty at snapshot time. This is an
independent D1 database in the same Cloudflare account/provider, not an
off-site provider backup, and it is a cold snapshot rather than a live mirror.
Do not route production writes to it or claim Supabase recovery from this copy.

The primary Worker Cron was configured through the Cloudflare schedules API
and read back as one */30 * * * * trigger; the backup Worker remains unscheduled.
The first scheduled execution at 2026-12-26T02:00:07Z attempted the Horizon read
but recorded HORIZON_NETWORK_ERROR. The cursor did not advance, no chain rows
were written, and the 17/17 evidence counts stayed unchanged. The failure state
was retained for retry. The public Pi Horizon fee_stats endpoint was reachable
from an external probe, but this does not prove Worker egress was successful.

The indexer uses fetch(..., { redirect: 'error' }) while both Worker configs use
compatibility_date 2026-12-03. Cloudflare requires the fetch_redirect_error
compatibility flag for that redirect mode on compatibility dates before
2026-12-22. The release candidate adds this flag to primary and backup configs,
preserves a safe underlying network-error cause for diagnostics, and makes the
primary deployment workflow set and read back the Cron trigger after every
successful promotion. These changes are not considered operational until CI,
Worker promotion and a subsequent scheduled run show healthy/partial status
with an advancing cursor.

The backup and Testnet Preview remain disabled for indexing, preventing
duplicate or network-mixed evidence. The indexer writes chain-evidence only;
it cannot create Pi Platform receipts, payment intents, entitlements, wallet
balances or financial journal entries. All U2A payment, subscription,
service-payment, signing, transfer and payout gates remain disabled.

Automatic code promotions still do not apply pending Production D1 migrations.
Future private-ledger migrations require a separate manual dispatch and a
reviewed backup/recovery check.
