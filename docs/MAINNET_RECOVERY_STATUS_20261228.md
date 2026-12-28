# Mainnet Recovery Verification — 2026-12-28

**Snapshot time:** 2026-12-28 12:15 UTC  
**Repository SHA checked:** `afbe3c143bc2b37adbe827296be713ecb9c28ddcde8aecb63fe368afe9c85ebb`  
**Supabase project:** `zbnhrfndkonltgvwsiev` (PostgreSQL 17.12)  
**Scope:** read-only production verification. No database rows, schema, cron schedules, Worker settings, secrets, payment flags, or deployments were changed.

## 1. Recovery state

A direct PostgreSQL SQL connection succeeded. The live probe returned:

- `pg_is_in_recovery() = false`.
- `transaction_read_only = off` and `default_transaction_read_only = off`.
- `pg_database_size(current_database()) = 71,816,883 bytes` (reported by PostgreSQL as 68 MB).
- The probe time was 2026-12-28 12:15:10 UTC.

The unified PostgreSQL logs for the preceding 24-hour window still contained recovery-era errors:

- SQLSTATE `57P03`: 25,811 occurrences, first 2026-12-27 12:13:10 UTC, last 2026-12-28 11:21:26 UTC.
- SQLSTATE `53100`: 32 occurrences, first 2026-12-27 14:21:37 UTC, last 2026-12-28 11:34:21 UTC.
- A follow-up query beginning 2026-12-28 11:34:22 UTC returned no new `57P03` or `53100` records through the query time.

This is evidence that PostgreSQL recovery completed and that the errors stopped in the checked interval. It is not yet a long-duration stability certification.

### Follow-up stability sample — 2026-12-28 12:28:53 UTC

A later read-only SQL sample returned:

- `pg_is_in_recovery() = false` and `transaction_read_only = off`.
- Database size approximately 70 MB.
- WAL directory approximately 448 MB, down from the earlier ~480 MiB sample.
- `pg_stat_wal.wal_bytes = 527,445,827` since the same statistics reset at 11:16:55 UTC. Compared with 522,594,004 bytes at 12:17:25 UTC, the counter increased by approximately 4.85 MB over 11 minutes 28 seconds.
- `cron.job_run_details` total relation size was 112 kB at this sample.
- A subsequent 24-hour-window log query starting 11:34:22 UTC returned no `57P03` or `53100` records through this sample time.

The current WAL footprint and short-interval WAL rate are materially lower than the preceding sample. This is encouraging, but it is still not a physical free-disk measurement or a sustained stability guarantee. Continue to keep the backup/restore and storage reconciliation gates in place.

### WAL and disk boundary

- `pg_ls_waldir()` reported 503,316,850 bytes (approximately 480 MiB) in the WAL directory.
- `pg_replication_slots` returned no slots.
- `cron.job_run_details` was 88 kB with 46 retained rows at the measurement point.
- The connected SQL tools do not expose a reliable physical free-disk measurement. The earlier reported database size of approximately 1.3 GB is materially different from the current 68 MB SQL measurement; do not infer that every historical row or disk allocation has been reconciled from the smaller number alone.


### WAL write-source analysis — 2026-12-28 12:17 UTC

A read-only PostgreSQL statistics snapshot identified the main measured WAL producer:

- `pg_stat_wal` had accumulated 522,594,004 WAL bytes since its statistics reset at 2026-12-28 11:16:55 UTC (approximately 60 minutes before the 12:17:25 UTC sample). The cumulative counters also showed 3,246,236 WAL records, 193,142 full-page images and 32,492 `wal_buffers_full` events. These are interval counters, not physical disk-free measurements.
- In `pg_stat_statements`, `SELECT public.prune_operational_chain_window() AS cleanup_batch` accounted for 353,278,811 WAL bytes across 22 tracked calls, approximately 67.6% of the measured WAL bytes since the reset. It dirtied 62,583 shared blocks.
- By comparison, the 30 tracked PostgREST upsert calls into `pi_chain_operations` accounted for approximately 4.21 MB WAL; 30 upsert calls into `pi_chain_transactions` accounted for approximately 2.87 MB. The six materialized-view refresh calls accounted for approximately 0.50 MB.
- The recent `cron.job_run_details` sample showed the retention job runs succeeding, with the 12:15 UTC run recorded as approximately 24 ms. Successful job status does not mean the deletion workload is inexpensive: the statement-level WAL counter identifies the retention function as the dominant measured WAL producer over the stats interval.
- The current retention function performs bounded deletion batches of up to 50,000 old operations, 50,000 old transactions, 10,000 non-current ledger snapshots, and 10,000 cron-history rows per call. This is consistent with the observed deletion churn and the large `n_tup_del` counters on the two chain tables.
- The same two-hour `cron.job_run_details` aggregate contained six successful scheduled runs for the retention job (0.15 seconds cumulative runtime) and no failures. The 22 `pg_stat_statements` calls are a statement-level counter and must not be equated one-to-one with the six scheduled Cron executions; the counters can include other invocations and the exact per-invocation origin was not established.

