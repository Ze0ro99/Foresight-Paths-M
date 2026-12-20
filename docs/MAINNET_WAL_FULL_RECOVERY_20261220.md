# Mainnet WAL Disk-Full Recovery — 2026-12-20

**Status: PostgreSQL is still unavailable to SQL clients; automatic WAL redo was progressing in the latest available logs, but recovery has not been verified complete.** This is an incident record and runbook, not evidence that the database has recovered.

## Verified disk-full evidence

Supabase Management API reported project `zbnhrfndkonltgvwsiev` as `ACTIVE_HEALTHY`, but database SQL connections failed with PostgreSQL SQLSTATE `57P03` (`the database system is not accepting connections`). The management-plane status is not sufficient to establish PostgreSQL readiness.

The Supabase unified Postgres logs returned:

- `2026-12-20T15:34:18.236Z`: FATAL `53100`, `could not write to file "pg_wal/xlogtemp.47587": No space left on device`.
- `2026-12-20T15:38:23.124Z`: FATAL `53100`, `could not write to file "pg_wal/xlogtemp.48921": No space left on device`.
- Repeated `57P03` connection rejections continued through at least `2026-12-20T16:47:38.918Z`.

This confirms a physical disk-full failure during WAL/recovery writes. It is not merely the organization-level 500 MB fair-use restriction, and it is not only a read-only transaction error (`25006`).

## Clarification of the owner's 196 GB Usage screenshot

The owner supplied a Supabase organization Usage screenshot for the billing cycle **2026-12-14 through 2027-01-14**. The project selector in the screenshot is **All projects**. Its visible metrics are:

- **Logs Query** (Arabic label: log query): allowance displayed as **100 GB**, scanned usage **196.027 GB**, showing **196%**.
- **Logs Ingest**: allowance **1 GB**, ingested volume **0.223 GB**, showing **22%**.
- **Database Size**: allowance **0.5 GB**, measured database size **0.078 GB**, showing **16%**.
- **Egress**: allowance **5 GB**, usage **0.262 GB**, showing **5%**.
- **Edge Function Invocations**: **11,619 / 500,000** (about 2%).

This establishes that the displayed **196.027 GB is Logs Query volume**: the total volume of log data scanned when logs are read in Supabase Studio, the Management API, the CLI, or another interface. It is **not** 196 GB of stored log files, Postgres rows, WAL, or database size. It is also an organization-wide/all-projects figure in this screenshot, not a Mainnet-only measurement.

The separate Logs Ingest figure is only 0.223 GB / 1 GB in the screenshot. The separate Database Size figure is 0.078 GB / 0.5 GB. These figures do not show 196 GB stored in Postgres.

Supabase's [Manage Logs usage](https://supabase.com/docs/guides/platform/manage-your-usage/logs) and [Manage Logs Query usage](https://supabase.com/docs/guides/platform/manage-your-usage/logs-query) docs describe Logs Query as bytes scanned by log-reading queries. The current documentation page retrieved during this review says billing/enforcement is not yet live. It also advises narrowing time ranges, filtering early, and avoiding frequent programmatic log polling.

**Allowance discrepancy to resolve:** the owner's screenshot displays a 100 GB Logs Query allowance, while the current Logs Query documentation content retrieved during this review lists a 1,000 GB Free allowance. Keep the account's visible Usage page as the recorded account-specific snapshot and verify the allowance with Supabase if the discrepancy persists. This discrepancy does not change the meaning of the 196.027 GB metric: it is query-scanned volume, not stored data.

Some earlier diagnostics in this incident used the Supabase Management API `query_logs` tool to scan Postgres logs over repeated time windows. Supabase explicitly counts Management API log reads toward Logs Query usage. Those diagnostic calls may therefore have contributed to the displayed metric; their exact contribution cannot be reconstructed from the available usage screenshot. Stop routine/broad log scans now. Future diagnostics must use one source at a time, narrow time ranges, minimal columns/fields, and a specific SQLSTATE or timestamp anchor.

Logs Explorer events are queried through Supabase's ClickHouse log store and are not rows in the Postgres `cron.job_run_details` table. A Postgres `DELETE` cannot prune Logs Query usage retroactively or delete ClickHouse log history.

## Separate PostgreSQL disk-full incident

