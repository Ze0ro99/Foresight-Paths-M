# Mainnet Background Job Pause — 2026-12-22

## Purpose

The Mainnet PostgreSQL project has repeatedly failed WAL recovery with No space left on device and SQLSTATE 57P03. Supabase's organization email separately reports database size at 1.32 GB and requests reducing it below 1.1 GB before 2027-01-21.

The repository defines recurring database jobs that may continue generating database writes, Horizon requests, and pg_cron run-history entries during the incident. Their live state cannot be verified while SQL connections are rejected.

## Temporary scheduling guard

Migration 20261222010000_mainnet_pause_background_jobs_during_recovery.sql unschedules only these project-owned jobs, when present:

- pi-mainnet-chain-indexer — every minute.
- pi-mainnet-public-24h-overview-refresh — every five minutes.
- foresight-mainnet-news-refresh — every five minutes.
- foresight-mainnet-cisa-kev-refresh — every fifteen minutes.
- foresight-mainnet-hazard-refresh — every fifteen minutes.
- prune-mainnet-operational-chain-window — previously paused by the recovery guard; included idempotently.
- prune-pi-user-analysis-history — daily.

It does not modify payment intents, completed payment rows, subscription entitlements, wallet records, user identities, agent receipts, or any application data. It does not drop functions or tables, delete log history, execute retention, run VACUUM, or modify storage settings.

## Execution gate

Do not apply this migration while SQL still returns 57P03. A project management status of ACTIVE_HEALTHY alone is insufficient. Wait until an actual read-only SQL connection succeeds, then:

1. Confirm PostgreSQL is accepting connections and is not in recovery.
2. Confirm the latest WAL redo position is advancing without new 53100 / No space left on device events.
3. Review the recent restorable backup and current disk/database-size metrics.
4. Apply the migration once through the reviewed Supabase migration path.
5. Verify the listed names are absent from cron.job; do not repeatedly poll Logs Explorer.

No background schedule should be re-enabled until the Postgres disk has adequate headroom, the database is below the applicable fair-use threshold, and a DBA has reviewed cron.job_run_details size and each job's current need.

## Important usage-meter distinction

The previous 196.027 GB screenshot metric was Logs Query volume (bytes scanned by log-reading queries, all projects selected), not stored database bytes. The newer 1.32 GB figure in the Supabase email is the separate Database Size metric. Postgres row deletion cannot reduce historical Logs Query volume. Avoid broad/frequent programmatic log scans; use one narrow, timestamp-anchored query only when it is needed.

## Current state at authoring

- Supabase organization plan: Free.
- Database SQL access: still rejected with 57P03 in the latest checked Postgres logs.
- Project-owned pg_cron live job state: unknown until SQL is reachable.
- Cloudflare primary Worker's separate 30-minute Cron trigger: paused through the Cloudflare API; no schedules remain on that Worker.
- Cloudflare backup Worker: no Cron trigger was configured.
- No Supabase migration has been applied during recovery.


## 2026-12-27 — controlled Cloudflare D1-only cadence (supersedes the earlier Worker-Cron row above)

The 2026-12-22 pause record is still authoritative for the Supabase PostgreSQL `pg_cron` jobs listed above: their current live state remains unknown because Mainnet SQL is not accepting connections, and they must not be re-enabled until disk headroom, database size, run-history retention and DBA review meet the recovery gates.

The Cloudflare Primary Worker is a separate scheduler and its state changed after this document was written:

- On 2026-12-27, the Mainnet Primary Worker release workflow explicitly restored and read back the Worker Cron trigger `*/30 * * * *` (GitHub Actions Cloudflare Primary deploy run #210, exact Mainnet base SHA `aaee61d3a0de7b79c971f6ff908d31e18fab78b3b717303dab00e2501f048060`). The Backup Worker has no Cron trigger.
- Current Mainnet `wrangler.jsonc` sets `PUBLIC_CACHE_AUTO_REFRESH_ENABLED=true`, `PI_HORIZON_D1_INDEXER_ENABLED=true`, `PI_NETWORK=Pi Network`, and `PI_SANDBOX_MODE=false`. In this branch of `scheduled()`, the Worker runs only:
  1. `refreshPiMainnetD1Index()`, a bounded Pi Mainnet Horizon read whose verified evidence and heartbeat are written to Cloudflare private D1 `DB`; and
  2. `refreshPublicCache()`, which fetches fixed public feeds and writes only public-content datasets to Cloudflare public D1 `PUBLIC_DB`.
- Since `PUBLIC_CACHE_AUTO_REFRESH_ENABLED=true`, the alternative `refreshAll()` path for internal `/api/news` and `/api/global-sense` endpoints is not called by this Cron. It does not invoke the Supabase Edge Functions `news-refresh`, `hazard-refresh` or `cisa-kev-refresh`, and it does not execute Supabase PostgreSQL or `pg_cron` jobs.
- The public-cache writer is now guarded by the code in PR #444: all five required public-cache application tables and nine named indexes must be present; missing, partial, malformed or unreadable schema fails closed before writes. The guard does not migrate, create or seed Production D1.
- Wrangler Mainnet payment/ledger flags remain false: `PI_PAYMENTS_ENABLED`, `PI_MAINNET_PAYMENTS_ENABLED`, `PI_D1_PAYMENT_LEDGER_ENABLED`, `PI_D1_SUBSCRIPTION_LEGACY_IMPORT_VERIFIED`, `PI_PAYMENT_INTENT_LEDGER_READY`, `PI_ENTITLEMENT_LEDGER_ENABLED`, and `PI_MAINNET_PAYMENTS_APPROVED`. Workers AI invocation and Abu Saiden AI remain disabled.

Therefore the current 30-minute Cloudflare Worker schedule is a deliberate D1/Horizon/public-cache data-plane cadence, not a resumption of Supabase background database jobs. It is not a payment or entitlement processor and must never use Horizon evidence to grant an entitlement. If either D1 binding/schema is unavailable, the bounded task reports/skips its write; Supabase recovery work and all PostgreSQL scheduled jobs remain paused.