**Root-cause assessment:** the 48-hour chain-retention function is the dominant measured WAL writer in this interval. The once-per-minute Horizon indexer is not the leading WAL producer in the available statement statistics. Do not describe the indexer as the primary source of the current WAL churn.

**Guardrail:** do not directly disable or alter the production schedule/function before a verified backup and restore drill. The repository already contains pending migration `20261221160000_pause_mainnet_retention_until_backup.sql`, which converts the function to a no-op and unschedules its job. It has not been applied. After a verified backup, inspect physical disk headroom, database-size discrepancy, chain-history requirements and the resulting growth trade-off; then decide whether to apply that migration or replace the retention policy with a reviewed smaller-batch/less-frequent design. Pausing retention preserves operational history but can increase database growth, so it is not automatically safe on a constrained disk.

**Do not run migrations, retention changes, VACUUM, index rebuilds, bulk writes, or payment activation based only on this recovery probe.** Obtain a full backup, confirm physical disk headroom with Supabase, and reconcile the size discrepancy first.

## 2. Mainnet record integrity — exact read-only counts

| Area | Live rows |
|---|---:|
| Pi chain operations | 1,547 |
| Pi chain transactions | 1,155 |
| Pi chain ledgers | 100 |
| Pi chain proposals | 42 |
| News items | 2,793 |
| Hazard events | 3,042 |
| CISA KEV items | 159 |
| Source registry | 8 |
| Agent catalogue templates | 30,000 |
| Subscription payments | 17 |
| Subscription payment intents | 25 |
| Subscription entitlements | 14 |
| User wallets | 22 |
| Pi referral profiles | 137 |
| Private financial transactions | 17 |
| Private financial entries | 34 |
| Private financial accounts | 3 |

The 30,000 agent catalogue rows are intentional generated draft blueprints from migration `20261205120000_agent_catalog_hermes_rewards.sql`: 10,000 each for `ai_agent`, `smart_contract`, and `smart_contract_agent`. All are `available_draft`, await owner pricing approval, and have both Mainnet and Testnet execution disabled. Their approximately 41 MB relation size is not evidence of accidental duplication; do not delete these rows as disk cleanup.

## 3. Payment and journal reconciliation

Read-only aggregate reconciliation returned:

- 17 subscription payment rows, with 17 distinct payment IDs and 17 distinct transaction IDs, across 14 Pioneer UIDs.
- 14 active, unexpired subscription entitlements across 14 Pioneer UIDs.
- All 14 entitlement `last_payment_id` references match a subscription payment; no unmatched last-payment references were found.
- All 17 subscription payments match a private financial transaction by payment ID and transaction ID.
- The private financial journal has 17 transaction groups and zero unbalanced groups. Debits and credits both total 17,000 stroops.
- Payment intents: 17 `completed` and 8 `approved`. An `approved` intent is not a completed receipt and must not grant an entitlement.

These aggregate checks do not authorize manual grants, expiry changes, compensation, replay, or payment reprocessing. Preserve payment IDs, transaction IDs, Pi UIDs, wallet rows, entitlements, and journal entries unchanged.

## 4. Active background schedules and retention

Seven Mainnet Supabase `pg_cron` jobs are currently active:

| Job | Schedule |
|---|---|
| `pi-mainnet-chain-indexer` | Every minute |
| `pi-mainnet-public-24h-overview-refresh` | Every 5 minutes |
| `foresight-mainnet-news-refresh` | Every 5 minutes |
| `foresight-mainnet-cisa-kev-refresh` | At minutes 8, 23, 38, 53 |
| `foresight-mainnet-hazard-refresh` | At minutes 13, 28, 43, 58 |
| `prune-mainnet-operational-chain-window` | Every 5 minutes |
| `prune-pi-user-analysis-history` | Daily at 03:17 UTC |