The **196 GB Logs Query metric did not cause the Postgres WAL disk-full incident**. These are separate meters/systems.

Postgres WAL and system files consume physical database disk in addition to table data. The previously verified `53100` errors (`No space left on device` while writing `pg_wal/xlogtemp`) remain direct evidence of a physical Postgres disk problem. The Usage screenshot's 0.078 GB Database Size is logical database size; it does not show WAL/system-file use or prove physical disk headroom.

The Postgres `cron.job_run_details` table remains a separate possible source of database bloat because Supabase documents that pg_cron does not automatically clean old run details. Its physical size cannot be confirmed while SQL connections are rejected. Do not infer that it is 196 GB from the Usage screenshot.

The Logs Ingest value of 0.223 GB / 1 GB and Database Size value of 0.078 GB / 0.5 GB are both within the screenshot's displayed quotas. No Postgres row deletion should be performed to resolve Logs Query usage.

## WAL recovery progress and current state

The same recovery process reported:
- `2026-12-20T16:31:20.537Z`: redo LSN `2C/BE085FF8`.
- `2026-12-20T16:47:40.534Z`: redo LSN `2C/C07D99F8`, elapsed redo time `3470.02 s`.

The LSN increased during that interval, which is evidence that WAL redo was advancing. However, SQL probes still failed with `57P03` at the end of the available sample. The hourly log aggregation showed no new `53100` rows during the `16:00Z` hour, while `57P03` continued. This is a positive sign but does not prove free disk headroom or completed recovery.

## Quota distinction

Supabase's [Understanding Database and Disk Size](https://supabase.com/docs/guides/platform/database-size) documentation, updated 2026-12-18, states:

- Free Plan physical disk is fixed at **2 GB** and does not autoscale.
- The 500 MB database-size quota is a separate organization-level fair-use restriction; it is not the physical disk limit.
- WAL and system files consume disk in addition to database data and indexes.
- When physical disk usage reaches 95%, Supabase attempts to place Postgres into read-only mode. WAL and in-flight writes can still fill the disk; if the disk becomes full, Postgres shuts down.

Therefore a claim that **196 GB is physically stored inside this Free project's Postgres disk** is inconsistent with the documented 2 GB disk allowance. The 196 GB value may be an external/aggregated log metric, a different project/storage system, or a unit/context mismatch. It must be tied to its exact dashboard metric before treating it as physical Postgres disk usage.

## Scheduled jobs found in repository migrations

The following schedules are defined in tracked Mainnet migrations; their **currently applied/live state is unknown** while SQL is unavailable:

- `pi-mainnet-chain-indexer`: every minute; invokes the Pi chain indexer Edge Function.
- `pi-mainnet-public-24h-overview-refresh`: every five minutes; refreshes the materialized 24-hour overview.
- `prune-mainnet-operational-chain-window`: every five minutes; runs bounded retention.
- `foresight-mainnet-hazard-refresh`: every 15 minutes.
- `foresight-mainnet-cisa-kev-refresh`: every 15 minutes.
- `prune-pi-user-analysis-history`: daily at 03:17.

