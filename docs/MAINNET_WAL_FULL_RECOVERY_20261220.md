# Mainnet WAL Disk-Full Recovery — 2026-12-20

**Status: PostgreSQL unavailable; recovery is blocked by physical disk exhaustion.** This is an incident record and operator runbook, not evidence that the database has recovered.

## Verified evidence

Supabase Management API reported project `zbnhrfndkonltgvwsiev` as `ACTIVE_HEALTHY`, but database SQL connections failed with PostgreSQL SQLSTATE `57P03` (`the database system is not accepting connections`). The management-plane status is not sufficient to establish PostgreSQL readiness.

The Supabase unified Postgres logs, queried using the documented `log_attributes['parsed.sql_state_code']` field, returned:

- `2026-12-20T15:34:18.236Z`: FATAL `53100`, `could not write to file "pg_wal/xlogtemp.47587": No space left on device`.
- `2026-12-20T15:38:23.124Z`: FATAL `53100`, `could not write to file "pg_wal/xlogtemp.48921": No space left on device`.
- At `15:39:42Z`, logs showed an interrupted, unclean shutdown and automatic recovery starting again. WAL redo then advanced, but connections still returned `57P03` through `15:39:59Z`.

This confirms a physical disk-full failure during WAL/recovery writes. It is not merely the organization-level 500 MB fair-use restriction, and it is not only a read-only transaction error (`25006`).

The owner supplied Dashboard screenshots showing Supabase's warning that the project is nearing disk exhaustion. A disk chart rendered as `0 bytes` / no data must not be interpreted as a zero-usage measurement during this incident: Supabase states disk metrics are updated daily, and the server logs contain direct `53100` evidence.

## Quota distinction

Supabase's [Understanding Database and Disk Size](https://supabase.com/docs/guides/platform/database-size) documentation distinguishes:

- Free Plan physical disk is fixed and does not autoscale.
- The current English documentation content retrieved by Supabase's documentation search states that Free Plan projects include **1 GB of disk space**. The Arabic excerpt supplied by the owner states **2 GB**. This discrepancy is unresolved; verify the actual allocated disk size in the project's Database Settings before using either number in a capacity calculation.
- WAL and system files consume disk in addition to the database's data/index size.
- The 500 MB database-size quota is a separate organization-level fair-use restriction (averaged over the billing period); it does not itself trigger physical disk exhaustion.
- At 95% disk utilization, Supabase attempts to put the database into read-only mode. WAL and in-flight writes may still fill the disk. If the disk becomes full, Postgres shuts down.

Therefore, reducing table rows or remaining below 500 MB does not prove that the physical disk has safe headroom.

## Recovery constraint

The same Supabase documentation states that when a database is down because its disk is full, the documented recovery path is:

1. Upgrade to Pro.
2. Select **Restart project** from General Settings.
3. Allow the project to recover.

This is a paid path. It was **not** performed or authorized in this incident. No plan change, spend-cap change, project restart, pause/restore, or other billing action was taken.

The [Database Backups](https://supabase.com/docs/guides/platform/backups) documentation says automatic daily backups are provided for Pro, Team, and Enterprise; Free projects are advised to export regularly with Supabase CLI and maintain off-site backups. Do not assume a daily managed backup exists for this Free project. An existing owner-held export or backup must be located and verified before relying on it.

## Safe recovery gate

Do not execute SQL, run retention, or perform database maintenance while SQL returns `57P03` / `53100`.

If PostgreSQL begins accepting connections again without a paid restart:

1. Immediately verify SQL connectivity and recovery state; do not infer readiness from `ACTIVE_HEALTHY` alone.
2. Apply the repository's recovery migration `20261219220000_mainnet_pause_retention_cron_for_recovery.sql` and verify the named job `prune-mainnet-operational-chain-window` is absent. The migration file exists in the repository, but its applied state on the live database is unknown while SQL is unavailable.
3. Confirm a recent restorable backup/export and inspect physical disk and WAL headroom.
4. Confirm `20261219172000_mainnet_retention_low_temp_batches.sql` is in the live migration history. Do not run the older ordered 50,000-row implementation.
5. Only after headroom is established, manually invoke the low-temp retention function once. Review its counts and health before any further invocation. Keep cron unscheduled during recovery.
6. Follow the repository retention runbook: do not use `VACUUM FULL`; run ordinary `ANALYZE` only after the backlog has drained and PostgreSQL is stable.
7. Reconcile Pi Platform receipts, payment intents, and entitlements only after the financial database is readable. Any two-day compensation must be eligibility-checked, auditable, and idempotent.

Existing repository references:
- `supabase/migrations/20261219172000_mainnet_retention_low_temp_batches.sql`
- `supabase/migrations/20261219220000_mainnet_pause_retention_cron_for_recovery.sql`
- `docs/DATABASE_RETENTION_MAINNET.md`

## Cloudflare application-level failures observed

The CI observability report for 2026-12-20 showed 148 account-wide Worker requests out of the configured 100,000/day allowance (0.15%), 99,852 remaining, 368 subrequests, and zero invocation errors. It separately returned 88 Primary Production Worker exception events in the last 24 hours (PR Preview traffic excluded). The sample includes repeated `GET /api/news` failures and `[scheduled-refresh] endpoint returned non-success` events.

These are application-level fetch/scheduled-refresh failures, not Cloudflare Worker invocation errors. The current `/api/news` route reads the cached `news_items` and `source_registry` tables from Supabase and returns 503 if the news-cache query fails. The Cloudflare cron invokes `/api/news` and `/api/global-sense` every 30 minutes. The exception sample is consistent with the Mainnet Postgres outage; exact HTTP status/error details are not present in the emitted sample and must not be invented. The daily Cloudflare allowance is healthy, but application data availability is not.

## Explicit non-actions

No production SQL writes, row deletions, migrations, `VACUUM`, WAL file manipulation, replication-slot changes, project restart, plan upgrade, entitlement extension, payment activation, or production deployment were performed as part of this incident review.

The retention migration does not create `public.pi_chain_24h_summary`; that requested summary remains a separate, schema-reviewed follow-up and must not be improvised while the database is unavailable.