The retained recent `cron.job_run_details` rows showed no recorded failures in the queried sample. The history table is intentionally short-retained; absence of older run rows is not proof that every expected schedule execution occurred.

**Retention is active and is a data policy, not merely telemetry cleanup.** The current `prune_operational_chain_window()` function deletes bounded batches of operational chain operations and transactions older than 48 hours, except hashes referenced by subscription payments or payment intents. It retains the latest five ledgers and removes cron run details older than seven days. It does not delete subscription, entitlement, wallet, or private financial tables. Review this policy explicitly before changing it.

Applied Mainnet migration history contains 74 entries and its latest recorded entry is `20261219165252_mainnet_chain_retention_48h`. The repository migrations below are therefore not recorded as applied:

- `20261221160000_pause_mainnet_retention_until_backup.sql` — replaces the 48-hour prune function with a no-op and unschedules its job.
- `20261222010000_mainnet_pause_background_jobs_during_recovery.sql` — unschedules the seven listed background jobs.

Neither migration was applied during this audit. Do not run a blanket `supabase db push`; first classify every pending migration against the live Mainnet schema and decide the required retention/cadence policy after backup and disk review.

## 5. Production runtime and safety gates

### Vercel Mainnet

### Payment readiness and actual Production gates — 2026-12-28 12:22 UTC

The current Vercel Production environment metadata was inspected with secret values masked. The live API and environment agree:

- `/api/pi/feature-readiness` returned HTTP 200. The U2A integration is implemented; the server API key and receiving wallet are configured; the Mainnet approval flag and Mainnet payment feature flag are true.
- Supabase ledger availability and schema reachability both report true. Aggregate completed-payment evidence and a prior live Pi Browser Mainnet transaction read-back are verified; this proves a historical verified receipt exists, not the identity/session of the current visitor.
- **Checkout remains disabled.** The exact missing Production gates are `PI_PAYMENT_INTENT_LEDGER_READY=false` and `PI_ENTITLEMENT_LEDGER_ENABLED=false`.
- The compatibility flag `PI_PAYMENTS_ENABLED=false` remains set across environments. `PLATFORM_FEE_BPS=0`; no platform surcharge is active.
- `/api/health` remains `operational_with_restricted_features`: payments, subscriptions, U2A signing, A2U, transfers and x402 settlement are disabled. The one-time `monthly-30d` pass is in disabled/manual-renewal mode; it is not native recurring billing.
- Cloudflare Primary and Backup Worker configs retain their independent fail-closed payment/ledger flags; they are not a substitute entitlement ledger. Agent workbench stays user-triggered read-only simulation and external agent actions remain disabled.

**Release decision:** leave all payment gates as-is. The two missing Production variables are not mere health indicators: setting them true would remove the current checkout blockers alongside the already-true Mainnet application and approval flags. Before considering that separate production action, run the backup + isolated restore drill, reconcile all live receipts/intents and pending approvals, review the disk/WAL headroom and current subscription maintenance state, and complete an owner-authorized Pi Browser Mainnet U2A acceptance test. Never use an approved-only intent or Horizon chain evidence alone to grant time.

- The canonical `foresight-paths-mainnet.vercel.app` alias points to the current Production deployment built from the checked Mainnet commit.
- `/api/health` returned HTTP 200 and `operational_with_restricted_features`.
- The runtime-error query returned no clusters in the last 24 hours.
- `/api/pi/mainnet-heartbeat` returned `connected`; at the probe, ledger sequence was 30,505,297 and both indexed resources (operations and transactions) were healthy.
- Public datasets `news`, `hazards`, `kev`, and `sources` returned HTTP 200 with bounded results.

### Cloudflare Workers

- Primary Worker `foresight-paths-m` has one `*/30 * * * *` schedule.
- Backup Worker `foresight-paths-mainnet-backup` has no schedule.
- Both Workers retain separate payment/entitlement fail-closed flags; payment approval, payment-intent ledger readiness, entitlement ledger enablement, and payment processing are false. Subscription maintenance is true. `PLATFORM_FEE_BPS=0`.
- AI flags and `GEMINI_FREE_TIER_CONFIRMED` remain false; do not infer model availability from a configured key.
- `PI_OBSIDIAN_D1_SYNC_ENABLED=true` permits the optional encrypted cloud-copy feature. It is manual, requires a verified Pi session, and stores only the client-encrypted envelope. There is no scheduled or automatic vault sync. Local encrypted export remains available.
- The Primary and Backup Workers use the same Mainnet D1 data store for their configured application routes; the backup Worker is compute/route redundancy, not an independent database backup.