Supabase's [Cron documentation](https://supabase.com/docs/guides/cron) says each scheduled run and status is recorded in `cron.job_run_details`. Supabase's [Upgrading documentation](https://supabase.com/docs/guides/platform/upgrading) states that pg_cron does not automatically remove old run details, and a very large table can create serious disk pressure. During an in-place upgrade that table is duplicated, which can amplify disk pressure.

The recovery migration `20261219220000_mainnet_pause_retention_cron_for_recovery.sql` unschedules **only** `prune-mainnet-operational-chain-window`; it does not stop the other scheduled jobs. After PostgreSQL is reachable, inspect the complete live `cron.job` inventory before deciding which nonessential refresh jobs should remain paused during the cleanup window.

## Existing retention migration and its limits

The current low-temp migration `20261219172000_mainnet_retention_low_temp_batches.sql` is for operational-table/WAL pressure only; it is not a remedy for Logs Query scanned-volume usage:
- Deletes at most 20,000 `pi_chain_operations` rows per invocation.
- Deletes at most 20,000 `pi_chain_transactions` rows per invocation.
- Deletes at most 2,500 `pi_chain_ledgers` rows per invocation.
- Deletes at most 5,000 `cron.job_run_details` rows older than seven days per invocation.
- Preserves payment/intent transaction hashes and keeps the latest five ledger records.

This migration is present in GitHub, but its applied state on Mainnet is unknown. It does not create `public.pi_chain_24h_summary`. It also does not perform `ANALYZE` between the deletion batches.

## Recovery constraint and safe sequence

Do not execute SQL, run retention, or perform database maintenance while SQL returns `57P03` / `53100`. Do not run further broad `query_logs` scans to investigate the 196 GB metric; that meter tracks scanned log data and cannot free Postgres disk.

If PostgreSQL begins accepting connections again without a paid restart:

1. First verify SQL connectivity, `pg_is_in_recovery()`, and the actual database size. Do not infer readiness from `ACTIVE_HEALTHY` alone.
2. Inspect physical disk/WAL headroom from the Database Settings page. Do not infer disk headroom from the size of ClickHouse Logs Explorer results.
3. Inspect `cron.job` and `cron.job_run_details` using metadata-first queries (`pg_total_relation_size`, `pg_relation_size`, `pg_indexes_size`, `pg_class.reltuples`). Avoid a full `count(*)` scan of a suspected huge table before measuring it.
4. Apply `20261219220000_mainnet_pause_retention_cron_for_recovery.sql` and verify the named five-minute retention job is absent. Then inspect the other scheduled jobs and temporarily pause only those not required for recovery.
5. Confirm the applied history contains `20261219172000_mainnet_retention_low_temp_batches.sql`; do not run the older 50,000-row ordered implementation.
6. Verify that a recent restorable backup/export exists. Keep payment and wallet tables intact.
7. Once disk/WAL headroom is established, manually run a bounded cron-history cleanup in small transactions (start smaller than the existing 5,000-row batch if row size or WAL pressure is uncertain). Check row counts, relation size, and database health after each transaction. Retain the approved diagnostic window; do not truncate all history blindly.
8. After the backlog is drained and the database is stable, use ordinary `VACUUM` to make dead-tuple space reusable; do not use `VACUUM FULL` as an emergency action. Use `ANALYZE` to refresh statistics after cleanup. Neither operation should be started while recovery is active or disk headroom is unknown.
9. Re-enable only the essential schedules after confirming stable operation and bounded run-history growth.
10. Reconcile Pi Platform receipts, payment intents, and entitlements only after the financial database is readable. Any two-day compensation must be eligibility-checked, auditable, and idempotent.

The official [Free project Pause and Restore documentation](https://supabase.com/docs/guides/platform/upgrading#pause-and-restore) describes a physical-backup restore flow for Free projects in the context of Postgres upgrades. It is not a confirmed way to clear the Postgres WAL disk-full state and could roll the database back to a backup point. Do not use it as a disk-cleanup shortcut without first establishing the backup timestamp and acceptable data-loss window.

## Supabase Logs Query operating policy (confirmed from the Usage screenshot and live docs)

The Usage screenshot is set to **All projects** and shows a billing window of `2026-12-14` through `2027-01-14`:

- Logs Query: `196.027 GB / 100 GB` (196%).
- Logs Ingest: `0.223 GB / 1 GB` (22%).
- Database Size: `0.078 GB / 0.5 GB` (16%).
- Egress: `0.262 GB / 5 GB` (5%).
- Edge Function Invocations: `11,619 / 500,000` (about 2%).

The 100 GB Logs Query allowance matches Supabase's current rule: the Free Plan includes 1 GB of Logs Ingest and the query allowance is 100 times included ingest. Logs Query is the total volume of log data scanned by Studio, Management API, CLI, or other log-reading interfaces. It is **not stored log size**, a Postgres table size, disk use, or WAL size.

Supabase's current [Manage Logs usage](https://supabase.com/docs/guides/platform/manage-your-usage/logs) and [Manage Logs Query usage](https://supabase.com/docs/guides/platform/manage-your-usage/logs-query) pages say Logs Query is not billed directly and enforcement is **not yet live**. When enforcement takes effect, a Free organization that exceeds its allowance enters a degraded state the following month: log queries are rate-limited to 10/minute and retention is reduced to one hour. If it exceeds again during the degraded month, Logs API and Studio access can be cut off for the following month. Therefore the 196% warning should be addressed by reducing future scans; it is not a reason to delete Postgres data or upgrade the plan.

The screenshot's All projects selector means this is organization-wide usage. It does not attribute the 196.027 GB to Mainnet. The per-project usage page should be inspected once, manually, for Mainnet and other projects to attribute future usage; do not repeatedly refresh it through scripts.

Earlier incident diagnostics included multiple broad `query_logs` / Management API reads over repeated time windows. Those reads are included in Logs Query scanning, and may have contributed to the measured total. Their exact volume cannot be reconstructed from the screenshot. Do not run further routine or broad `query_logs` polls. Future Supabase log inspection must be ad hoc, source-filtered, time-bounded to the smallest useful interval, and limited to the few fields needed. Supabase recommends Logs Explorer for manual investigation and Log Drains for continuous export; do not enable a Log Drain until its external destination and billing are separately confirmed.

## Cloudflare as the low-scan application observability plane

Cloudflare's live account APIs were used for a bounded, read-only inspection of the deployed Workers and Observability quota. The account reports:

- Plan: `free`.
- Observability usage-limit status: `normal`.
- Daily ingestion limit: `500,000,000 bytes` (500 MB).
- Current account sampling rate: `1` (no account-level throttling).
- Usage endpoint: `8,530` events in the queried seven-day range. Summed `eventSize` across the returned daily dataset breakdown is `27,463,134 bytes` (about 27.5 MB); the largest returned daily bin is about 10.3 MB.

The deployed Primary and Backup Workers both have Workers Logs enabled, persisted, with invocation logs enabled and 100% log sampling. Query-string redaction is enabled. Workers Traces are enabled and persisted at a 10% sampling rate. The limiter Worker exists; its settings response did not include an Observability block. The three Worker architecture diagrams were retrieved from the live Cloudflare API.

Cloudflare's [Observability pricing](https://developers.cloudflare.com/observability/pricing/) documentation (effective 2026-12-01) states Free includes 0.5 GB/day ingestion and seven-day retention; ingestion stops for the rest of the UTC day after the limit is reached. Workers Logs and Workers Traces share account-level ingestion/storage allowances. Cloudflare's [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) docs explain that `head_sampling_rate` controls the fraction of requests logged. Traces at 10% therefore contribute to this separate Cloudflare Observability meter, not Supabase Logs Query.

The account is currently well below its Free daily ingestion limit, so no Cloudflare sampling change was made. Keeping 100% invocation logs preserves failure evidence; keeping traces at 10% provides sampled request-flow detail. If the account approaches 500 MB/day, reduce trace sampling first (for example, to 1–5%) while preserving invocation logs for failures, then recheck Billable Usage. Do not enable Logpush or an external destination without separate cost confirmation.

A single six-hour Cloudflare telemetry aggregate returned 44 `ok` observations for Primary and no other group in that result; it read 247,305,081 bytes internally. This is Cloudflare's telemetry-query read statistic, **not** Supabase Logs Query and not Cloudflare ingestion. Cloudflare documents no additional charge for queries, dashboards, alerts, and analytics. Do not repeat wide telemetry scans when a cached aggregate or the usage endpoint is sufficient.

## Firecrawl documentation and credit guardrail

Firecrawl retrieved the current official Supabase Logs, Logs Query, and Logs in Studio documentation pages. Its account usage endpoint reports `350 / 1,000` credits remaining for the period `2026-12-09` through `2027-01-09`. No Firecrawl web-search or autonomous-research job was launched; only the supplied documentation URLs were scraped.

## Latest Supabase readiness check

The latest Management API read still reports project status `ACTIVE_HEALTHY`, but a fresh SQL readiness probe still fails with `57P03` (`the database system is not accepting connections; hot standby mode is disabled`). The Supabase issue-check endpoint returned no warning findings, but security and performance advisor checks were marked unavailable because their data source could not be reached. This is not proof of database recovery.

## Recovery-source inventory (2026-12-20)

The owner requested a source-by-source check for recoverable data before any deletion or rollback.

### Supabase account and projects

The organization `gjyxdjhkgljmptthsyix` is confirmed as Free (`tier_free`).

Supabase project inventory:
- Mainnet `zbnhrfndkonltgvwsiev`: Management API reports `ACTIVE_HEALTHY`; direct SQL still fails with `57P03`.
- Dev `mlrbbnjoczpfmbgewgrm`: separate project, `ACTIVE_HEALTHY`, region `eu-central-1`; it is not a copy of Mainnet financial/user data.
- Mainnet branch inventory returned only a default `main` branch record with `with_data=false`; no data-bearing recovery branch was listed. Dev branch inventory returned no branches.

A read-only schema inspection of Dev showed testnet-constrained payment/ledger tables (e.g. `private.payment_intents.network = 'testnet'`) and test/demo-oriented datasets. Do not promote Dev as a replacement for Mainnet or copy its payment/entitlement data into Mainnet.

### Supabase backups

The current [Supabase Database Backups documentation](https://supabase.com/docs/guides/platform/backups) states that automatic daily backups are provided for Pro, Team, and Enterprise. Free projects are advised to export with `supabase db dump` and keep off-site backups.

The account is Free, and no managed daily backup inventory or PITR restore points were exposed by the connected Supabase tools. The available Supabase MCP exposes `restore_project` (for restoring paused projects) but no list/download/restore-backup operation. The current Mainnet project is not reported as paused.

The [Pause and Restore procedure](https://supabase.com/docs/guides/platform/upgrading#pause-and-restore) is documented for Free projects in the context of PostgreSQL version upgrades; it is not the documented recovery action for a database stopped by physical disk exhaustion. Using it would introduce downtime and a physical-backup restore point that may roll back transactions. It was not attempted.

Supabase's [Database and Disk Size guidance](https://supabase.com/docs/guides/platform/database-size) says that if a Free project's PostgreSQL is down because the disk is full, the documented path is to upgrade to Pro and then select Restart project. This is a paid route and was not authorized or performed.

### GitHub and Cloudflare backup inventory

Repository file inventory found:
- `.github/workflows/cloudflare-workers-backup.yml` is a **Cloudflare Worker deployment/failover workflow**, not a database backup/export workflow.
- `docs/CLOUDFLARE_MAINNET_BACKUP.md` describes the secondary Worker runtime and configuration transfer, not Postgres data backups.
- `.github/workflows/portal-branch-export.yml` exports portal source-code workstreams and opens PRs; it is not a database export.
- `docs/DATA_EXPORTS.md` and `lib/data-export.mjs` implement a browser-side JSON/CSV export of public, read-only API responses and the current client workspace. They explicitly exclude Auth/session records, subscription entitlements, payment records, wallets, transaction ledgers, API keys, and environment variables. This is not a database backup.

Cloudflare account inventory:
- R2 bucket listing returned HTTP 403 with code `10042`: R2 has not been enabled for the account.
- D1 inventory returned an empty array; no D1 database is available as a backup target.
- The deployed Cloudflare Workers have no R2 or D1 bindings, based on their live settings inventory.

No GitHub repository path matching a SQL/pg_dump backup, database dump, or restore archive was found in the tracked file tree. No usable database-backup artifact has been established by these checks.

### Consequence and safe recovery decision

At this point, there is **no verified, restorable Mainnet data backup exposed by the connected cloud resources**. Therefore:
- Do not delete any Mainnet tables or data.
- Do not restore Mainnet from Dev.
- Do not invoke `pause_project` / `restore_project` as a speculative restart.
- Do not promote the browser-side JSON/CSV export as a full backup.
- Do not claim that Mainnet can be safely rolled back to a known point in time.

The only safe no-cost data-recovery route still open is to locate an owner-held logical export (e.g. `.backup`, `.dump`, or a complete `pg_dump` archive) on the local PC, OneDrive/Drive, or a GitHub Actions artifact and validate its timestamp/schema before restoring to an isolated target. The latest local Docker audit confirms the Windows engine itself is reachable, but no backup file inventory has yet been returned by the local agent.

## Explicit non-actions

No production SQL writes, row deletions, migrations, `VACUUM`, WAL file manipulation, replication-slot changes, project pause/restore, restart, plan upgrade, entitlement extension, payment activation, or production deployment were performed as part of this review.

Existing repository references:
- `supabase/migrations/20261219172000_mainnet_retention_low_temp_batches.sql`
- `supabase/migrations/20261219220000_mainnet_pause_retention_cron_for_recovery.sql`
- `docs/DATABASE_RETENTION_MAINNET.md`