### Link Sentinel payment readiness — 2026-12-28

- Current application code prices a new inspection at 300 stroops / 0.00003 Pi. Historic 500-stroop intents remain supported at their original recorded amount and are never re-priced.
- Mainnet has the service-ledger table and `pi_service_usage_ledger_ready()` returns true, but the table currently contains zero intents. Vercel `PI_LINK_INSPECTION_PAYMENTS_ENABLED` is absent/effective false; Cloudflare `PI_D1_SERVICE_LEDGER_ENABLED=false`.
- Mainnet migration history includes the base service ledger, reservation migrations and the old 500-stroop migration, but not `20261225194000_link_sentinel_price_300_stroops`. Live SQL confirms `pi_service_payment_intents_amount_stroops_check = (amount_stroops = 500)` and the live `record_pi_service_payment_intent` RPC inserts and compares 500 stroops. Current application code sends 300; this is a confirmed incompatibility.
- Do not enable checkout or apply the 300-stroop migration until a Mainnet dump has passed an isolated PostgreSQL 17 restore drill, the migration is tested in an isolated environment, and a real Pi Testnet wallet payment/read-back at 300 stroops succeeds. Then apply the forward migration once to Mainnet and read back the constraint and RPC before considering the product gate.
- New checkout also requires a fresh, unexpired Horizon quote with `paymentViable=true`. The current checkout code is being hardened to block if the quote is unavailable, expired or network fee equals/exceeds the 300-stroop service price.

### Dynamic fees and agents

- Horizon network-fee estimates use p95, then p50, then the ledger base fee; the Horizon response is cached for 15 seconds and a returned quote is valid for 20 seconds.
- Fee endpoints are quote-only. They do not approve, submit, sign, or complete a Pi payment and do not grant entitlements.
- The Mainnet Worker service-fee setting is `PLATFORM_FEE_BPS=0`. The existing published service prices are unchanged; the network-fee estimate is shown separately and is not silently deducted from the recipient amount.
- The Free Agent Workbench remains browser-local and read-only simulation. Premium server-backed agent features remain entitlement-gated. External agent actions, signing, transfers, and smart-contract execution remain disabled.

## 6. Backup status and required next sequence

The repository contains `scripts/supabase-recovery.mjs`. It rejects non-Mainnet database targets, requires `pg_dump` 17 or later, writes a restricted local dump, checks the PostgreSQL completion footer, and records a SHA-256 manifest. It **does not perform an isolated restore test**. No newly created Mainnet dump or independently restored backup was established by this audit.
The `--backup` path has now been hardened to perform a fresh SQL readiness probe immediately before invoking `pg_dump`; it blocks if PostgreSQL is in recovery, if the session is read-only, or if the probe is incomplete. Unit tests cover healthy, recovering, read-only and malformed probe results. This protects the dump command from a stale earlier preflight; it does not replace physical disk checks or an isolated restore drill.

Required order:

1. Run the script's `--preflight` from the owner's secured environment, confirm that the database URL targets only project `zbnhrfndkonltgvwsiev`, and keep all credentials out of logs and Git.
2. Create the Mainnet dump with `--backup`; verify the file, completion footer, size, and SHA-256 manifest.
3. Perform an isolated PostgreSQL 17 restore drill in a separate, disposable environment. Verify schemas, row counts, RLS/policies, functions, indexes, payment-to-entitlement links, and balanced financial journals. The Development Supabase project is not a Mainnet schema replica and must not be used as the repair authority.
4. Confirm physical disk headroom and the database-size discrepancy with Supabase; retain the WAL and log observations above as the baseline.
5. Reconcile every pending migration and the intended cron/retention policy. Only then consider a separately reviewed, bounded database maintenance change.
6. Keep checkout, subscriptions, wallet signing, A2U, transfers, x402 settlement, autonomous agent actions, and contract deployment disabled until the relevant receipt/entitlement gates and Pi Browser acceptance are complete.

## 7. Change record

This snapshot was prepared from read-only production evidence. No SQL writes, migrations, deletions, VACUUM, cron changes, D1 writes, Worker setting changes, Vercel setting changes, payment actions, or wallet operations were performed.
